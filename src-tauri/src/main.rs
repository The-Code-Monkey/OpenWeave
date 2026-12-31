#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ai;

use ai::types::{LLMRequest, ScreenGenerationOutput};
use futures_util::StreamExt;
use serde_json::json;
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;
use tauri::{Emitter, State, Window};
use tokio::sync::watch;

/// Cancellation signals for in-flight generations, keyed by generation id.
#[derive(Default)]
struct GenerationRegistry {
    cancels: Mutex<HashMap<String, watch::Sender<bool>>>,
}

impl GenerationRegistry {
    fn register(&self, id: &str, tx: watch::Sender<bool>) {
        self.cancels.lock().unwrap().insert(id.to_string(), tx);
    }
    fn cancel(&self, id: &str) {
        if let Some(tx) = self.cancels.lock().unwrap().get(id) {
            let _ = tx.send(true);
        }
    }
    fn remove(&self, id: &str) {
        self.cancels.lock().unwrap().remove(id);
    }
}

#[tauri::command]
fn cancel_generation(registry: State<'_, GenerationRegistry>, generation_id: String) {
    registry.cancel(&generation_id);
}

/// Names of the models available on the local Ollama server.
#[tauri::command]
async fn list_ollama_models() -> Result<Vec<String>, String> {
    let response = reqwest::Client::new()
        .get(ai::OLLAMA_TAGS_ENDPOINT)
        .timeout(Duration::from_secs(5))
        .send()
        .await
        .map_err(|e| format!("Could not reach Ollama at localhost:11434: {e}"))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("Ollama returned {status}"));
    }
    let body = response.text().await.map_err(|e| e.to_string())?;
    Ok(ai::parse_ollama_models(&body))
}

fn generation_id_for(request: &LLMRequest) -> String {
    request
        .generation_id
        .clone()
        .filter(|id| !id.trim().is_empty())
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string())
}

/// Streams one provider response, emitting start/chunk events tagged with the
/// generation id, and returns the assembled raw text.
async fn stream_provider_text(
    window: &Window,
    registry: &GenerationRegistry,
    request: &LLMRequest,
    generation_id: &str,
) -> Result<String, String> {
    let (cancel_tx, mut cancel_rx) = watch::channel(false);
    registry.register(generation_id, cancel_tx.clone());
    // Keep a sender alive for the whole stream so wait_for only fires on cancel.
    let _keep_alive = cancel_tx;
    let cleanup = |registry: &GenerationRegistry| registry.remove(generation_id);

    let endpoint = ai::endpoint(request);
    let payload = ai::payload(request);

    if let Err(e) = window.emit(
        "ai-generation-start",
        json!({ "generationId": generation_id, "endpoint": endpoint.as_str() }),
    ) {
        cleanup(registry);
        return Err(e.to_string());
    }

    let client = reqwest::Client::new();
    let builder = client
        .post(&endpoint)
        .header("Content-Type", "application/json")
        .json(&payload);
    let builder = ai::apply_auth(builder, request);

    // Cancellation must also end a request that is still waiting for the
    // provider to send headers (or an error body), not only one that is
    // already streaming; otherwise Cancel leaves the command pending until
    // the provider stalls out.
    let response = tokio::select! {
        biased;
        _ = cancel_rx.wait_for(|v| *v) => {
            cleanup(registry);
            return Err(format!("Generation cancelled: {generation_id}"));
        }
        sent = builder.send() => sent,
    };
    let response = match response {
        Ok(response) => response,
        Err(e) => {
            cleanup(registry);
            return Err(e.to_string());
        }
    };
    let status = response.status();

    if !status.is_success() {
        let raw_text = tokio::select! {
            biased;
            _ = cancel_rx.wait_for(|v| *v) => {
                cleanup(registry);
                return Err(format!("Generation cancelled: {generation_id}"));
            }
            text = response.text() => text.unwrap_or_default(),
        };
        cleanup(registry);
        return Err(format!("Provider returned {status}: {raw_text}"));
    }

    let mut stream = response.bytes_stream();
    // Accumulate raw bytes: decoding each chunk on its own replaces characters
    // split across chunk boundaries with U+FFFD. UTF-8 continuation bytes never
    // equal '\n', so splitting the byte buffer on newlines is safe.
    let mut buffer: Vec<u8> = Vec::new();
    let mut generated = String::new();
    let mut cancelled = false;

    loop {
        let chunk = tokio::select! {
            biased;
            _ = cancel_rx.wait_for(|v| *v) => {
                cancelled = true;
                None
            }
            chunk = stream.next() => chunk,
        };
        let Some(chunk) = chunk else { break };
        let bytes = match chunk {
            Ok(bytes) => bytes,
            Err(e) => {
                cleanup(registry);
                return Err(e.to_string());
            }
        };
        buffer.extend_from_slice(&bytes);

        while let Some(newline) = buffer.iter().position(|b| *b == b'\n') {
            let line_bytes: Vec<u8> = buffer.drain(..=newline).collect();
            let line = String::from_utf8_lossy(&line_bytes);
            if let Some(delta) = ai::parse_stream_line(request.provider, &line) {
                if !delta.is_empty() {
                    generated.push_str(&delta);
                    if let Err(e) = window.emit(
                        "ai-generation-chunk",
                        json!({ "generationId": generation_id, "delta": delta }),
                    ) {
                        cleanup(registry);
                        return Err(e.to_string());
                    }
                }
            }
        }
    }

    cleanup(registry);

    if cancelled {
        return Err(format!("Generation cancelled: {generation_id}"));
    }

    let remainder = String::from_utf8_lossy(&buffer);
    if let Some(delta) = ai::parse_stream_line(request.provider, &remainder) {
        if !delta.is_empty() {
            generated.push_str(&delta);
        }
    }

    Ok(generated)
}

