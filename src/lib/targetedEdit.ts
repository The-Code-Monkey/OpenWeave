import { consolidateStyles } from './ollamaGeneration';

/**
 * Targeted edits: for localized instructions ("make the heading bigger"),
 * the model returns only the replacement element and we splice it into the
 * existing HTML — the rest of the page is never regenerated.
 */

const LOCALIZED_NOUN =
  /\b(heading|title|headline|subheading|button|link|image|img|logo|paragraph|nav|menu|caption|label|input|icon|footer|header)\b/i;

const CSS_TWEAK =
  /\b(font-size|font-weight|colour|color|background|padding|margin|spacing|bigger|smaller|larger|bold|uppercase|lowercase|italic|rounded|border|shadow)\b/i;

export const isLocalizedEdit = (instruction: string): boolean =>
  LOCALIZED_NOUN.test(instruction) || CSS_TWEAK.test(instruction);

/**
 * Best-guess selector for the element a localized instruction targets,
 * used to park the live cursor on it while the edit streams.
 */
export const cursorSelectorForInstruction = (instruction: string): string => {
  const text = instruction.toLowerCase();
  if (/\b(heading|title|headline|subheading)\b/.test(text)) return 'h1,h2,h3,h4,h5,h6';
  if (/\bbutton\b/.test(text)) return 'button,.button-primary,.button-secondary';
  if (/\b(link|anchor)\b/.test(text)) return 'a';
  if (/\b(image|img|photo|picture|plate)\b/.test(text))
    return 'img,[class*="plate" i],[class*="image" i],[class*="photo" i]';
  if (/\b(logo|brand)\b/.test(text)) return '[class*="brand" i],[class*="logo" i]';
  if (/\b(nav|menu)\b/.test(text)) return 'nav,header nav';
  if (/\bfooter\b/.test(text)) return 'footer';
  if (/\bheader\b/.test(text)) return 'header';
  if (/\b(paragraph|text|copy)\b/.test(text)) return 'p';
  if (/\b(input|field|form)\b/.test(text)) return 'input,textarea,form';
  return 'h1,h2,main,section,header';
};

export const EDIT_SYSTEM_PROMPT = `You are making ONE targeted edit to an existing HTML fragment. Two reply shapes, and nothing else:
- CONTENT/STRUCTURE change: reply with ONLY the replacement HTML for the affected element — same tag and classes unless the instruction implies otherwise — preceded by a small <style> block only if new styles are needed for that element.
- PURE CSS/STYLING change (sizes, colours, spacing, weight, case): reply with ONLY a <style> block containing the changed or new rules — no markup at all. The host merges it into the page stylesheet.
No page background, no surrounding sections, no explanation, no markdown fences. Use only the injected design-token variables (var(--color-primary), var(--spacing-md), etc.); do not declare :root token values.`;

export const buildEditPrompt = (instruction: string, currentHtml: string): string =>
  [
    `Instruction: ${instruction}`,
    '',
    'Current HTML (for context — return only the replacement element, not this):',
    currentHtml,
  ].join('\n');

/**
 * Splices a replacement fragment into the current HTML. The fragment's root
 * element(s) replace the best-matching existing element (same tag, then
 * most shared classes); a style-only fragment (pure CSS tweak) merges its
 * rules into the existing stylesheet with markup untouched. Fragment
 * `<style>` blocks are collected and merged via consolidateStyles.
 * Returns null when no target can be identified.
 */
export const spliceFragment = (currentHtml: string, fragmentHtml: string): string | null => {
  if (typeof DOMParser === 'undefined') return null;

  const styles: string[] = [];
  const markup = fragmentHtml.replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, (_m, css: string) => {
    styles.push(css);
    return '';
  });

  const fragmentDoc = new DOMParser().parseFromString(markup, 'text/html');
  const roots = [...fragmentDoc.body.children].filter(
    (el) => el.tagName !== 'SCRIPT' && el.tagName !== 'STYLE',
  );

  const doc = new DOMParser().parseFromString(currentHtml, 'text/html');
  // The parser moves top-level <style> elements into <head>; collect every
  // existing stylesheet first so none are lost in serialization.
  const existingStyles = [...doc.querySelectorAll('style')].map((s) => s.textContent ?? '');
  doc.querySelectorAll('style').forEach((s) => s.remove());

  const serializeBody = (): string =>
    [...doc.body.childNodes]
      .map((n) => (n.nodeType === 1 ? (n as Element).outerHTML : n.textContent ?? ''))
      .join('');

  // Style-only reply (pure CSS tweak): merge the new rules into the existing
  // stylesheet and keep the markup exactly as it was.
  if (roots.length === 0) {
    if (styles.length === 0) return null;
    const combined = [
      ...existingStyles.map((css) => `<style>${css}</style>`),
      ...styles.map((css) => `<style>${css}</style>`),
      serializeBody(),
    ].join('\n');
    return consolidateStyles(combined);
  }

  const first = roots[0];
  const firstClasses = new Set(
    (typeof first.className === 'string' ? first.className : '').split(/\s+/).filter(Boolean),
  );

  let target: Element | null = null;
  let bestScore = -1;
  for (const candidate of doc.querySelectorAll(first.tagName.toLowerCase())) {
    const candidateClasses = new Set(
      (typeof candidate.className === 'string' ? candidate.className : '')
        .split(/\s+/)
        .filter(Boolean),
    );
    let score = 0;
    for (const cls of firstClasses) if (candidateClasses.has(cls)) score++;
    if (score > bestScore) {
      bestScore = score;
      target = candidate;
    }
  }
  if (!target) return null;

  const replacements = roots.map((root) => doc.importNode(root, true));
  for (const node of replacements) target?.before(node);
  target.remove();

  const serialized = serializeBody();
  const combined = [
    ...existingStyles.map((css) => `<style>${css}</style>`),
    ...styles.map((css) => `<style>${css}</style>`),
    serialized,
  ].join('\n');
  return consolidateStyles(combined);
};
