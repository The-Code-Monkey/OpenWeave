export interface PositionedScreen {
  id: string;
  position: { x: number; y: number };
}

export interface Point {
  x: number;
  y: number;
}

/** Fixed screen-node width from the node styles. */
export const SCREEN_WIDTH = 320;
/** Minimum node height plus the standard gap, used as occupied height. */
const OCCUPIED_HEIGHT = 268;
const GAP = 48;
const STEP_X = SCREEN_WIDTH + GAP;
const STEP_Y = OCCUPIED_HEIGHT;
const ANCHOR: Point = { x: 120, y: 120 };

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const rectFor = (p: Point): Rect => ({ x: p.x, y: p.y, width: SCREEN_WIDTH, height: OCCUPIED_HEIGHT });

const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const isFree = (candidate: Point, occupied: Rect[]): boolean => {
  const rect = rectFor(candidate);
  return occupied.every((other) => !overlaps(rect, other));
};

/**
 * First free slot for a new screen. Pure function of the current screens:
 * beside the source screen when one is given (stepping down past occupied
 * neighbours), otherwise the first free slot in row-major scan order from
 * the canvas anchor, reusing space freed by deletions.
 */
export const placementForNewScreen = (
  screens: readonly PositionedScreen[],
  sourceScreenId?: string,
): Point => {
  const occupied = screens.map((s) => rectFor(s.position));

  if (sourceScreenId) {
    const source = screens.find((s) => s.id === sourceScreenId);
    if (source) {
      for (let step = 0; step <= screens.length + 1; step++) {
        const candidate = {
          x: source.position.x + STEP_X,
          y: source.position.y + step * STEP_Y,
        };
        if (isFree(candidate, occupied)) return candidate;
      }
    }
  }

  for (let row = 0; row <= screens.length + 1; row++) {
    for (let col = 0; col <= screens.length + 1; col++) {
      const candidate = { x: ANCHOR.x + col * STEP_X, y: ANCHOR.y + row * STEP_Y };
      if (isFree(candidate, occupied)) return candidate;
    }
  }

  return { ...ANCHOR };
};
