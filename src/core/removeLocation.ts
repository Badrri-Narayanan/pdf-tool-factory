import { ToolError } from './errors';
import { decodeImage } from './image/decode';
import { stripMetadata } from './image/metadata';
import { encodeCanvas, renderBitmap } from './image/render';
import { sniffImageFormat, type ImageFormat } from './image/sniff';

export interface CleanedImage {
  bytes: Uint8Array;
  format: Exclude<ImageFormat, 'heic'>;
  /** What was found: true or false, or null when the photo had to be converted and wasn't inspected. */
  hadLocation: boolean | null;
  removed: boolean;
  /** True when a HEIC photo was converted to JPEG. */
  converted: boolean;
}

const HEIC_TO_JPEG_QUALITY = 0.92;

export async function removeLocation(file: Blob): Promise<CleanedImage> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const format = sniffImageFormat(bytes);
  if (!format) throw new ToolError('UNSUPPORTED_FORMAT', 'This file is not a supported image.');

  if (format === 'heic') {
    // HEIC metadata can't be edited here, so the photo is decoded and saved as a JPEG, which keeps none of it.
    const bitmap = await decodeImage(file, format);
    try {
      const jpeg = await encodeCanvas(renderBitmap(bitmap, { background: '#ffffff' }), 'jpeg', HEIC_TO_JPEG_QUALITY);
      return { bytes: jpeg, format: 'jpeg', hadLocation: null, removed: true, converted: true };
    } finally {
      bitmap.close();
    }
  }

  return { ...stripMetadata(bytes, format), format, converted: false };
}
