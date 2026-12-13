import { describe, expect, it } from 'vitest';
import { parsePersistedCanvas } from './persistence';

describe('parsePersistedCanvas', () => {
  it('loads a previous-version payload with safe defaults', () => {
    const raw = JSON.stringify({
      nodes: [
        {
          id: 'screen-1',
          type: 'screenNode',
          position: { x: 10, y: 20 },
          data: { title: 'Old screen', htmlCode: '<p>hi</p>' },
        },
      ],
      edges: [
        { id: 'edge-1', source: 'screen-1', target: 'screen-1', type: 'interaction' },
      ],
    });
    const parsed = parsePersistedCanvas(raw);
    expect(parsed.nodes).toHaveLength(1);
    expect(parsed.nodes[0].data.designTokens).toEqual([]);
    expect(parsed.nodes[0].data.prompt).toBeUndefined();
    expect(parsed.nodes[0].data.isGenerating).toBe(false);
    expect(parsed.edges[0].data?.interaction).toBe('navigate');
  });

  it('marks interrupted generations and preserves their prompt for retry', () => {
    const raw = JSON.stringify({
      nodes: [
        {
          id: 'screen-1',
          type: 'screenNode',
          position: { x: 0, y: 0 },
          data: {
            title: 'Generating…',
            htmlCode: '',
            designTokens: [],
            prompt: 'A checkout page',
            isGenerating: true,
          },
        },
      ],
      edges: [],
    });
    const node = parsePersistedCanvas(raw).nodes[0];
    expect(node.data.title).toBe('Interrupted generation');
    expect(node.data.isGenerating).toBe(false);
    expect(node.data.prompt).toBe('A checkout page');
    expect(node.data.generationError).toBeTruthy();
  });

  it('keeps an interrupted regeneration content and title', () => {
    const raw = JSON.stringify({
      nodes: [
        {
          id: 'screen-1',
          type: 'screenNode',
          position: { x: 0, y: 0 },
          data: {
            title: 'Checkout',
            htmlCode: '<p>old</p>',
            designTokens: ['--brand'],
            isGenerating: true,
          },
        },
      ],
      edges: [],
    });
    const node = parsePersistedCanvas(raw).nodes[0];
    expect(node.data.title).toBe('Checkout');
    expect(node.data.htmlCode).toBe('<p>old</p>');
  });

  it('returns an empty canvas for missing or malformed payloads', () => {
    expect(parsePersistedCanvas(null)).toEqual({ nodes: [], edges: [] });
    expect(parsePersistedCanvas('not json')).toEqual({ nodes: [], edges: [] });
  });
});
