import { ToolError } from '../core/errors';
import { openPdf } from './inspect';

export type PageImageFormat = 'png' | 'jpeg';

export interface PdfToImagesOptions {
  format: PageImageFormat;
  /** Pixels per inch: a PDF point is 1/72 inch. */
  dpi: number;
}

export interface PageImages {
  files: File[];
  /** True when at least one page was drawn smaller than asked, to stay within what phones can draw. */
  reduced: boolean;
}

/** iPhones refuse canvases over 16,777,216 pixels; some Android browsers refuse edges over 8192. */
export const MAX_PIXELS = 16_000_000;
export const MAX_EDGE = 8192;
const JPEG_QUALITY = 0.92;

/** Scale from PDF points to pixels for a page of this size, capped to a canvas phones can draw. */
export function renderScale(widthPt: number, heightPt: number, dpi: number): { scale: number; reduced: boolean } {
  const wanted = dpi / 72;
  const cap = Math.min(MAX_EDGE / Math.max(widthPt, heightPt), Math.sqrt(MAX_PIXELS / (widthPt * heightPt)));
  return wanted <= cap ? { scale: wanted, reduced: false } : { scale: cap, reduced: true };
}

/** "report.pdf", page 3 of 12, png → "report-page-03.png", so files sort in page order. */
export function pageImageName(pdfName: string, pageNumber: number, pageCount: number, format: PageImageFormat): string {
  const base = pdfName.replace(/\.pdf$/i, '') || 'document';
  const digits = String(pageCount).length;
  return `${base}-page-${String(pageNumber).padStart(digits, '0')}.${format === 'jpeg' ? 'jpg' : 'png'}`;
}

/** Draws the chosen 0-based pages as images, one page at a time to keep memory low. */
export async function pdfToImages(
  file: File,
  pages: number[],
  options: PdfToImagesOptions,
  onProgress: (value: number) => void = () => {},
  signal?: AbortSignal,
): Promise<PageImages> {
  if (pages.length === 0) throw new Error('Choose at least one page.');
  const { doc, close } = await openPdf(file);
  try {
    if (pages.some((index) => !Number.isInteger(index) || index < 0 || index >= doc.numPages)) {
      throw new Error('Page index out of range.');
    }
    const files: File[] = [];
    let reduced = false;
    for (const [done, index] of pages.entries()) {
      signal?.throwIfAborted();
      const page = await doc.getPage(index + 1);
      try {
        const base = page.getViewport({ scale: 1 });
        const fit = renderScale(base.width, base.height, options.dpi);
        reduced ||= fit.reduced;
        const viewport = page.getViewport({ scale: fit.scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        await page.render({ canvas, viewport, background: '#ffffff' }).promise;
        const type = options.format === 'jpeg' ? 'image/jpeg' : 'image/png';
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, JPEG_QUALITY));
        canvas.width = 0;
        if (!blob) throw new ToolError('OUT_OF_MEMORY', 'The page could not be drawn.');
        const name = pageImageName(file.name, index + 1, doc.numPages, options.format);
        files.push(new File([blob], name, { type }));
      } finally {
        page.cleanup();
      }
      onProgress((done + 1) / pages.length);
    }
    return { files, reduced };
  } finally {
    await close();
  }
}
