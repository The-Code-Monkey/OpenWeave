import { OLLAMA_UNREACHABLE_MESSAGE } from './ollamaModels';
import type { ScreenDeviceType } from '../types/canvas';

export const OLLAMA_GENERATE_ENDPOINT = 'http://localhost:11434/api/generate';

// Mirrors DEFAULT_SYSTEM_PROMPT in src-tauri/src/ai/mod.rs (the Rust backend
// is unreachable from a plain browser `pnpm dev` session).
export const DEFAULT_SYSTEM_PROMPT = `You are OpenWeave's screen builder. When a project DESIGN.md is provided below, it is the normative source of truth for colour, typography, spacing, shape, motion, voice, and components: never invent palette, font, spacing, or radius values outside it — if a needed value is missing, use the closest DESIGN.md token.

Output contract — reply with exactly one HTML fragment and nothing else: no Markdown fences, no explanation, no <!DOCTYPE>, <html>, <head>, or <body> elements.

1. Do not emit one upfront stylesheet. Immediately before each top-level block, emit a small <style> block containing only the layout rules that block's markup uses (grids, flex, positioning), referencing the injected design-token variables; the host collects and consolidates all style blocks. Do NOT declare :root custom properties or token values: the host injects those from DESIGN.md before your styles. All styling must go through those variables; do not use inline style attributes. The injected variables available are exactly: --color-primary, --color-secondary, --color-tertiary, --color-neutral, --color-surface, --color-on-surface, --color-error, --spacing-xs, --spacing-sm, --spacing-md, --spacing-lg, --spacing-xl, --radius-sm, --radius-md, --radius-lg, --radius-full, --type-headline-lg-size, --type-headline-lg-weight, --type-headline-lg-line, --type-headline-md-size, --type-headline-md-weight, --type-headline-md-line, --type-body-lg-size, --type-body-lg-weight, --type-body-lg-line, --type-body-md-size, --type-body-md-weight, --type-body-md-line, --type-label-md-size, --type-label-md-weight, --type-label-md-line, --font-stack, --motion-state-change-duration, --motion-state-change-delay, --motion-state-change-timing, --motion-surface-enter-duration, --motion-surface-enter-delay, --motion-surface-enter-timing. The host also injects component classes button-primary, button-secondary, card, and input-default — use them instead of restyling those components. The host also injects layout utilities .container, .section, .grid, .col-1 through .col-12, .col-full, .flex, .flex-col, .items-center, and .justify-between — compose markup with them instead of defining your own grid/layout classes, and never redefine them. Keep each style block compact: generic layout classes only, no exhaustive per-component rules.
2. Follow with semantic markup using the DESIGN.md component names as classes where they apply (for example button-primary, card, input-default). Use realistic copy in the DESIGN.md voice, with accessible labels, visible focus states, and semantic elements (header, main, nav, button, label). Emit the document as discrete top-level semantic blocks in page order — the style block first, then header/nav, then each main section, then footer — so the page builds top-to-bottom.
3. No <script>, no external assets, fonts, or images — use CSS shapes, gradients, or initials as placeholders. Links and buttons are inert placeholders (href="#").`;

/** The screen-builder contract plus the device-size instruction (#4). */
export const deviceSystemPrompt = (device: ScreenDeviceType): string =>
  `${DEFAULT_SYSTEM_PROMPT} When project context is provided below, reuse its person/brand name, navigation labels, and contact details exactly; never invent alternatives.

4. ${
    device === 'mobile'
      ? 'Design for a mobile screen exactly 450px wide with flowing height (at least 1500px tall): a single stacked column, large tap targets, no desktop side-by-side layouts or horizontal scrolling. Keep the fragment focused and complete.'
      : 'Design for a desktop screen exactly 1440px wide with flowing height (at least 1500px tall): use the full width with multi-column layouts where they suit the content, and no horizontal scrolling. Keep the fragment focused and complete.'
  }`;

