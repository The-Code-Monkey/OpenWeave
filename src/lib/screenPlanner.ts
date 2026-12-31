export interface PlannedScreen {
  prompt: string;
  /** Appended to the generated screen's title (e.g. for variations). */
  titleSuffix?: string;
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
};

const articleFor = (word: string): string => (/^[aeiou]/i.test(word) ? 'an' : 'a');

/** Ensures an item reads as a standalone page prompt ("gallery" → "a gallery page"). */
const asPagePrompt = (item: string): string => {
  let text = item.trim().replace(/\s+/g, ' ').replace(/^the\s+/i, '');
  text = text.replace(/\bhomepage\s+page$/i, 'homepage');
  if (!/\b(page|homepage)$/i.test(text)) text = `${text} page`;
  if (!/^(a|an|the|my|your)\s+/i.test(text)) {
    const noun = text.split(/\s+/)[0];
    text = `${articleFor(noun)} ${text}`;
  }
  return text;
};

/**
 * Pre-processes a sidebar prompt into one generation per intended screen.
 *
 * - "make me 4 variations on the gallery page" → 4 distinct gallery prompts,
 *   each asking for a different layout, titled "… — variation N".
 * - "make me the contact, gallery, and about pages" → one prompt per page.
 * - Anything else (including a single page that merely mentions sections)
 *   is returned unchanged as a single planned screen.
 */
export const planScreens = (rawPrompt: string): PlannedScreen[] => {
  const prompt = rawPrompt.trim().replace(/\s+/g, ' ');
  if (!prompt) return [];

  const variationMatch = prompt.match(
    /(\d+|one|two|three|four|five|six)\s+variations?\s+(?:on|of|for)\s+(.+)$/i,
  );
  if (variationMatch) {
    const count = /^\d+$/.test(variationMatch[1])
      ? Number.parseInt(variationMatch[1], 10)
      : NUMBER_WORDS[variationMatch[1].toLowerCase()];
    if (count >= 2 && count <= 8) {
      let base = variationMatch[2].trim().replace(/\.+$/, '').replace(/^the\s+/i, 'a ');
      if (!/^(a|an|my|your)\s+/i.test(base)) {
        base = `${articleFor(base.split(/\s+/)[0])} ${base}`;
      }
      return Array.from({ length: count }, (_, i) => ({
        prompt: `${base} (variation ${i + 1} of ${count}: use a distinctly different layout and composition from the other variations, while keeping the same brand and subject)`,
        titleSuffix: ` — variation ${i + 1}`,
      }));
    }
  }

  const trailingPages = /\bpages\s*\.?\s*$/i.test(prompt);
  if (/\bpage\s*\.?\s*$/i.test(prompt)) {
    const body = prompt
      .replace(/\bpages?\s*\.?\s*$/i, '')
      .replace(/^(please\s+)?(make|create|generate|build)(\s+me)?\s+/i, '')
      .trim();
    const parts = body
      .split(/,|\s+and\s+/i)
      .map((p) => p.trim().replace(/^the\s+/i, '').replace(/\s+/g, ' '))
      .filter(Boolean);
    // A bare "and" inside one phrase ("terms and conditions page") is not a
    // page list: require a trailing plural or a page noun inside a segment.
    const namesPages = parts.some((p) => /\bpage\b/i.test(p));
    if (
      parts.length >= 2 &&
      parts.length <= 6 &&
      parts.every((p) => p.split(/\s+/).length <= 4) &&
      (trailingPages || namesPages)
    ) {
      // Distributive lists ("mobile contact and gallery pages") share leading
      // modifiers: carry them into every plan's prompt so no page loses them.
      if (trailingPages && !namesPages) {
        const lens = parts.map((p) => p.split(/\s+/).length);
        const excess = lens[0] - Math.min(...lens.slice(1));
        if (excess > 0) {
          const words = parts[0].split(/\s+/);
          const shared = words.slice(0, excess).join(' ');
          const names = [words.slice(excess).join(' '), ...parts.slice(1)];
          return names.map((p) => ({ prompt: asPagePrompt(`${shared} ${p}`) }));
        }
      }
      return parts.map((p) => ({ prompt: asPagePrompt(p) }));
    }
  }

  return [{ prompt }];
};
