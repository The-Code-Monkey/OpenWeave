import { describe, expect, it } from 'vitest';
import { parseOllamaTags } from './ollamaModels';

describe('parseOllamaTags', () => {
  it('extracts model names in returned order', () => {
    expect(
      parseOllamaTags({
        models: [{ name: 'qwen4-128k:latest', size: 1 }, { name: 'llama3:latest' }],
      }),
    ).toEqual(['qwen4-128k:latest', 'llama3:latest']);
  });

  it('ignores malformed payloads and nameless entries', () => {
    expect(parseOllamaTags(null)).toEqual([]);
    expect(parseOllamaTags({})).toEqual([]);
    expect(parseOllamaTags({ models: [{ size: 1 }, { name: '  ' }, null] })).toEqual([]);
  });
});
