import type { PDFDocumentProxy } from 'pdfjs-dist';
import { ToolError } from '../core/errors';
import { sniffImageFormat } from '../core/image/sniff';
import type { Inspector } from './useFileList';
import { loadPdfjs } from './pdfjs';

const THUMB_EDGE = 240;

export interface OpenedPdf {
  doc: PDFDocumentProxy;
  close(): Promise<void>;
}

export const inspectImage: Inspector = async (file) => {
  const head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  if (!sniffImageFormat(head)) throw new ToolError('UNSUPPORTED_FORMAT', 'Not a supported image.');
  // Browsers that can't show HEIC fall back to an icon in FileCard.
  return { thumbUrl: URL.createObjectURL(file) };
};

export const inspectPdf: Inspector = async (file) => {
  const { doc, close } = await openPdf(file);
  try {
    return { pageCount: doc.numPages, thumbUrl: await renderPageThumb(doc, 1) };
  } finally {
    await close();
  }
};

/** Opens a PDF with pdf.js, mapping failures to ToolErrors. Call close() when done. */
export async function openPdf(file: File): Promise<OpenedPdf> {
  const head = new TextDecoder('latin1').decode(await file.slice(0, 1024).arrayBuffer());
  if (!head.includes('%PDF-')) throw new ToolError('UNSUPPORTED_FORMAT', 'Not a PDF.');
  const { getDocument } = await loadPdfjs();
  // useWasm: false keeps pdf.js from fetching its optional wasm decoders.
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), useWasm: false });
  // in pdf.js 6 destroy() lives on the loading task, not the document
  const close = () => task.destroy();
  try {
    return { doc: await task.promise, close };
  } catch (err) {
    await close();
    const encrypted = (err as { name?: string }).name === 'PasswordException';
    throw new ToolError(encrypted ? 'ENCRYPTED_PDF' : 'CORRUPT_FILE', encrypted ? 'Password-protected PDF.' : 'Not a valid PDF.');
  }
}

/** Renders a 1-based page to a PNG object URL, or undefined if that page can't be drawn. */
export async function renderPageThumb(doc: PDFDocumentProxy, pageNumber: number, edge = THUMB_EDGE): Promise<string | undefined> {
  try {
    return (await renderPage(doc, pageNumber, edge)).url;
  } catch {
    return undefined; // a missing thumbnail must not reject an otherwise valid PDF
  }
}

export interface RenderedPage {
  url: string;
  /** Size of the page as displayed (rotation and crop applied), in PDF points. */
  widthPt: number;
  heightPt: number;
}

/** Renders a 1-based page so its longer side is `edge` pixels, as a PNG object URL. Rejects if it can't be drawn. */
export async function renderPage(doc: PDFDocumentProxy, pageNumber: number, edge: number): Promise<RenderedPage> {
  const page = await doc.getPage(pageNumber);
  try {
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: edge / Math.max(base.width, base.height) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    canvas.width = 0; // release the bitmap now rather than at garbage collection
    if (!blob) throw new Error('The page could not be drawn.');
    return { url: URL.createObjectURL(blob), widthPt: base.width, heightPt: base.height };
  } finally {
    page.cleanup();
  }
}
