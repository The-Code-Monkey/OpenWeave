import { describe, expect, it } from 'vitest';
import {
  beginGeneration,
  buildRegenerationPrompt,
  emptyRegistry,
  finishGeneration,
  routeChunk,
  withChunk,
  type ActiveGeneration,
} from './generationRouting';

const entry = (generationId: string, nodeId: string): ActiveGeneration => ({
  generationId,
  nodeId,
  kind: 'new',
  streamedChars: 0,
});

describe('generation routing', () => {
  it('routes chunks only to their own generation while others run', () => {
    let registry = emptyRegistry();
    registry = beginGeneration(registry, entry('gen-a', 'screen-a'));
    registry = beginGeneration(registry, entry('gen-b', 'screen-b'));

    registry = withChunk(registry, 'gen-a', 'hello');
    registry = withChunk(registry, 'gen-b', 'hi!');

    expect(routeChunk(registry, new Set(), 'gen-a')?.nodeId).toBe('screen-a');
    expect(routeChunk(registry, new Set(), 'gen-a')?.streamedChars).toBe(5);
    expect(routeChunk(registry, new Set(), 'gen-b')?.streamedChars).toBe(3);
  });

  it('ignores chunks for unknown, finished, and cancelled generations', () => {
    let registry = beginGeneration(emptyRegistry(), entry('gen-a', 'screen-a'));
    expect(routeChunk(registry, new Set(), 'gen-unknown')).toBeNull();
    expect(routeChunk(registry, new Set(['gen-a']), 'gen-a')).toBeNull();

    registry = finishGeneration(registry, 'gen-a');
    expect(routeChunk(registry, new Set(), 'gen-a')).toBeNull();
    expect(withChunk(registry, 'gen-a', 'late')).toBe(registry);
  });

  it('builds a regeneration prompt carrying the current HTML', () => {
    expect(buildRegenerationPrompt('Make it blue', '<p>old</p>')).toContain('Make it blue');
    expect(buildRegenerationPrompt('Make it blue', '<p>old</p>')).toContain('<p>old</p>');
    expect(buildRegenerationPrompt('From scratch', '  ')).toBe('From scratch');
  });
});
