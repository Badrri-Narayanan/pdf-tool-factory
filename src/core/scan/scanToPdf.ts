import { PDFDocument } from 'pdf-lib';
import { compressPdfToSize } from '../compressPdf';
import { decodeImage } from '../image/decode';
import { sniffImageFormat } from '../image/sniff';
import { ToolError, toToolError } from '../errors';
import { isConvex, scaleQuad, type Quad } from './geometry';
import { applyFilter, warp, type ScanFilter } from './pixels';

export interface ScanPage {
  file: File;
  /** Page corners as fractions (0–1) of the photo's width and height, after its EXIF rotation. */
  corners: Quad;
}

export type ScanPageSize = 'a4' | 'letter' | 'fit';

export interface ScanOptions {
  filter: ScanFilter;
  pageSize: ScanPageSize;
  /** Shrink the PDF to fit this many bytes, if set. */
  maxBytes: number | null;
}

export interface ScanResult {
  bytes: Uint8Array;
  /** With a size limit: whether the PDF fits it. */
  fits?: boolean;
}

/** Longer edge of each flattened page, in pixels: about 260 DPI on A4, sharp enough to print. */
export const PAGE_EDGE = 2200;
/** Photos are scaled down to this before flattening, to keep memory use reasonable on phones. */
const WORK_EDGE = 3000;
const JPEG_QUALITY = { document: 0.8, grey: 0.82, colour: 0.85 } as const;
const PAGE_SIZES = { a4: [595.28, 841.89], letter: [612, 792] } as const;
/** "Fit" pages are sized as if scanned at this resolution. */
const FIT_DPI = 200;

/** Decodes a photo (any supported format, EXIF rotation applied) into a canvas no larger than `maxEdge`. */
export async function photoCanvas(file: File, maxEdge: number): Promise<OffscreenCanvas> {
  const format = sniffImageFormat(new Uint8Array(await file.slice(0, 32).arrayBuffer()));
  if (!format) throw new ToolError('UNSUPPORTED_FORMAT', 'Not a supported image.');
  const bitmap = await decodeImage(file, format);
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

/** Flattens and cleans one photo into a page image. */
export async function scanPage(page: ScanPage, filter: ScanFilter, maxEdge = PAGE_EDGE): Promise<{ jpeg: Uint8Array; width: number; height: number }> {
  const photo = await photoCanvas(page.file, WORK_EDGE);
  const corners = scaleQuad(page.corners, photo.width, photo.height);
  if (!isConvex(corners)) throw new ToolError('UNSUPPORTED_FORMAT', 'The page corners cross over.');
  const ctx = photo.getContext('2d')!;
  const flat = applyFilter(warp(ctx.getImageData(0, 0, photo.width, photo.height), corners, maxEdge), filter);
  const out = new OffscreenCanvas(flat.width, flat.height);
  out.getContext('2d')!.putImageData(new ImageData(flat.data as Uint8ClampedArray<ArrayBuffer>, flat.width, flat.height), 0, 0);
  const blob = await out.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY[filter] });
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), width: flat.width, height: flat.height };
}

/** Turns photos of paper pages into one PDF, one page per photo. */
export async function scanToPdf(pages: ScanPage[], options: ScanOptions, onProgress: (value: number) => void = () => {}): Promise<ScanResult> {
  if (pages.length === 0) throw new Error('Add at least one photo.');
  const buildShare = options.maxBytes ? 0.6 : 0.95;
  const doc = await PDFDocument.create();
  for (const [i, page] of pages.entries()) {
    let scanned: Awaited<ReturnType<typeof scanPage>>;
    try {
      scanned = await scanPage(page, options.filter);
    } catch (err) {
      throw toToolError(err instanceof ToolError || err instanceof RangeError ? err : new ToolError('CORRUPT_FILE', 'Could not read this photo.'), i);
    }
    const image = await doc.embedJpg(scanned.jpeg);
    const [pageWidth, pageHeight] = pageSizeFor(options.pageSize, scanned.width, scanned.height);
    const scale = Math.min(pageWidth / scanned.width, pageHeight / scanned.height);
    const [w, h] = [scanned.width * scale, scanned.height * scale];
    doc.addPage([pageWidth, pageHeight]).drawImage(image, { x: (pageWidth - w) / 2, y: (pageHeight - h) / 2, width: w, height: h });
    onProgress(((i + 1) / pages.length) * buildShare);
  }
  const bytes = await doc.save({ useObjectStreams: true });
  if (!options.maxBytes) {
    onProgress(1);
    return { bytes };
  }
  const fitted = await compressPdfToSize(bytes, options.maxBytes, (v) => onProgress(buildShare + v * (1 - buildShare)));
  return { bytes: fitted.bytes, fits: fitted.fits };
}

function pageSizeFor(size: ScanPageSize, width: number, height: number): [number, number] {
  if (size === 'fit') return [(width * 72) / FIT_DPI, (height * 72) / FIT_DPI];
  const [short, long] = PAGE_SIZES[size];
  return width > height ? [long, short] : [short, long];
}
