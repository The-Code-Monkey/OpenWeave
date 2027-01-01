export const OLLAMA_TAGS_ENDPOINT = 'http://localhost:11434/api/tags';
export const OLLAMA_UNREACHABLE_MESSAGE =
  'Could not reach Ollama at localhost:11434 — is it running?';
const OLLAMA_SCAN_TIMEOUT_MS = 5_000;

/** Model names from an Ollama `/api/tags` payload, in returned order. */
export const parseOllamaTags = (payload: unknown): string[] => {
  if (!payload || typeof payload !== 'object') return [];
  const models = (payload as { models?: unknown }).models;
  if (!Array.isArray(models)) return [];
  return models
    .map((m) =>
      m && typeof m === 'object' ? (m as { name?: unknown }).name : undefined,
    )
    .filter((name): name is string => typeof name === 'string' && name.trim() !== '');
};

/** Browser-only fallback used when the Tauri command is unavailable (plain `pnpm dev`). */
export const fetchOllamaModelsViaHttp = async (): Promise<string[]> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OLLAMA_SCAN_TIMEOUT_MS);
  try {
    const response = await fetch(OLLAMA_TAGS_ENDPOINT, { signal: controller.signal });
    if (!response.ok) throw new Error(OLLAMA_UNREACHABLE_MESSAGE);
    return parseOllamaTags(await response.json());
  } finally {
    clearTimeout(timer);
  }
};
