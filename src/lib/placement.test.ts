import { describe, expect, it } from 'vitest';
import { placementForNewScreen, type PositionedScreen } from './placement';

const screen = (id: string, x: number, y: number): PositionedScreen => ({
  id,
  position: { x, y },
});

describe('placementForNewScreen', () => {
  it('places the first screen at the anchor', () => {
    expect(placementForNewScreen([])).toEqual({ x: 120, y: 120 });
  });

  it('finds the next free slot beside existing screens', () => {
    const screens = [screen('a', 120, 120)];
    expect(placementForNewScreen(screens)).toEqual({ x: 488, y: 120 });
  });

  it('reuses a slot freed by deletion instead of relying on count', () => {
    const screens = [screen('a', 120, 120), screen('c', 856, 120)];
    expect(placementForNewScreen(screens)).toEqual({ x: 488, y: 120 });
  });

  it('places beside a source screen, stepping down past occupied neighbours', () => {
    const screens = [
      screen('src', 120, 120),
      screen('right-of-src', 488, 120),
    ];
    expect(placementForNewScreen(screens, 'src')).toEqual({ x: 488, y: 1668 });
  });

  it('never overlaps an existing screen', () => {
    const screens = [screen('a', 120, 120), screen('b', 488, 120), screen('c', 120, 1668)];
    const placed = placementForNewScreen(screens);
    const overlaps = screens.some(
      (s) =>
        Math.abs(placed.x - s.position.x) < 320 && Math.abs(placed.y - s.position.y) < 1548,
    );
    expect(overlaps).toBe(false);
  });
});
