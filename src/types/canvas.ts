export type ProviderType = 'Ollama' | 'LMStudio' | 'OpenAI' | 'Anthropic' | 'Gemini';

export interface ScreenData {
  title: string;
  htmlCode: string;
  designTokens: string[];
  prompt?: string;
  generationError?: string;
  isGenerating?: boolean;
}

export interface LLMRequestPayload {
  provider: ProviderType;
  model: string;
  prompt: string;
  generationId: string;
  designMd?: string;
  images?: string[];
  baseUrl?: string;
  apiKey?: string;
  systemPrompt?: string;
}

export interface ScreenGenerationOutput {
  screenId: string;
  generationId: string;
  title: string;
  htmlCode: string;
  designTokens: string[];
}

export type InteractionKind = 'button_click' | 'submit' | 'navigate' | 'custom';

export interface InteractionEdgeData {
  interaction: InteractionKind;
}

