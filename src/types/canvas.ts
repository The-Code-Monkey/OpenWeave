export type ProviderType = 'Ollama' | 'LMStudio' | 'OpenAI' | 'Anthropic' | 'Gemini';

export type ScreenDeviceType = 'desktop' | 'mobile';

export interface ScreenData {
  deviceType?: ScreenDeviceType;
  title: string;
  htmlCode: string;
  /** Partial HTML committed at section boundaries while generating; never persisted. */
  streamingHtmlCode?: string;
  /** Raw streamed character count while generating; never persisted. */
  streamedChars?: number;
  /** CSS selector for the live cursor target during a targeted edit; never persisted. */
  editCursorSelector?: string;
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

