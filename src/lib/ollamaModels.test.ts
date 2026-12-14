import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchOllamaModelsViaHttp, parseOllamaTags } from './ollamaModels';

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

describe('fetchOllamaModelsViaHttp', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it.each(['headers', 'body'])('aborts a scan stalled while reading %s', async (phase) => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', (_url: string, { signal }: { signal: AbortSignal }) => {
      const stalled = () =>
        new Promise<never>((_, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        });
      return phase === 'headers'
        ? stalled()
        : Promise.resolve({ ok: true, json: stalled });
    });

    const rejection = expect(fetchOllamaModelsViaHttp()).rejects.toMatchObject({
      name: 'AbortError',
    });
    await vi.advanceTimersByTimeAsync(5_000);
    await rejection;
  });
});
