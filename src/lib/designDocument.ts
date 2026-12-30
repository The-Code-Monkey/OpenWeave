export const DESIGN_STORAGE_KEY = 'openweave.design.v1';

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
  const lines = content.split('\n');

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
    if (/^\s*(`{3,}|~{3,})/.test(line)) {
      inFence = !inFence;
      continue;
    }
    const withinFrontmatter =
      hasFrontmatterOpen &&
      (frontmatterClose === -1 ? index > firstContentLine : index < frontmatterClose);
    if (withinFrontmatter || inFence) continue;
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

/** A YAML mapping entry counts as valued when its text is not empty and not a comment. */
const hasMappingValue = (raw: string): boolean => {
  const value = raw.trim();
  return value !== '' && !value.startsWith('#');
};

/**
 * True when `primary` is a direct entry of a single-line flow mapping such as
 * `{primary: "#111111"}`. Nested entries like `{shades: {primary: "#1"}}` do
 * not count; a trailing comment after the closing brace is ignored.
 */
const flowMappingHasPrimary = (flow: string): boolean => {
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
  if (end === -1) return false;
  const entries: string[] = [];
  let entry = '';
  let nested = 0;
  for (const ch of `${flow.slice(1, end)},`) {
    if (ch === '{') {
      nested += 1;
      entry += ch;
    } else if (ch === '}') {
      nested -= 1;
      entry += ch;
    } else if (ch === ',' && nested === 0) {
      entries.push(entry);
      entry = '';
    } else {
      entry += ch;
    }
  }
  return entries.some((candidate) => {
    const match = /^primary:\s*(.*)$/.exec(candidate.trim());
    return match !== null && hasMappingValue(match[1]);
  });
};
