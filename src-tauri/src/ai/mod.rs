pub mod types;

use serde_json::{json, Value};
use types::{LLMRequest, ProviderType};

pub const DEFAULT_SYSTEM_PROMPT: &str = "You are OpenWeave, an expert UI designer. Output raw HTML using ITCSS class naming and CSS custom variables for styling. Do not wrap the output in Markdown code fences.";

pub fn endpoint(request: &LLMRequest) -> String {
    if let Some(base) = &request.base_url {
        return base.clone();
    }

    match request.provider {
        ProviderType::Ollama => "http://localhost:11434/api/generate".to_string(),
        ProviderType::LmStudio => "http://localhost:1234/v1/chat/completions".to_string(),
        ProviderType::OpenAI => "https://api.openai.com/v1/chat/completions".to_string(),
        ProviderType::Anthropic => "https://api.anthropic.com/v1/messages".to_string(),
        ProviderType::Gemini => format!(
            "https://generativelanguage.googleapis.com/v1beta/models/{}:streamGenerateContent?alt=sse",
            request.model
        ),
    }
}

pub fn payload(request: &LLMRequest) -> Value {
    let system = request
        .system_prompt
        .clone()
        .unwrap_or_else(|| DEFAULT_SYSTEM_PROMPT.to_string());

    match request.provider {
        ProviderType::Ollama => json!({
            "model": request.model,
            "system": system,
            "prompt": request.prompt,
            "stream": true,
            "options": { "temperature": 0.2 }
        }),
        ProviderType::LmStudio | ProviderType::OpenAI => json!({
            "model": request.model,
            "messages": [
                { "role": "system", "content": system },
                { "role": "user", "content": request.prompt }
            ],
            "temperature": 0.2,
            "stream": true
        }),
        ProviderType::Anthropic => json!({
            "model": request.model,
            "max_tokens": 4096,
            "system": system,
            "messages": [
                { "role": "user", "content": request.prompt }
            ],
            "stream": true
        }),
        ProviderType::Gemini => json!({
            "systemInstruction": { "parts": [{ "text": system }] },
            "contents": [
                { "role": "user", "parts": [{ "text": request.prompt }] }
            ],
            "generationConfig": { "temperature": 0.2 }
        }),
    }
}

pub fn apply_auth(
    builder: reqwest::RequestBuilder,
    request: &LLMRequest,
) -> reqwest::RequestBuilder {
    match request.provider {
        ProviderType::OpenAI => {
            if let Some(key) = &request.api_key {
                builder.header("Authorization", format!("Bearer {key}"))
            } else {
                builder
            }
        }
        ProviderType::Anthropic => {
            let builder = builder.header("anthropic-version", "2023-06-01");
            if let Some(key) = &request.api_key {
                builder.header("x-api-key", key)
            } else {
                builder
            }
        }
        ProviderType::Gemini => {
            if let Some(key) = &request.api_key {
                builder.query(&[("key", key)])
            } else {
                builder
            }
        }
        ProviderType::Ollama | ProviderType::LmStudio => builder,
    }
}

/// Extracts a text delta (or a complete text block) from one streamed line.
/// Handles SSE `data:` lines and Ollama's newline-delimited JSON.
pub fn parse_stream_line(provider: ProviderType, line: &str) -> Option<String> {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return None;
    }

    let data = trimmed
        .strip_prefix("data:")
        .map(str::trim)
        .unwrap_or(trimmed);
    if data == "[DONE]" {
        return None;
    }

    let value: Value = serde_json::from_str(data).ok()?;

    let text = match provider {
        ProviderType::Ollama => value
            .get("response")
            .and_then(Value::as_str)
            .or_else(|| value.get("message")?.get("content")?.as_str()),
        ProviderType::LmStudio | ProviderType::OpenAI => value
            .get("choices")?
            .get(0)?
            .get("delta")?
            .get("content")?
            .as_str()
            .or_else(|| {
                value
                    .get("choices")?
                    .get(0)?
                    .get("message")?
                    .get("content")?
                    .as_str()
            }),
        ProviderType::Anthropic => value
            .get("delta")
            .and_then(|d| d.get("text"))
            .and_then(Value::as_str)
            .or_else(|| value.get("content")?.get(0)?.get("text")?.as_str()),
        ProviderType::Gemini => value
            .get("candidates")?
            .get(0)?
            .get("content")?
            .get("parts")?
            .get(0)?
            .get("text")?
            .as_str(),
    };

    text.map(str::to_string)
}

