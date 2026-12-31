export type GenerationKind = 'new' | 'regenerate' | 'edit';

export interface ScreenSnapshot {
  title: string;
  htmlCode: string;
  designTokens: string[];
}

export interface ActiveGeneration {
  generationId: string;
  nodeId: string;
  kind: GenerationKind;
  streamedChars: number;
  previous?: ScreenSnapshot;
}

export type GenerationRegistry = ReadonlyMap<string, ActiveGeneration>;

export const emptyRegistry = (): GenerationRegistry => new Map();

export const beginGeneration = (
  registry: GenerationRegistry,
  entry: ActiveGeneration,
): GenerationRegistry => {
  const next = new Map(registry);
  next.set(entry.generationId, entry);
  return next;
};

export const finishGeneration = (
  registry: GenerationRegistry,
  generationId: string,
): GenerationRegistry => {
  if (!registry.has(generationId)) return registry;
  const next = new Map(registry);
  next.delete(generationId);
  return next;
};

/** The active generation a chunk belongs to, or null for unknown/cancelled ids. */
export const routeChunk = (
  registry: GenerationRegistry,
  cancelledIds: ReadonlySet<string>,
  generationId: string,
): ActiveGeneration | null => {
  if (cancelledIds.has(generationId)) return null;
  return registry.get(generationId) ?? null;
};

/** Adds a delta's length to the generation's streamed count; unknown ids are ignored. */
export const withChunk = (
  registry: GenerationRegistry,
  generationId: string,
  delta: string,
): GenerationRegistry => {
  const entry = registry.get(generationId);
  if (!entry) return registry;
  const next = new Map(registry);
  next.set(generationId, { ...entry, streamedChars: entry.streamedChars + delta.length });
  return next;
};

export const buildRegenerationPrompt = (instruction: string, currentHtml: string): string =>
  currentHtml.trim()
    ? `${instruction}\n\nPreserve everything the instruction does not mention exactly as-is: keep all other elements, text, classes, and style rules verbatim — change only what the instruction requires; do not redesign or rearrange untouched parts.\n\nCurrent screen HTML:\n${currentHtml}`
    : instruction;

export const makeGenerationId = (): string =>
  `gen-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
