import type { ScreenDeviceType } from '../types/canvas';

/** Fixed canvas sizes per screen device type. Keep widths in sync with
 * `.c-screen-node` / `.c-screen-node.is-mobile` in _screen-node.css. */
export const DESKTOP_WIDTH = 1440;
export const MOBILE_WIDTH = 450;
export const MIN_SCREEN_HEIGHT = 1500;

export type { ScreenDeviceType };

export const widthForDevice = (device: ScreenDeviceType | undefined): number =>
  device === 'mobile' ? MOBILE_WIDTH : DESKTOP_WIDTH;

/**
 * Guesses the target device from the brief wording. Anything that sounds
 * like a phone/app screen is mobile; everything else is a desktop screen.
 */
export const inferDeviceType = (prompt: string): ScreenDeviceType =>
  /\b(mobile|phone|iphone|android|smartphone|ios|app screen)\b/i.test(prompt)
    ? 'mobile'
    : 'desktop';
