import type { Node, Edge } from 'reactflow';
import type { ScreenData, InteractionEdgeData } from '../types/canvas';

export const STORAGE_KEY = 'openweave.canvas.v1';

/** Per-project canvas storage key (legacy STORAGE_KEY is the migrated-from key). */
export const canvasKeyForProject = (projectId: string): string =>
  `openweave.canvas.${projectId}`;

export interface PersistedCanvas {
  nodes: Node<ScreenData>[];
  edges: Edge<InteractionEdgeData>[];
}

export const emptyCanvas = (): PersistedCanvas => ({ nodes: [], edges: [] });

const asNonEmptyString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;

export const sanitizeNode = (node: Node<ScreenData>): Node<ScreenData> => {
  const data = (node.data ?? {}) as Partial<ScreenData>;
  const interrupted = Boolean(data?.isGenerating);

  return {
    id: node.id,
    type: 'screenNode',
    position: {
      x: Number.isFinite(node.position?.x) ? node.position.x : 0,
      y: Number.isFinite(node.position?.y) ? node.position.y : 0,
    },
    data: {
      title: interrupted && !data?.htmlCode ? 'Interrupted generation' : data?.title ?? 'Screen',
      htmlCode: data?.htmlCode ?? '',
      designTokens: Array.isArray(data?.designTokens) ? data.designTokens : [],
      deviceType:
        data?.deviceType === 'mobile' || data?.deviceType === 'desktop'
          ? data.deviceType
          : undefined,
      prompt: typeof data?.prompt === 'string' ? data.prompt : undefined,
      generationError: interrupted
        ? (asNonEmptyString(data?.generationError) ?? 'Generation interrupted')
        : asNonEmptyString(data?.generationError),
      isGenerating: false,
    },
  };
};

export const sanitizeEdge = (
  edge: Edge<InteractionEdgeData>,
): Edge<InteractionEdgeData> => ({
  id: edge.id,
  source: edge.source,
  target: edge.target,
  sourceHandle: edge.sourceHandle,
  targetHandle: edge.targetHandle,
  type: 'interaction',
  label: edge.label,
  data: { interaction: edge.data?.interaction ?? 'navigate' },
});

/** Parses a persisted canvas payload; previous-version payloads load with defaults. */
export const parsePersistedCanvas = (raw: string | null): PersistedCanvas => {
  if (!raw) return emptyCanvas();

  try {
    const parsed = JSON.parse(raw) as Partial<PersistedCanvas>;
    return {
      nodes: Array.isArray(parsed.nodes) ? parsed.nodes.map(sanitizeNode) : [],
      edges: Array.isArray(parsed.edges) ? parsed.edges.map(sanitizeEdge) : [],
    };
  } catch {
    return emptyCanvas();
  }
};
