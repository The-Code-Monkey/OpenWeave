export const DESIGN_STORAGE_KEY = 'openweave.design.v1';

/** Per-project DESIGN.md storage key. */
export const designKeyForProject = (projectId: string): string =>
  `openweave.design.${projectId}`;

export type DesignSource = 'generated' | 'user';

export interface DesignDocument {
  content: string;
  source: DesignSource;
  updatedAt: string;
}

export const parseDesignDocument = (raw: string | null): DesignDocument | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<DesignDocument>;
    if (!parsed || typeof parsed.content !== 'string' || parsed.content.trim() === '') {
      return null;
    }
    return {
      content: parsed.content,
      source: parsed.source === 'generated' ? 'generated' : 'user',
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return null;
  }
};

export const serializeDesignDocument = (doc: DesignDocument): string =>
  JSON.stringify(doc);

/**
 * Light acceptance gate mirroring the DESIGN.md linter's key checks:
 * frontmatter present, a colors.primary token defined, Overview and Colors
 * sections present, and no duplicate section headings. Returns problem
 * strings; an empty array means the document is acceptable.
 */
export const validateDesignDocument = (content: string): string[] => {
  const problems: string[] = [];
  // Normalize Windows line endings: a trailing \r defeats the end-anchored
  // front-matter matches below.
  const lines = content.replace(/\r\n?/g, '\n').split('\n');

  const firstContentLine = lines.findIndex((l) => l.trim() !== '');
  const hasFrontmatterOpen = firstContentLine >= 0 && lines[firstContentLine].trim() === '---';
  const frontmatterClose = hasFrontmatterOpen
    ? lines.findIndex((l, i) => i > firstContentLine && l.trim() === '---')
    : -1;
  if (!hasFrontmatterOpen) {
    problems.push('Missing YAML front matter (opening ---).');
  } else if (frontmatterClose === -1) {
    problems.push('Unterminated YAML front matter (closing ---).');
  } else {
    const frontmatter = lines.slice(firstContentLine + 1, frontmatterClose);
    let inColors = false;
    let seenColors = false;
    let hasPrimary = false;
    let colorsChildIndent: number | null = null;
    for (const line of frontmatter) {
      const colorsLine = /^colors:\s*(.*)$/.exec(line);
      if (colorsLine) {
        seenColors = true;
        const rest = colorsLine[1].trim();
        if (rest.startsWith('{')) {
          // Single-line flow mapping; the section is complete on this line.
          inColors = false;
          if (flowMappingHasPrimary(rest)) hasPrimary = true;
        } else if (rest === '' || rest.startsWith('#')) {
          // Bare key or trailing comment: block children may follow.
          inColors = true;
          colorsChildIndent = null;
        } else {
          inColors = false;
        }
        continue;
      }
      if (!inColors) continue;
      if (line.trim() === '' || /^\s*#/.test(line)) continue;
      if (!/^\s/.test(line)) {
        inColors = false;
      } else {
        const indent = line.length - line.trimStart().length;
        if (colorsChildIndent === null) colorsChildIndent = indent;
        const primary = /^\s*primary:\s*(.*)$/.exec(line);
        if (primary && indent === colorsChildIndent && hasMappingValue(primary[1])) {
          hasPrimary = true;
        }
      }
    }
    if (!seenColors) {
      problems.push('Front matter has no colors section.');
    } else if (!hasPrimary) {
      problems.push('Front matter colors has no primary token.');
    }
  }

  // Only headings in the Markdown body outside fenced code blocks are real
  // sections; front matter (a YAML block, not body) is skipped as well.
  const headings: string[] = [];
  let inFence = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const withinFrontmatter =
      hasFrontmatterOpen &&
      (frontmatterClose === -1 ? index > firstContentLine : index < frontmatterClose);
    // Front-matter lines are YAML, not body: skip them before touching the
    // fence state, so backticks inside a YAML block scalar cannot flip it
    // and hide the real sections.
    if (withinFrontmatter) continue;
    if (/^\s*(`{3,}|~{3,})/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const heading = line.match(/^##\s+(.+?)\s*$/)?.[1].toLowerCase();
    if (heading) headings.push(heading);
  }
  const seen = new Set<string>();
  for (const heading of headings) {
    if (seen.has(heading)) {
      problems.push(`Duplicate section heading: ## ${heading}`);
    }
    seen.add(heading);
  }
  if (!seen.has('overview')) problems.push('Missing ## Overview section.');
  if (!seen.has('colors')) problems.push('Missing ## Colors section.');

  return problems;
};

const unquote = (value: string): string => {
  const trimmed = value.trim();
  return trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
    ? trimmed.slice(1, -1)
    : trimmed;
};

/** Strips a trailing YAML comment outside quotes; a comment-only value becomes ''. */
export const stripYamlComment = (raw: string): string => {
  let inQuote: string | null = null;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (inQuote) {
      if (ch === inQuote) inQuote = null;
    } else if (ch === '"' || ch === "'") {
      inQuote = ch;
    } else if (ch === '#' && (i === 0 || /\s/.test(raw[i - 1]))) {
      return raw.slice(0, i).trim();
    }
  }
  return raw.trim();
};