// Mirrors DESIGN_MD_SYSTEM_PROMPT in src-tauri/src/ai/mod.rs.
export const DESIGN_MD_SYSTEM_PROMPT = `You are OpenWeave's design-system author. Write exactly one DESIGN.md document and nothing else: no explanation, and no Markdown code fence around the document.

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
- Do's and Don'ts must be specific to this product, not generic advice.`;

export const screenSystemPrompt = (
  designMd: string | undefined,
  device: ScreenDeviceType = 'desktop',
): string => {
  const system = deviceSystemPrompt(device);
  const trimmed = designMd?.trim();
  return trimmed
    ? `${system}\n\n## Project DESIGN.md (normative — follow it exactly)\n\n${trimmed}`
    : system;
};

/** Mirrors `strip_code_fences` in the Rust backend. */
export const stripCodeFences = (text: string): string => {
  const trimmed = text.trim();
  if (!trimmed.startsWith('```')) return trimmed;
  const withoutOpen = trimmed.includes('\n') ? trimmed.slice(trimmed.indexOf('\n') + 1) : trimmed;
  const closing = withoutOpen.lastIndexOf('```');
  return (closing >= 0 ? withoutOpen.slice(0, closing) : withoutOpen).trim();
};

/**
 * Inserts the closing `---` before the first `##` heading when a generated
 * document opened YAML front matter but never closed it (a common model
 * slip that otherwise fails every section check downstream).
 */
export const closeUnterminatedFrontmatter = (text: string): string => {
  const lines = text.split('\n');
  const open = lines.findIndex((l) => l.trim() !== '');
  if (open < 0 || lines[open].trim() !== '---') return text;
  const firstHeading = lines.findIndex((l, i) => i > open && /^##\s/.test(l));
  const alreadyClosed = lines.some((l, i) => i > open && (firstHeading < 0 || i < firstHeading) && l.trim() === '---');
  if (firstHeading < 0 || alreadyClosed) return text;
  lines.splice(firstHeading, 0, '---', '');
  return lines.join('\n');
};

/**
 * Commit points for the staged preview: completed structural blocks and
 * completed text-level elements (headings, paragraphs, buttons, links,
 * images), so the preview — and its cursor — tracks the write head closely
 * without reloading per token.
 */
const STAGE_BOUNDARY =
  /<\/(section|header|footer|main|article|nav|form|ul|ol|figure|blockquote|pre|table|h[1-6]|p|button|li|a)>\s*$|<img\b[^>]*>\s*$/i;

/** True when accumulated stream text ends at a completed element boundary. */
export const isStageBoundary = (accumulated: string): boolean =>
  STAGE_BOUNDARY.test(accumulated);

/**
 * Collects every `<style>` block from a generated fragment (models now emit
 * one small style block per top-level block), dedupes identical rules, and
 * reassembles a single stylesheet at the top. Fragments without style
 * blocks are returned unchanged.
 */
export const consolidateStyles = (html: string): string => {
  const styles: string[] = [];
  const rest = html.replace(/<style[^>]*>([\s\S]*?)<\/style>/gi, (_match, css: string) => {
    styles.push(css);
    return '';
  });
  if (styles.length === 0) return html;
  // Split into top-level rules by brace matching so nested blocks
  // (@media etc.) stay intact.
  const segments: string[] = [];
  for (const css of styles) {
    let depth = 0;
    let start = 0;
    for (let i = 0; i < css.length; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') {
        depth--;
        if (depth === 0) {
          segments.push(css.slice(start, i + 1));
          start = i + 1;
        }
      }
    }
    if (css.slice(start).trim()) segments.push(css.slice(start));
  }
  // Keep the LAST occurrence of a repeated rule: retaining the first would
  // let an earlier rule win the cascade after a style-only edit re-applies it.
  const rules: string[] = [];
  const emitted = new Set<string>();
  for (let i = segments.length - 1; i >= 0; i -= 1) {
    const rule = segments[i].trim();
    if (!rule || emitted.has(rule)) continue;
    emitted.add(rule);
    rules.push(rule);
  }
  rules.reverse();
  const body = rest.trim();
  return rules.length > 0 ? `<style>${rules.join('')}</style>\n${body}` : body;
};