pub const OLLAMA_TAGS_ENDPOINT: &str = "http://localhost:11434/api/tags";

/// Model names from an Ollama `/api/tags` response body, in returned order.
pub fn parse_ollama_models(body: &str) -> Vec<String> {
    let Ok(value) = serde_json::from_str::<Value>(body) else {
        return Vec::new();
    };
    let Some(models) = value.get("models").and_then(Value::as_array) else {
        return Vec::new();
    };
    models
        .iter()
        .filter_map(|m| m.get("name").and_then(Value::as_str))
        .filter(|name| !name.trim().is_empty())
        .map(str::to_string)
        .collect()
}

pub fn strip_code_fences(text: &str) -> String {
    let trimmed = text.trim();
    if !trimmed.starts_with("```") {
        return trimmed.to_string();
    }

    let without_open = trimmed
        .split_once('\n')
        .map(|(_, rest)| rest)
        .unwrap_or(trimmed);
    without_open
        .rsplit_once("```")
        .map(|(body, _)| body.trim().to_string())
        .unwrap_or_else(|| without_open.trim().to_string())
}

fn collapse_whitespace(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn truncate_title(text: &str, max_chars: usize) -> String {
    if text.chars().count() <= max_chars {
        return text.to_string();
    }
    let truncated: String = text.chars().take(max_chars.saturating_sub(1)).collect();
    format!("{}…", truncated.trim_end())
}

fn decode_entities(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(start) = rest.find('&') {
        out.push_str(&rest[..start]);
        let after = &rest[start + 1..];
        let Some(end) = after.find(';') else {
            out.push('&');
            rest = after;
            continue;
        };
        let entity = &after[..end];
        let decoded: Option<String> = match entity {
            "amp" => Some("&".to_string()),
            "lt" => Some("<".to_string()),
            "gt" => Some(">".to_string()),
            "quot" => Some("\"".to_string()),
            "apos" | "#39" => Some("'".to_string()),
            "nbsp" => Some(" ".to_string()),
            _ => entity
                .strip_prefix('#')
                .and_then(|digits| digits.parse::<u32>().ok())
                .and_then(char::from_u32)
                .map(|c| c.to_string()),
        };
        match decoded {
            Some(value) => out.push_str(&value),
            None => {
                out.push('&');
                out.push_str(entity);
                out.push(';');
            }
        }
        rest = &after[end + 1..];
    }
    out.push_str(rest);
    out
}

fn strip_tags(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut in_tag = false;
    for ch in text.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    out
}

/// Text content of the first `<tag>…</tag>` element, if any.
fn first_element_text(html: &str, tag: &str) -> Option<String> {
    let lower = html.to_lowercase();
    let open_needle = format!("<{tag}");
    let open = lower.find(&open_needle)?;
    let after_open = &lower[open..];
    let content_start = after_open.find('>')? + 1;
    let close_needle = format!("</{tag}");
    let close_rel = after_open[content_start..].find(&close_needle)?;
    let inner = &html[open + content_start..open + content_start + close_rel];
    Some(collapse_whitespace(&decode_entities(&strip_tags(inner))))
}

/// Title derived from the generated HTML: first h1, then h2, then the
/// document title, then the prompt, then a generic fallback.
pub fn derive_title(html: &str, prompt: &str) -> String {
    for tag in ["h1", "h2", "title"] {
        if let Some(text) = first_element_text(html, tag) {
            if !text.is_empty() {
                return truncate_title(&text, 80);
            }
        }
    }

    if let Some(line) = prompt.lines().map(str::trim).find(|l| !l.is_empty()) {
        return truncate_title(&collapse_whitespace(line), 60);
    }

    "Generated Screen".to_string()
}

/// CSS custom property names (`--name`) defined or referenced in the HTML,
/// de-duplicated in first-appearance order.
pub fn extract_design_tokens(html: &str) -> Vec<String> {
    let bytes = html.as_bytes();
    let mut tokens: Vec<String> = Vec::new();
    let mut i = 0;
    while i + 1 < bytes.len() {
        if bytes[i] == b'-' && bytes[i + 1] == b'-' {
            let start = i + 2;
            if start < bytes.len() && (bytes[start].is_ascii_alphabetic() || bytes[start] == b'_') {
                let mut end = start;
                while end < bytes.len()
                    && (bytes[end].is_ascii_alphanumeric()
                        || bytes[end] == b'-'
                        || bytes[end] == b'_')
                {
                    end += 1;
                }
                let name = &html[i..end];
                if !tokens.iter().any(|t| t == name) {
                    tokens.push(name.to_string());
                }
                i = end;
                continue;
            }
        }
        i += 1;
    }
    tokens
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_openai_sse_delta() {
        let line = r#"data: {"choices":[{"delta":{"content":"<h1>"}}]}"#;
        assert_eq!(
            parse_stream_line(ProviderType::OpenAI, line).as_deref(),
            Some("<h1>")
        );
    }

    #[test]
    fn parses_ollama_ndjson() {
        let line = r#"{"response":"Hello","done":false}"#;
        assert_eq!(
            parse_stream_line(ProviderType::Ollama, line).as_deref(),
            Some("Hello")
        );
    }

    #[test]
    fn parses_anthropic_delta() {
        let line =
            r#"data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Hi"}}"#;
        assert_eq!(
            parse_stream_line(ProviderType::Anthropic, line).as_deref(),
            Some("Hi")
        );
    }

    #[test]
    fn parses_gemini_sse_delta() {
        let line = r#"data: {"candidates":[{"content":{"parts":[{"text":"Hey"}]}}]}"#;
        assert_eq!(
            parse_stream_line(ProviderType::Gemini, line).as_deref(),
            Some("Hey")
        );
    }

    #[test]
    fn ignores_done_and_event_lines() {
        assert_eq!(
            parse_stream_line(ProviderType::OpenAI, "data: [DONE]"),
            None
        );
        assert_eq!(
            parse_stream_line(ProviderType::Anthropic, "event: message_stop"),
            None
        );
    }

    #[test]
    fn strips_markdown_fences() {
        assert_eq!(
            strip_code_fences("```html\n<h1>Hi</h1>\n```"),
            "<h1>Hi</h1>"
        );
    }

    #[test]
    fn title_comes_from_first_h1_with_markup_stripped() {
        let html = "<h2>Later</h2><h1 class=\"x\">Hello <span>World</span></h1>";
        assert_eq!(derive_title(html, "prompt"), "Hello World");
    }

    #[test]
    fn title_falls_back_to_h2_then_title_element() {
        assert_eq!(derive_title("<h2>Sub</h2>", "prompt"), "Sub");
        assert_eq!(
            derive_title("<title>Doc &amp; Title</title>", "prompt"),
            "Doc & Title"
        );
    }

    #[test]
    fn title_skips_empty_headings_and_falls_back_to_prompt() {
        assert_eq!(
            derive_title("<h1>  </h1>", "\n  A settings page  \nmore"),
            "A settings page"
        );
        assert_eq!(derive_title("", ""), "Generated Screen");
        assert_eq!(derive_title("<p>no heading</p>", "p"), "p");
    }

    #[test]
    fn parses_ollama_model_names() {
        let body = r#"{"models":[{"name":"qwen4-128k:latest","size":1},{"name":"llama3:latest"}]}"#;
        assert_eq!(
            parse_ollama_models(body),
            vec!["qwen4-128k:latest", "llama3:latest"]
        );
        assert!(parse_ollama_models(r#"{"models":[]}"#).is_empty());
        assert!(parse_ollama_models("not json").is_empty());
        assert!(parse_ollama_models(r#"{"models":[{"size":1}]}"#).is_empty());
    }

    #[test]
    fn tokens_are_defined_and_referenced_names_deduped_in_order() {
        let html = "<style>:root{--brand:#fff;color:var(--brand);--gap-md:8px}</style><p style=\"margin:var(--gap-md)\">x</p>";
        assert_eq!(extract_design_tokens(html), vec!["--brand", "--gap-md"]);
        assert!(extract_design_tokens("<p>plain</p>").is_empty());
        assert!(extract_design_tokens("<p>-- and --9lives</p>").is_empty());
    }
}
