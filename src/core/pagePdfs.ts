import { PDFDocument, degrees } from 'pdf-lib';
import { toToolError } from './errors';
import type { Rotation } from './image/render';
import { loadPdf } from './pdf';

export interface PageSpec {
  /** 0-based page index in the source PDF. */
  index: number;
  /** Clockwise rotation added on top of the page's own rotation. */
  rotation: Rotation;
}

/**
 * Builds one new PDF per list of pages, all taken from a single source PDF.
 * Covers reorder, delete, rotate, extract (one list) and split (several lists).
 */
export async function buildPdfs(
  source: Uint8Array,
  outputs: PageSpec[][],
  onProgress: (value: number) => void = () => {},
): Promise<Uint8Array[]> {
  const doc = await loadPdf(source, 0);
  const pageCount = doc.getPageCount();
  const total = outputs.reduce((sum, pages) => sum + pages.length, 0);
  if (total === 0 || outputs.some((pages) => pages.length === 0)) throw new Error('Every output needs at least one page.');
  if (outputs.flat().some(({ index }) => !Number.isInteger(index) || index < 0 || index >= pageCount)) {
    throw new Error('Page index out of range.');
  }

  const results: Uint8Array[] = [];
  let copied = 0;
  for (const pages of outputs) {
    const out = await PDFDocument.create();
    try {
      const copies = await out.copyPages(doc, pages.map((p) => p.index));
      copies.forEach((page, i) => {
        const added = pages[i].rotation;
        if (added) page.setRotation(degrees(normalizeAngle(page.getRotation().angle + added)));
        out.addPage(page);
      });
    } catch (err) {
      throw toToolError(err, 0);
    }
    results.push(await out.save({ useObjectStreams: true }));
    copied += pages.length;
    onProgress(copied / total);
  }
  return results;
}

/** Cuts a list into consecutive chunks of `size` (the last chunk may be shorter). */
export function chunk<T>(items: T[], size: number): T[][] {
  if (!Number.isInteger(size) || size < 1) throw new RangeError('Chunk size must be a positive integer.');
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

const normalizeAngle = (angle: number) => ((angle % 360) + 360) % 360;
