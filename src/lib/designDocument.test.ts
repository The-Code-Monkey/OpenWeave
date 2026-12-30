import { describe, expect, it } from 'vitest';
import {
  parseDesignDocument,
  serializeDesignDocument,
  validateDesignDocument,
  type DesignDocument,
} from './designDocument';

const VALID = `---
version: alpha
name: Test
colors:
  primary: "#111111"
  neutral: "#FAFAFA"
typography:
  body-md:
    fontFamily: system-ui
    fontSize: 16px
---

## Overview

A test system.

## Colors

- **Primary (#111111):** ink.
`;

describe('validateDesignDocument', () => {
  it('accepts a minimal valid document', () => {
    expect(validateDesignDocument(VALID)).toEqual([]);
  });

  it('reports missing frontmatter', () => {
    const problems = validateDesignDocument('## Overview\n\n## Colors\n');
    expect(problems.some((p) => p.includes('front matter'))).toBe(true);
  });

  it('reports a missing primary colour token', () => {
    const doc = VALID.replace('primary:', 'brand:');
    expect(validateDesignDocument(doc)).toContain(
      'Front matter colors has no primary token.',
    );
  });

  it('reports missing sections and duplicate headings', () => {
    const problems = validateDesignDocument(`${VALID}\n## Colors\n`);
    expect(problems).toContain('Duplicate section heading: ## colors');
    expect(validateDesignDocument('# Title only')).toContain(
      'Missing ## Overview section.',
    );
  });

  it('accepts colors sections written with a trailing comment or an inline mapping', () => {
    const commented = VALID.replace('colors:\n', 'colors: # palette\n');
    expect(validateDesignDocument(commented)).toEqual([]);

    const inline = VALID.replace(
      'colors:\n  primary: "#111111"\n  neutral: "#FAFAFA"\n',
      'colors: {primary: "#111111", neutral: "#FAFAFA"}\n',
    );
    expect(validateDesignDocument(inline)).toEqual([]);
  });

  it('treats an unquoted comment-only primary as having no value', () => {
    const doc = VALID.replace('primary: "#111111"', 'primary: #111111');
    expect(validateDesignDocument(doc)).toContain(
      'Front matter colors has no primary token.',
    );
  });

  it('does not count nested primary tokens', () => {
    const nestedBlock = VALID.replace(
      'primary: "#111111"\n  neutral: "#FAFAFA"',
      'shades:\n    primary: "#111111"\n  neutral: "#FAFAFA"',
    );
    expect(validateDesignDocument(nestedBlock)).toContain(
      'Front matter colors has no primary token.',
    );

    const nestedInline = VALID.replace(
      'colors:\n  primary: "#111111"\n  neutral: "#FAFAFA"\n',
      'colors: {shades: {primary: "#111111"}}\n',
    );
    expect(validateDesignDocument(nestedInline)).toContain(
      'Front matter colors has no primary token.',
    );
  });

  it('ignores headings inside fenced code blocks', () => {
    const fenced = `${VALID}\n\`\`\`md\n## Overview\n## Overview\n\`\`\`\n`;
    expect(validateDesignDocument(fenced)).toEqual([]);
  });

  it('does not count headings written inside the front matter', () => {
    const doc = '---\n## Overview\n---\n\n## Colors\n';
    expect(validateDesignDocument(doc)).toContain('Missing ## Overview section.');
  });
});

describe('parseDesignDocument', () => {
  it('round-trips a stored document', () => {
    const doc: DesignDocument = {
      content: VALID,
      source: 'generated',
      updatedAt: '2026-12-14T00:00:00.000Z',
    };
    expect(parseDesignDocument(serializeDesignDocument(doc))).toEqual(doc);
  });

  it('loads absent or malformed payloads as no document', () => {
    expect(parseDesignDocument(null)).toBeNull();
    expect(parseDesignDocument('not json')).toBeNull();
    expect(parseDesignDocument(JSON.stringify({ content: '  ' }))).toBeNull();
    expect(parseDesignDocument(JSON.stringify({ nope: 1 }))).toBeNull();
  });
});