/** Text delta from one Ollama `/api/generate` NDJSON line, if any. */
export const parseGenerateLine = (line: string): string | undefined => {
  if (!line.trim()) return undefined;
  try {
    const value = JSON.parse(line) as { response?: unknown; message?: { content?: unknown } };
    if (typeof value.response === 'string') return value.response;
    return typeof value.message?.content === 'string' ? value.message.content : undefined;
  } catch {
    return undefined;
  }
};

const decodeEntities = (text: string): string =>
  text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, digits: string) => {
      const code = Number(digits);
      // fromCharCode truncates above 0xFFFF; validate the code point range.
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff &&
        !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code)
        : _;
    });

/** Mirrors `derive_title` in the Rust backend (first h1, then h2, then title, then prompt). */
export const deriveTitle = (html: string, prompt: string): string => {
  for (const tag of ['h1', 'h2', 'title']) {
    const match = html.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
    const text = match ? decodeEntities(match[1].replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim() : '';
    if (text) return text.length > 80 ? `${text.slice(0, 79).trimEnd()}…` : text;
  }
  const firstLine = prompt.split('\n').map((l) => l.trim()).find(Boolean)?.replace(/\s+/g, ' ') ?? '';
  return firstLine ? (firstLine.length > 60 ? `${firstLine.slice(0, 59).trimEnd()}…` : firstLine) : 'Generated Screen';
};

/** Mirrors `extract_design_tokens` in the Rust backend. */
export const extractDesignTokens = (html: string): string[] => {
  const tokens: string[] = [];
  for (const match of html.matchAll(/--([A-Za-z_][A-Za-z0-9_-]*)/g)) {
    const name = `--${match[1]}`;
    if (!tokens.includes(name)) tokens.push(name);
  }
  return tokens;
};

export interface StreamGenerateArgs {
  model: string;
  prompt: string;
  system: string;
  images?: string[];
  onProgress?: (accumulated: string) => void;
  signal?: AbortSignal;
}

/**
 * Browser-only fallback used when the Tauri shell is unavailable (plain
 * `pnpm dev`): streams from Ollama's `/api/generate` NDJSON endpoint,
 * mirroring the Rust `generate_*` commands' payload and fence stripping.
 */
export const streamGenerateViaHttp = async ({
  model,
  prompt,
  system,
  images,
  onProgress,
  signal,
}: StreamGenerateArgs): Promise<string> => {
  let response: Response;
  try {
    response = await fetch(OLLAMA_GENERATE_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        system,
        prompt,
        stream: true,
        options: { temperature: 0.2 },
        ...(images && images.length > 0 ? { images } : {}),
      }),
      signal,
    });
  } catch {
    if (signal?.aborted) throw new Error('Generation cancelled');
    throw new Error(OLLAMA_UNREACHABLE_MESSAGE);
  }
  if (!response.ok) {
    // A reachable server can still reject the request: report its status and
    // error body instead of blaming the connection.
    let detail = '';
    try {
      detail = (await response.text()).trim().slice(0, 300);
    } catch {
      // Body unreadable; report the status alone.
    }
    throw new Error(
      detail
        ? `Ollama returned ${response.status}: ${detail}`
        : `Ollama returned ${response.status}.`,
    );
  }
  if (!response.body) throw new Error('Ollama returned an empty response.');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let accumulated = '';
  const consume = (line: string) => {
    const delta = parseGenerateLine(line);
    if (delta) {
      accumulated += delta;
      onProgress?.(accumulated);
    }
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      lines.forEach(consume);
    }
  } catch (err) {
    if (signal?.aborted) {
      await reader.cancel().catch(() => {});
      throw new Error('Generation cancelled');
    }
    throw err;
  }
  if (signal?.aborted) throw new Error('Generation cancelled');
  buffer += decoder.decode();
  consume(buffer);
  return stripCodeFences(accumulated);
};
