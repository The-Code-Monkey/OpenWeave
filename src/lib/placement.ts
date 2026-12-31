import { MIN_SCREEN_HEIGHT } from './screenSize';

export interface PositionedScreen {
  id: string;
  position: { x: number; y: number };
  /** Occupied width (device width); defaults to the legacy 320px node. */
  width?: number;
  /** Measured rendered height when known; previews grow past the minimum. */
  height?: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Legacy node width, used when a screen carries no device width. */
export const SCREEN_WIDTH = 320;
/** Label-pill clearance above every card. */
const LABEL_CLEARANCE = 48;
/** Minimum node height plus the label-pill clearance, as occupied height. */
const OCCUPIED_HEIGHT = MIN_SCREEN_HEIGHT + LABEL_CLEARANCE;
const GAP = 48;
const STEP_Y = OCCUPIED_HEIGHT;
const ANCHOR: Point = { x: 120, y: 120 };

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const widthOf = (s: PositionedScreen): number => s.width ?? SCREEN_WIDTH;

/** Occupied height: the measured preview height when known (previews grow
 * past the minimum), else the minimum card plus label clearance. */
const occupiedHeightOf = (s: PositionedScreen): number =>
  s.height && Number.isFinite(s.height)
    ? Math.max(s.height, MIN_SCREEN_HEIGHT) + LABEL_CLEARANCE
    : OCCUPIED_HEIGHT;

const rectFor = (p: PositionedScreen): Rect => ({
  x: p.position.x,
  y: p.position.y,
  width: widthOf(p),
  height: occupiedHeightOf(p),
});

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** True when any two screens' occupied rectangles intersect. */
export const screensOverlap = (screens: readonly PositionedScreen[]): boolean => {
  const rects = screens.map(rectFor);
  return rects.some((a, i) => rects.some((b, j) => j > i && overlaps(a, b)));
};

const isFree = (candidate: Point, occupied: Rect[], newWidth: number): boolean => {
  const rect: Rect = { x: candidate.x, y: candidate.y, width: newWidth, height: OCCUPIED_HEIGHT };
  return occupied.every((other) => !overlaps(rect, other));
};

/**
 * First free slot for a new screen. Pure function of the current screens:
 * beside the source screen when one is given (stepping down past occupied
 * neighbours), otherwise the first free slot in row-major scan order from
 * the canvas anchor, reusing space freed by deletions. Horizontal steps
 * follow the widest existing screen so device-sized nodes never overlap.
 */
export const placementForNewScreen = (
  screens: readonly PositionedScreen[],
  sourceScreenId?: string,
  newWidth: number = SCREEN_WIDTH,
): Point => {
  const occupied = screens.map(rectFor);
  const stepX = Math.max(SCREEN_WIDTH, newWidth, ...screens.map(widthOf)) + GAP;

  if (sourceScreenId) {
    const source = screens.find((s) => s.id === sourceScreenId);
    if (source) {
      for (let step = 0; step <= screens.length + 1; step++) {
        const candidate = {
          x: source.position.x + widthOf(source) + GAP,
          y: source.position.y + step * STEP_Y,
        };
        if (isFree(candidate, occupied, newWidth)) return candidate;
      }
    }
  }

  for (let row = 0; row <= screens.length + 1; row++) {
    for (let col = 0; col <= screens.length + 1; col++) {
      const candidate = { x: ANCHOR.x + col * stepX, y: ANCHOR.y + row * STEP_Y };
      if (isFree(candidate, occupied, newWidth)) return candidate;
    }
  }

  return { ...ANCHOR };
};
