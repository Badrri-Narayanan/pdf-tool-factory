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
}

export const DEFAULT_CONVERT_OPTIONS: ConvertOptions = { format: 'same', quality: 'high', maxLongEdge: null };

export interface ConvertedImage {
  bytes: Uint8Array;
  format: EncodeFormat;
  width: number;
  height: number;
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
    const canvas = renderBitmap(bitmap, {
      rotation: input.rotation,
      maxLongEdge: options.maxLongEdge ?? undefined,
      background: format === 'jpeg' ? WHITE : undefined, // JPEG has no transparency
    });
    const bytes = await encodeCanvas(canvas, format, format === 'png' ? undefined : QUALITY[options.quality]);
    return { bytes, format, width: canvas.width, height: canvas.height };
  } finally {
    bitmap.close();
  }
}

const EXTENSIONS: Record<EncodeFormat, string> = { jpeg: 'jpg', png: 'png', webp: 'webp' };

/** "IMG_0001.HEIC" + jpeg → "IMG_0001.jpg" */
export function withExtension(name: string, format: EncodeFormat): string {
  const base = name.replace(/\.[^./\\]+$/, '') || 'image';
  return `${base}.${EXTENSIONS[format]}`;
}