#[tauri::command]
async fn generate_screen_layout(
    window: Window,
    registry: State<'_, GenerationRegistry>,
    request: LLMRequest,
) -> Result<ScreenGenerationOutput, String> {
    let generation_id = generation_id_for(&request);
    let generated = stream_provider_text(&window, &registry, &request, &generation_id).await?;

    let html_code = ai::strip_code_fences(&generated);
    let title = ai::derive_title(&html_code, &request.prompt);
    let design_tokens = ai::extract_design_tokens(&html_code);

    window
        .emit(
            "ai-generation-complete",
            json!({ "generationId": generation_id.as_str(), "htmlCode": html_code.as_str() }),
        )
        .map_err(|e| e.to_string())?;

    Ok(ScreenGenerationOutput {
        screen_id: uuid::Uuid::new_v4().to_string(),
        generation_id: generation_id.clone(),
        title,
        html_code,
        design_tokens,
    })
}

/// Generates a DESIGN.md document from the brief in `request.prompt`, using the
/// design-author prompt and never injecting an existing DESIGN.md.
#[tauri::command]
async fn generate_design_document(
    window: Window,
    registry: State<'_, GenerationRegistry>,
    mut request: LLMRequest,
) -> Result<String, String> {
    request.system_prompt = Some(ai::DESIGN_MD_SYSTEM_PROMPT.to_string());
    request.design_md = None;
    let generation_id = generation_id_for(&request);
    let generated = stream_provider_text(&window, &registry, &request, &generation_id).await?;

    let document = ai::strip_code_fences(&generated);

    window
        .emit(
            "ai-generation-complete",
            json!({ "generationId": generation_id.as_str(), "htmlCode": document.as_str() }),
        )
        .map_err(|e| e.to_string())?;

    Ok(document)
}

fn main() {
    tauri::Builder::default()
        .manage(GenerationRegistry::default())
        .invoke_handler(tauri::generate_handler![
            generate_screen_layout,
            generate_design_document,
            cancel_generation,
            list_ollama_models
        ])
        .run(tauri::generate_context!())
        .expect("error while running OpenWeave desktop application");
}