const kebab = (key: string): string =>
  key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

/** Front-matter section heads → the CSS variable prefix buildTokenCss emits. */
const TOKEN_HEADS: Record<string, string> = {
  colors: 'color',
  rounded: 'radius',
  typography: 'type',
};

/** Typography property names → the suffixes buildTokenCss emits for them. */
const TYPE_PROPS: Record<string, string> = {
  fontFamily: 'family',
  fontSize: 'size',
  fontWeight: 'weight',
  lineHeight: 'line',
};

/** `{colors.primary}` → `var(--color-primary)`; `{typography.body-md.fontSize}`
 * resolves to the `--type-body-md-size` variable the builder defines; plain
 * values pass through. */
const resolveTokenRef = (value: string): string =>
  value.replace(/\{([\w.-]+)\}/g, (_, path: string) => {
    const parts = path.split('.');
    const head = TOKEN_HEADS[parts[0]] ?? parts[0];
    const segments = parts.slice(1).map((segment, index, all) =>
      parts[0] === 'typography' && index === all.length - 1
        ? (TYPE_PROPS[segment] ?? kebab(segment))
        : kebab(segment),
    );
    return `var(--${[head, ...segments].join('-')})`;
  });

/** Layout utilities injected with every screen, so models don't rewrite
 * grid/container/section plumbing on each generation. */
const LAYOUT_CSS = [
  '.container{max-width:1200px;margin:0 auto;}',
  '.section{padding:var(--spacing-xl);}',
  '.grid{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:var(--spacing-lg);align-items:start;}',
  ...Array.from({ length: 12 }, (_, i) => `.col-${i + 1}{grid-column:span ${i + 1};}`),
  '.col-full{grid-column:1/-1;}',
  '.flex{display:flex;gap:var(--spacing-md);}',
  '.flex-col{flex-direction:column;}',
  '.items-center{align-items:center;}',
  '.justify-between{justify-content:space-between;}',
].join('');

/**
 * Builds the token stylesheet (`:root` custom properties plus component
 * classes) from DESIGN.md front matter, so generated screens don't have to
 * re-emit token values. Line-based subset parser for the front matter shape
 * the design prompt produces: top-level sections, indented keys, and one
 * level of nesting under typography/motion/components entries.
 */
