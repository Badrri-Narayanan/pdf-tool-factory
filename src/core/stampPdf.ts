import { StandardFonts, degrees, grayscale, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { ToolError, toToolError } from './errors';
import { displayFrame, toPdfPoint, type DisplayFrame } from './pageSpace';
import { loadPdf } from './pdf';
import { isWinAnsi } from './winAnsi';

export type NumberPosition = 'bottom-center' | 'bottom-right' | 'top-right';
export type NumberFormat = 'number' | 'page-number' | 'page-of-total';
export type WatermarkSize = 'small' | 'medium' | 'large';

export interface StampOptions {
  watermark: { text: string; size: WatermarkSize; opacity: number } | null;
  pageNumbers: { position: NumberPosition; format: NumberFormat; startAt: number; skipFirstPage: boolean } | null;
  /** Centred at the top of every page. `{page}` and `{total}` are replaced. */
  header: string;
  /** At the bottom left of every page. `{page}` and `{total}` are replaced. */
  footer: string;
}

/** Distance from the page edge, in points (about 12 mm). */
const MARGIN = 34;
const TEXT_SIZE = 10;
/** Share of the page's diagonal the watermark spans. */
const WATERMARK_SPAN: Record<WatermarkSize, number> = { small: 0.4, medium: 0.6, large: 0.8 };

export function pageLabel(format: NumberFormat, page: number, total: number): string {
  if (format === 'number') return String(page);
  if (format === 'page-number') return `Page ${page}`;
  return `Page ${page} of ${total}`;
}

export const fillPlaceholders = (text: string, page: number, total: number) =>
  text.replaceAll('{page}', String(page)).replaceAll('{total}', String(total));

export function hasStamp(options: StampOptions): boolean {
  return Boolean(options.watermark?.text.trim() || options.pageNumbers || options.header.trim() || options.footer.trim());
}

/** Adds a watermark, page numbers, a header and a footer to every page, upright as each page is displayed. */
export async function stampPdf(source: Uint8Array, options: StampOptions, onProgress: (value: number) => void = () => {}): Promise<Uint8Array> {
  if (!hasStamp(options)) throw new Error('Nothing to add.');
  const texts = [options.watermark?.text ?? '', options.header, options.footer];
  if (!texts.every(isWinAnsi)) throw new ToolError('UNSUPPORTED_TEXT', 'Text has characters the standard fonts cannot write.');

  const doc = await loadPdf(source, 0);
  try {
    const regular = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const pages = doc.getPages();
    const numbered = options.pageNumbers?.skipFirstPage ? pages.length - 1 : pages.length;
    pages.forEach((page, i) => {
      const frame = displayFrame(page);
      const total = pages.length;
      if (options.watermark?.text.trim()) drawWatermark(page, frame, bold, options.watermark);
      if (options.header.trim()) drawLine(page, frame, regular, fillPlaceholders(options.header.trim(), i + 1, total), 'top', 'center');
      if (options.footer.trim()) drawLine(page, frame, regular, fillPlaceholders(options.footer.trim(), i + 1, total), 'bottom', 'left');
      const numbers = options.pageNumbers;
      if (numbers && !(numbers.skipFirstPage && i === 0)) {
        const n = numbers.startAt + i - (numbers.skipFirstPage ? 1 : 0);
        const [edge, align] = numbers.position.split('-') as ['top' | 'bottom', 'center' | 'right'];
        drawLine(page, frame, regular, pageLabel(numbers.format, n, numbers.startAt + numbered - 1), edge, align);
      }
      onProgress(((i + 1) / pages.length) * 0.9);
    });
    const bytes = await doc.save({ useObjectStreams: true });
    onProgress(1);
    return bytes;
  } catch (err) {
    throw toToolError(err, 0);
  }
}

/** One line of small text along the top or bottom edge of the displayed page. */
function drawLine(page: PDFPage, frame: DisplayFrame, font: PDFFont, text: string, edge: 'top' | 'bottom', align: 'left' | 'center' | 'right') {
  const size = Math.min(TEXT_SIZE, frame.width / 40);
  const margin = Math.min(MARGIN, frame.width / 12, frame.height / 12);
  const width = font.widthOfTextAtSize(text, size);
  const ascent = font.heightAtSize(size, { descender: false });
  const descent = font.heightAtSize(size) - ascent;
  const dx = align === 'left' ? margin : align === 'center' ? (frame.width - width) / 2 : frame.width - margin - width;
  const dy = edge === 'top' ? margin + ascent : frame.height - margin;
  const rotate = degrees(frame.rotation);
  // A white backing keeps the text readable where the page has content right to its edge, such as a scan.
  const pad = size * 0.3;
  const [bx, by] = toPdfPoint(frame, dx - pad, dy + descent + pad);
  page.drawRectangle({ x: bx, y: by, width: width + 2 * pad, height: ascent + descent + 2 * pad, color: rgb(1, 1, 1), rotate });
  const [x, y] = toPdfPoint(frame, dx, dy);
  page.drawText(text, { x, y, size, font, color: grayscale(0.2), rotate });
}

/** Large faint text across the middle of the displayed page, running up from bottom left to top right. */
function drawWatermark(page: PDFPage, frame: DisplayFrame, font: PDFFont, watermark: NonNullable<StampOptions['watermark']>) {
  const text = watermark.text.trim();
  const angle = Math.atan2(frame.height, frame.width);
  const diagonal = Math.hypot(frame.width, frame.height);
  const size = (diagonal * WATERMARK_SPAN[watermark.size]) / font.widthOfTextAtSize(text, 1);
  const width = font.widthOfTextAtSize(text, size);
  const capHeight = font.heightAtSize(size, { descender: false }) * 0.7;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  // Start of the baseline, so the text is centred on the page (displayed coordinates, y down).
  const dx = frame.width / 2 - (width / 2) * cos + (capHeight / 2) * sin;
  const dy = frame.height / 2 + (width / 2) * sin + (capHeight / 2) * cos;
  const [x, y] = toPdfPoint(frame, dx, dy);
  page.drawText(text, {
    x,
    y,
    size,
    font,
    color: grayscale(0.5),
    opacity: watermark.opacity,
    rotate: degrees(frame.rotation + (angle * 180) / Math.PI),
  });
}
