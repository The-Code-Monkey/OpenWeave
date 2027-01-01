use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum ProviderType {
    #[serde(rename = "Ollama")]
    Ollama,
    #[serde(rename = "LMStudio")]
    LmStudio,
    #[serde(rename = "OpenAI")]
    OpenAI,
    #[serde(rename = "Anthropic")]
    Anthropic,
    #[serde(rename = "Gemini")]
    Gemini,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LLMRequest {
    pub provider: ProviderType,
    pub model: String,
    pub prompt: String,
    pub base_url: Option<String>,
    pub api_key: Option<String>,
    pub system_prompt: Option<String>,
    pub generation_id: Option<String>,
    pub design_md: Option<String>,
    pub images: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenGenerationOutput {
    pub screen_id: String,
    pub generation_id: String,
    pub title: String,
    pub html_code: String,
    pub design_tokens: Vec<String>,
}
