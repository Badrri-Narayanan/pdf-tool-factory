import { detectDocument } from '../core/scan/detect';
import { scaleQuad, type Quad } from '../core/scan/geometry';
import { applyFilter, warp, type ScanFilter } from '../core/scan/pixels';
import { photoCanvas } from '../core/scan/scanToPdf';

/** Long edge of the photo shown while adjusting corners. */
const DISPLAY_EDGE = 1400;
/** Long edge used to find the page: small is faster and ignores fine detail. */
const DETECT_EDGE = 400;
const PREVIEW_EDGE = 360;

export interface LoadedPhoto {
  /** The photo, upright, for showing and previewing. */
  canvas: OffscreenCanvas;
  url: string;
  /** Detected page corners, as fractions of the photo's width and height. */
  corners: Quad;
}

async function canvasUrl(canvas: OffscreenCanvas, type = 'image/jpeg', quality = 0.85): Promise<string> {
  return URL.createObjectURL(await canvas.convertToBlob({ type, quality }));
}

/** Decodes a photo and finds the page in it. */
export async function loadPhoto(file: File): Promise<LoadedPhoto> {
  const canvas = await photoCanvas(file, DISPLAY_EDGE);
  const scale = Math.min(1, DETECT_EDGE / Math.max(canvas.width, canvas.height));
  const small = new OffscreenCanvas(Math.max(1, Math.round(canvas.width * scale)), Math.max(1, Math.round(canvas.height * scale)));
  const ctx = small.getContext('2d')!;
  ctx.drawImage(canvas, 0, 0, small.width, small.height);
  const corners = scaleQuad(detectDocument(ctx.getImageData(0, 0, small.width, small.height)), 1 / small.width, 1 / small.height);
  return { canvas, url: await canvasUrl(canvas), corners };
}

/** A small picture of how the page will look once flattened and cleaned. */
export async function previewPage(photo: OffscreenCanvas, corners: Quad, filter: ScanFilter): Promise<string> {
  const pixels = photo.getContext('2d')!.getImageData(0, 0, photo.width, photo.height);
  const flat = applyFilter(warp(pixels, scaleQuad(corners, photo.width, photo.height), PREVIEW_EDGE), filter);
  const out = new OffscreenCanvas(flat.width, flat.height);
  out.getContext('2d')!.putImageData(new ImageData(flat.data as Uint8ClampedArray<ArrayBuffer>, flat.width, flat.height), 0, 0);
  return canvasUrl(out);
}
