import type { Node, Edge } from 'reactflow';
import type { ScreenData, InteractionEdgeData } from '../types/canvas';
import { placementForNewScreen, screensOverlap, type PositionedScreen } from './placement';
import { widthForDevice } from './screenSize';

export const STORAGE_KEY = 'openweave.canvas.v1';

/** Bumped whenever the persisted canvas shape changes incompatibly. */
export const CANVAS_VERSION = 2;

/** Per-project canvas storage key (legacy STORAGE_KEY is the migrated-from key). */
export const canvasKeyForProject = (projectId: string): string =>
  `openweave.canvas.${projectId}`;

export interface PersistedCanvas {
  version?: number;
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
    const nodes = Array.isArray(parsed.nodes) ? parsed.nodes.map(sanitizeNode) : [];
    const edges = Array.isArray(parsed.edges) ? parsed.edges.map(sanitizeEdge) : [];
    // Unversioned payloads predate the 1440px device widths: 320px-era
    // positions overlap at the new size, so re-space them once. Current saves
    // are stamped and load exactly as stored.
    if (parsed.version !== CANVAS_VERSION && nodesOverlap(nodes)) {
      return { nodes: relayoutNodes(nodes), edges };
    }
    return { nodes, edges };
  } catch {
    return emptyCanvas();
  }
};

const asOccupied = (nodes: Node<ScreenData>[]): PositionedScreen[] =>
  nodes.map((n) => ({
    id: n.id,
    position: n.position,
    width: widthForDevice(n.data.deviceType),
  }));

const nodesOverlap = (nodes: Node<ScreenData>[]): boolean =>
  screensOverlap(asOccupied(nodes));

/** Sequentially re-place nodes at current device widths, keeping their order. */
const relayoutNodes = (nodes: Node<ScreenData>[]): Node<ScreenData>[] => {
  const placed: Node<ScreenData>[] = [];
  return nodes.map((node) => {
    const { x, y } = placementForNewScreen(
      asOccupied(placed),
      undefined,
      widthForDevice(node.data.deviceType),
    );
    const next = { ...node, position: { x, y } };
    placed.push(next);
    return next;
  });
};
