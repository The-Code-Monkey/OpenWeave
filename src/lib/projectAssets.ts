export const PROJECT_IMAGES_KEY = 'openweave.assets.v1';

/** Per-project attached-images storage key. */
export const imagesKeyForProject = (projectId: string): string =>
  `openweave.assets.${projectId}`;

export interface ProjectImage {
  id: string;
  name: string;
  dataUrl: string;
}

const isImageDataUrl = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('data:image/');

/** Parses persisted project images; absent/malformed payloads load as none. */
export const parseProjectImages = (raw: string | null): ProjectImage[] => {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ProjectImage =>
          !!item &&
          typeof item === 'object' &&
          isImageDataUrl((item as ProjectImage).dataUrl),
      )
      .map((item, index) => ({
        id: typeof item.id === 'string' && item.id ? item.id : `img-${index}`,
        name: typeof item.name === 'string' && item.name ? item.name : 'image',
        dataUrl: item.dataUrl,
      }));
  } catch {
    return [];
  }
};

export const serializeProjectImages = (images: ProjectImage[]): string =>
  JSON.stringify(images);

/** Base64 payloads for the provider `images` field, prefix stripped. */
export const toImagePayload = (images: ProjectImage[]): string[] =>
  images
    .map((image) => image.dataUrl.split(',')[1] ?? '')
    .filter((data) => data.length > 0);
