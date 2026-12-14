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
