import { degrees, type PDFPage } from 'pdf-lib';
import { toToolError } from './errors';
import { displayFrame, toPdfPoint } from './pageSpace';
import { loadPdf } from './pdf';

/**
 * Where a signature goes, measured on the page as it is displayed (after its rotation and crop),
 * so it matches what the user saw. All values are fractions of the displayed page size.
 */
export interface Placement {
  /** 0-based page index. */
  page: number;
  /** Left edge, from the left of the displayed page (0–1). */
  x: number;
  /** Top edge, from the top of the displayed page (0–1). */
  y: number;
  /** Width, as a fraction of the displayed page width. The height follows the signature's shape. */
  width: number;
}

/** Stamps the same PNG signature at each placement and returns the new PDF. */
export async function signPdf(
  source: Uint8Array,
  signaturePng: Uint8Array,
  placements: Placement[],
  onProgress: (value: number) => void = () => {},
): Promise<Uint8Array> {
  if (placements.length === 0) throw new Error('Place the signature at least once.');
  const doc = await loadPdf(source, 0);
  const pageCount = doc.getPageCount();
  if (placements.some((p) => !Number.isInteger(p.page) || p.page < 0 || p.page >= pageCount)) {
    throw new Error('Page index out of range.');
  }
  try {
    const image = await doc.embedPng(signaturePng);
    const aspect = image.height / image.width;
    placements.forEach((placement, i) => {
      // pdf-lib wraps the page's own drawing in save/restore before the first draw,
      // so a coordinate change the page leaves behind can't move the signature.
      const page = doc.getPage(placement.page);
      page.drawImage(image, imageBox(page, placement, aspect));
      onProgress(((i + 1) / placements.length) * 0.9);
    });
    const bytes = await doc.save({ useObjectStreams: true });
    onProgress(1);
    return bytes;
  } catch (err) {
    throw toToolError(err, 0);
  }
}

/**
 * Maps a placement from displayed-page fractions to drawImage options in PDF space.
 * The image's bottom-left corner on screen is mapped into the page, and the image is
 * rotated by the page's own rotation so it appears upright when the page is displayed.
 */
export function imageBox(page: PDFPage, placement: Placement, aspect: number) {
  const frame = displayFrame(page);
  const width = placement.width * frame.width;
  const height = width * aspect;
  const [x, y] = toPdfPoint(frame, placement.x * frame.width, placement.y * frame.height + height);
  return { x, y, width, height, rotate: degrees(frame.rotation) };
}
