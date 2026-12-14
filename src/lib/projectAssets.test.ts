import { describe, expect, it } from 'vitest';
import {
  parseProjectImages,
  serializeProjectImages,
  toImagePayload,
  type ProjectImage,
} from './projectAssets';

const LOGO: ProjectImage = {
  id: 'img-1',
  name: 'logo.png',
  dataUrl: 'data:image/png;base64,AAA',
};

describe('parseProjectImages', () => {
  it('round-trips stored images', () => {
    expect(parseProjectImages(serializeProjectImages([LOGO]))).toEqual([LOGO]);
  });

  it('drops malformed entries and payloads', () => {
    expect(parseProjectImages(null)).toEqual([]);
    expect(parseProjectImages('not json')).toEqual([]);
    expect(
      parseProjectImages(
        JSON.stringify([{ name: 'x', dataUrl: 'https://example.com/x.png' }]),
      ),
    ).toEqual([]);
  });
});

describe('toImagePayload', () => {
  it('strips data URL prefixes', () => {
    expect(toImagePayload([LOGO])).toEqual(['AAA']);
    expect(toImagePayload([])).toEqual([]);
  });
});