export const buildTokenCss = (content: string): string => {
  const lines = content.replace(/\r\n?/g, '\n').split('\n');
  const open = lines.findIndex((l) => l.trim() !== '');
  if (open < 0 || lines[open].trim() !== '---') return '';
  const close = lines.findIndex((l, i) => i > open && l.trim() === '---');
  if (close < 0) return '';

  const vars: string[] = [];
  const rules: string[] = [];
  let section = '';
  let entry = '';
  let currentRule: string[] | null = null;
  let firstFontFamily: string | null = null;

  const varName = (parts: string[]): string => `--${parts.map(kebab).join('-')}`;
  const closeRule = () => {
    if (currentRule) rules.push(`${currentRule.join('')}}`);
    currentRule = null;
  };

  for (const line of lines.slice(open + 1, close)) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const indent = line.length - line.trimStart().length;
    const match = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/.exec(line.trim());
    if (!match) continue;
    const [, key, rawValue] = match;
    const value = unquote(stripYamlComment(rawValue));

    if (indent === 0) {
      section = key;
      entry = '';
      closeRule();
      // Single-line flow mapping: `colors: {primary: "#111111"}`.
      if (value.startsWith('{')) {
        for (const [flowKey, flowValue] of parseFlowEntries(rawValue)) {
          const decoded = unquote(stripYamlComment(flowValue));
          if (!decoded) continue;
          if (section === 'colors') vars.push(`${varName(['color', flowKey])}:${decoded};`);
          else if (section === 'spacing') vars.push(`${varName(['spacing', flowKey])}:${decoded};`);
          else if (section === 'rounded') vars.push(`${varName(['radius', flowKey])}:${decoded};`);
        }
      }
      continue;
    }
    if (indent === 2) {
      entry = key;
      if (section === 'components') {
        closeRule();
        currentRule = [`.${kebab(key)}{`];
        continue;
      }
      if (!value) continue;
      if (section === 'colors') vars.push(`${varName(['color', key])}:${value};`);
      else if (section === 'spacing') vars.push(`${varName(['spacing', key])}:${value};`);
      else if (section === 'rounded') vars.push(`${varName(['radius', key])}:${value};`);
      continue;
    }
    if (indent !== 4 || !entry) continue;
    if (!value) continue;
    if (section === 'typography') {
      const prop =
        key === 'fontFamily' ? 'family'
        : key === 'fontSize' ? 'size'
        : key === 'fontWeight' ? 'weight'
        : key === 'lineHeight' ? 'line'
        : null;
      if (prop) {
        vars.push(`${varName(['type', entry, prop])}:${value};`);
        // Aliases for the --font-* names models commonly invent.
        vars.push(`${varName(['font', entry, prop === 'line' ? 'line-height' : prop])}:${value};`);
      }
      if (key === 'fontFamily' && !firstFontFamily) firstFontFamily = value;
    } else if (section === 'motion') {
      const prop =
        key === 'duration' ? 'duration'
        : key === 'delay' ? 'delay'
        : key === 'timingFunction' ? 'timing'
        : null;
      if (prop) {
        vars.push(`${varName(['motion', entry, prop])}:${value};`);
        if (prop === 'timing') vars.push(`${varName(['motion', entry, 'timing-function'])}:${value};`);
      }
    } else if (section === 'components' && currentRule) {
      // Design keys like `rounded` are not CSS properties; emit the real one.
      const prop = key === 'rounded' ? 'border-radius' : kebab(key);
      currentRule.push(`${prop}:${resolveTokenRef(value)};`);
    }
  }
  closeRule();

  if (firstFontFamily) {
    vars.push(`--font-stack:${firstFontFamily};`);
    vars.push(`--font-family-base:${firstFontFamily};`);
    vars.push(`--font-family:${firstFontFamily};`);
  }
  return `:root{${vars.join('')}}${rules.join('')}${LAYOUT_CSS}`;
};

/** A YAML mapping entry counts as valued when its text is not empty and not a comment. */
const hasMappingValue = (raw: string): boolean => {
  const value = raw.trim();
  return value !== '' && !value.startsWith('#');
};

/**
 * Parses a single-line YAML flow mapping (`{key: value, ...}`) into entries.
 * Quoted values are kept verbatim; nested mappings stay part of their entry's
 * value; a trailing comment after the closing brace is ignored.
 */
export const parseFlowEntries = (flow: string): Array<[string, string]> => {
  let depth = 0;
  let end = -1;
  for (let i = 0; i < flow.length; i += 1) {
    if (flow[i] === '{') depth += 1;
    else if (flow[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end === -1) return [];
  const chunks: string[] = [];
  let entry = '';
  let nested = 0;
  let inQuote: string | null = null;
  for (const ch of `${flow.slice(1, end)},`) {
    if (inQuote) {
      entry += ch;
      if (ch === inQuote) inQuote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inQuote = ch;
      entry += ch;
      continue;
    }
    if (ch === '{') {
      nested += 1;
      entry += ch;
    } else if (ch === '}') {
      nested -= 1;
      entry += ch;
    } else if (ch === ',' && nested === 0) {
      chunks.push(entry);
      entry = '';
    } else {
      entry += ch;
    }
  }
  chunks.push(entry);
  return chunks.flatMap((raw) => {
    const match = /^([\w-]+)\s*:\s*(.*)$/.exec(raw.trim());
    return match ? [[match[1], match[2].trim()] as [string, string]] : [];
  });
};

/**
 * True when `primary` is a direct entry of a single-line flow mapping such as
 * `{primary: "#111111"}`. Nested entries like `{shades: {primary: "#1"}}` do
 * not count; a trailing comment after the closing brace is ignored.
 */
const flowMappingHasPrimary = (flow: string): boolean =>
  parseFlowEntries(flow).some(
    ([key, value]) => key === 'primary' && hasMappingValue(value),
  );
