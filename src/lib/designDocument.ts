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
  if (!hasFrontmatterOpen) {
    problems.push('Missing YAML front matter (opening ---).');
  } else {
    const closeIndex = lines.findIndex(
      (l, i) => i > firstContentLine && l.trim() === '---',
    );
    if (closeIndex === -1) {
      problems.push('Unterminated YAML front matter (closing ---).');
    } else {
      const frontmatter = lines.slice(firstContentLine + 1, closeIndex);
      let inColors = false;
      let seenColors = false;
      let hasPrimary = false;
      for (const line of frontmatter) {
        if (/^colors:\s*$/.test(line)) {
          inColors = true;
          seenColors = true;
          continue;
        }
        if (inColors) {
          if (/^\S/.test(line)) {
            inColors = false;
          } else if (/^\s+primary:\s*\S/.test(line)) {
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
  }

  const headings = lines
    .map((l) => l.match(/^##\s+(.+?)\s*$/)?.[1].toLowerCase())
    .filter((h): h is string => Boolean(h));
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
