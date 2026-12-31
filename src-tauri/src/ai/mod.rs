pub mod types;

use serde_json::{json, Value};
use types::{LLMRequest, ProviderType};

/// Initial prompt for screen generation. When a project DESIGN.md is present
/// it is appended to this prompt by `payload` as the normative source of truth.
pub const DEFAULT_SYSTEM_PROMPT: &str = r##"You are OpenWeave's screen builder. When a project DESIGN.md is provided below, it is the normative source of truth for colour, typography, spacing, shape, motion, voice, and components: never invent palette, font, spacing, or radius values outside it — if a needed value is missing, use the closest DESIGN.md token.

Output contract — reply with exactly one HTML fragment and nothing else: no Markdown fences, no explanation, no <!DOCTYPE>, <html>, <head>, or <body> elements.

1. Do not emit one upfront stylesheet. Immediately before each top-level block, emit a small <style> block containing only the layout rules that block's markup uses (grids, flex, positioning), referencing the injected design-token variables; the host collects and consolidates all style blocks. Do NOT declare :root custom properties or token values: the host injects those from DESIGN.md before your styles. All styling must go through those variables; do not use inline style attributes. The injected variables available are exactly: --color-primary, --color-secondary, --color-tertiary, --color-neutral, --color-surface, --color-on-surface, --color-error, --spacing-xs, --spacing-sm, --spacing-md, --spacing-lg, --spacing-xl, --radius-sm, --radius-md, --radius-lg, --radius-full, --type-headline-lg-size, --type-headline-lg-weight, --type-headline-lg-line, --type-headline-md-size, --type-headline-md-weight, --type-headline-md-line, --type-body-lg-size, --type-body-lg-weight, --type-body-lg-line, --type-body-md-size, --type-body-md-weight, --type-body-md-line, --type-label-md-size, --type-label-md-weight, --type-label-md-line, --font-stack, --motion-state-change-duration, --motion-state-change-delay, --motion-state-change-timing, --motion-surface-enter-duration, --motion-surface-enter-delay, --motion-surface-enter-timing. The host also injects component classes button-primary, button-secondary, card, and input-default — use them instead of restyling those components. The host also injects layout utilities .container, .section, .grid, .col-1 through .col-12, .col-full, .flex, .flex-col, .items-center, and .justify-between — compose markup with them instead of defining your own grid/layout classes, and never redefine them. Keep each style block compact: generic layout classes only, no exhaustive per-component rules.
2. Follow with semantic markup using the DESIGN.md component names as classes where they apply (for example button-primary, card, input-default). Use realistic copy in the DESIGN.md voice, with accessible labels, visible focus states, and semantic elements (header, main, nav, button, label). Emit the document as discrete top-level semantic blocks in page order — the style block first, then header/nav, then each main section, then footer — so the page builds top-to-bottom.
3. No <script>, no external assets, fonts, or images — use CSS shapes, gradients, or initials as placeholders. Links and buttons are inert placeholders (href="#").
4. Design for a desktop screen exactly 1440px wide with flowing height (at least 1500px tall): use the full width with multi-column layouts where they suit the content, and no horizontal scrolling. Keep the fragment focused and complete."##;

/// Initial prompt for DESIGN.md generation from a short product brief.
pub const DESIGN_MD_SYSTEM_PROMPT: &str = r##"You are OpenWeave's design-system author. Write exactly one DESIGN.md document and nothing else: no explanation, and no Markdown code fence around the document.

Structure:
- YAML frontmatter delimited by lines containing only ---
  - version: alpha
  - name: a short PascalCase name chosen from the brief
  - description: one sentence
  - colors: primary, secondary, tertiary, neutral, surface, on-surface, error — each a hex colour string
  - typography: headline-lg, headline-md, body-lg, body-md, label-md — each with fontFamily, fontSize, fontWeight, and lineHeight
  - rounded: sm, md, lg, full dimensions
  - spacing: xs, sm, md, lg, xl dimensions
  - motion: state-change and surface-enter, each with duration, delay, and timingFunction
  - components: button-primary, button-secondary, card, input-default — values referencing tokens, for example backgroundColor: "{colors.primary}" and rounded: "{rounded.md}"
- Then ## sections in this order: Overview, Colors, Typography, Layout, Shapes, Motion & Micro-interaction, Voice & Content Strategy, Components, Do's and Don'ts.

Rules:
- Palette default: unless the brief specifies colours, a brand mood, or a style direction, design a pretty basic, restrained system — neutral colours (near-white surface, grey secondary/borders, near-black ink) with a single primary accent colour reserved for key actions; secondary and tertiary should be neutral variations rather than additional hues, and typography should be a plain system-ui stack. Any colours, moods, or styles the brief does specify override this default and must drive the palette.
- Use only widely available font-stack names (for example system-ui, Georgia, monospace stacks); never import webfonts.
- Every text/background colour pairing you imply must meet WCAG AA contrast (4.5:1 for normal text); choose surface and on-surface values accordingly.
- Colour and dimension values mentioned in prose must match the frontmatter exactly.
- Component token values must reference defined tokens ({colors.primary} style), never unresolved {paths}.
- Do's and Don'ts must be specific to this product, not generic advice."##;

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
    let mut system = request
        .system_prompt
        .clone()
        .unwrap_or_else(|| DEFAULT_SYSTEM_PROMPT.to_string());
    if let Some(design_md) = &request.design_md {
        let design_md = design_md.trim();
        if !design_md.is_empty() {
            system = format!(
                "{system}\n\n## Project DESIGN.md (normative — follow it exactly)\n\n{design_md}"
            );
        }
    }

    match request.provider {
        ProviderType::Ollama => {
            let mut value = json!({
                "model": request.model,
                "system": system,
                "prompt": request.prompt,
                "stream": true,
                "options": { "temperature": 0.2 }
            });
            if let Some(images) = &request.images {
                if !images.is_empty() {
                    value["images"] = json!(images);
                }
            }
            value
        }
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
    fn payload_appends_design_md_to_the_screen_builder_prompt() {
        let request = LLMRequest {
            provider: ProviderType::Ollama,
            model: "m".to_string(),
            prompt: "A checkout page".to_string(),
            base_url: None,
            api_key: None,
            system_prompt: None,
            generation_id: None,
            design_md: Some("---\nname: X\n---\n## Overview\nHi".to_string()),
            images: None,
        };
        let system = payload(&request)["system"].as_str().unwrap().to_string();
        assert!(
            system.contains("screen builder"),
            "default contract: {system}"
        );
        assert!(system.contains("Project DESIGN.md"));
        assert!(system.contains("name: X"));

        let mut bare = request.clone();
        bare.design_md = None;
        let bare_system = payload(&bare)["system"].as_str().unwrap().to_string();
        assert!(!bare_system.contains("Project DESIGN.md"));

        // Unspecified briefs default to a basic neutral + primary accent system.
        assert!(DESIGN_MD_SYSTEM_PROMPT.contains("neutral colours"));
        assert!(DESIGN_MD_SYSTEM_PROMPT.contains("single primary accent"));

        let mut withimage = request.clone();
        withimage.images = Some(vec!["AAA".to_string()]);
        assert_eq!(payload(&withimage)["images"], json!(["AAA"]));
        assert!(payload(&request)["images"].is_null());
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
