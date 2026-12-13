import { ToolError } from './errors';
import { decodeImage } from './image/decode';
import type { ImageInput } from './image/prepare';
import { encodeCanvas, renderBitmap, type EncodeFormat } from './image/render';
import { sniffImageFormat, type ImageFormat } from './image/sniff';

export type OutputFormat = 'same' | EncodeFormat;
export type ConvertQuality = 'high' | 'medium' | 'low';

export interface ConvertOptions {
  format: OutputFormat;
  quality: ConvertQuality;
  /** Longest side in pixels; null keeps the original size. Images are never enlarged. */
  maxLongEdge: number | null;
  /** Largest allowed file size in bytes; null for no limit. With a limit, quality is chosen automatically. */
  maxBytes: number | null;
}

export const DEFAULT_CONVERT_OPTIONS: ConvertOptions = { format: 'same', quality: 'high', maxLongEdge: null, maxBytes: null };

export interface ConvertedImage {
  bytes: Uint8Array;
  format: EncodeFormat;
  width: number;
  height: number;
  /** Only with a size limit: whether the file is within it. */
  fits?: boolean;
}

const QUALITY: Record<ConvertQuality, number> = { high: 0.9, medium: 0.8, low: 0.6 };
const WHITE = '#ffffff';

/** "Same as original" for formats the browser can't write: HEIC becomes JPEG, GIF and BMP become PNG. */
export function resolveOutputFormat(source: ImageFormat, requested: OutputFormat): EncodeFormat {
  if (requested !== 'same') return requested;
  if (source === 'jpeg' || source === 'png' || source === 'webp') return source;
  return source === 'heic' ? 'jpeg' : 'png';
}

/** Decodes, rotates, resizes and re-encodes one image. Re-encoding also drops all metadata. */
export async function convertImage(input: ImageInput, options: ConvertOptions): Promise<ConvertedImage> {
  const head = new Uint8Array(await input.file.slice(0, 32).arrayBuffer());
  const source = sniffImageFormat(head);
  if (!source) throw new ToolError('UNSUPPORTED_FORMAT', 'This file is not a supported image.');
  const format = resolveOutputFormat(source, options.format);

  const bitmap = await decodeImage(input.file, source);
  try {
    const render = (maxLongEdge: number | undefined) =>
      renderBitmap(bitmap, {
        rotation: input.rotation,
        maxLongEdge,
        background: format === 'jpeg' ? WHITE : undefined, // JPEG has no transparency
      });
    if (options.maxBytes !== null) {
      const longEdge = Math.min(Math.max(bitmap.width, bitmap.height), options.maxLongEdge ?? Infinity);
      return await encodeWithin(render, format, longEdge, options.maxBytes);
    }
    const canvas = render(options.maxLongEdge ?? undefined);
    const bytes = await encodeCanvas(canvas, format, format === 'png' ? undefined : QUALITY[options.quality]);
    return { bytes, format, width: canvas.width, height: canvas.height };
  } finally {
    bitmap.close();
  }
}

/** Longest side as a share of the starting size, tried in order until the file fits. */
const FIT_SCALES = [1, 0.85, 0.7, 0.55, 0.4, 0.3, 0.2, 0.14, 0.1];
/** Images are not shrunk below this many pixels on the longest side to meet a limit. */
const FIT_MIN_EDGE = 320;
const FIT_MAX_QUALITY = 0.92;
/** Below this, JPEG and WebP get blocky; making the picture smaller looks better than going lower. */
const FIT_MIN_QUALITY = 0.55;
const QUALITY_SEARCH_STEPS = 4;

/**
 * Finds the largest picture size, then the highest quality, that fits in maxBytes. At each size it tries
 * the best quality, then the lowest acceptable one; if only the lowest fits, a short binary search finds
 * the best quality in between. PNG has no quality setting, so only its size changes.
 */
async function encodeWithin(
  render: (maxLongEdge: number) => OffscreenCanvas,
  format: EncodeFormat,
  longEdge: number,
  maxBytes: number,
): Promise<ConvertedImage> {
  const edges = [...new Set(FIT_SCALES.map((scale) => Math.round(longEdge * scale)))].filter(
    (edge, i) => i === 0 || edge >= FIT_MIN_EDGE,
  );
  let smallest: ConvertedImage | null = null;
  for (const edge of edges) {
    const canvas = render(edge);
    const encode = async (quality?: number): Promise<ConvertedImage> => {
      const bytes = await encodeCanvas(canvas, format, quality);
      const result = { bytes, format, width: canvas.width, height: canvas.height };
      if (!smallest || bytes.length < smallest.bytes.length) smallest = result;
      return result;
    };
    const fits = (image: ConvertedImage) => image.bytes.length <= maxBytes;

    if (format === 'png') {
      const image = await encode();
      if (fits(image)) return { ...image, fits: true };
      continue;
    }
    const best = await encode(FIT_MAX_QUALITY);
    if (fits(best)) return { ...best, fits: true };
    let found = await encode(FIT_MIN_QUALITY);
    if (!fits(found)) continue;
    let low = FIT_MIN_QUALITY;
    let high = FIT_MAX_QUALITY;
    for (let i = 0; i < QUALITY_SEARCH_STEPS; i++) {
      const quality = (low + high) / 2;
      const image = await encode(quality);
      if (fits(image)) {
        found = image;
        low = quality;
      } else {
        high = quality;
      }
    }
    return { ...found, fits: true };
  }
  return { ...smallest!, fits: false };
}

const EXTENSIONS: Record<EncodeFormat, string> = { jpeg: 'jpg', png: 'png', webp: 'webp' };

/** "IMG_0001.HEIC" + jpeg → "IMG_0001.jpg" */
export function withExtension(name: string, format: EncodeFormat): string {
  const base = name.replace(/\.[^./\\]+$/, '') || 'image';
  return `${base}.${EXTENSIONS[format]}`;
}
