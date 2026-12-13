import { describe, expect, it } from 'vitest';
import { PDFDocument, degrees } from 'pdf-lib';
import { fillPlaceholders, pageLabel, stampPdf, type StampOptions } from './stampPdf';
import { openPdf } from '../lib/inspect';
import { makeEncryptedPdf, makePdf } from '../test/fixtures';

const NONE: StampOptions = { watermark: null, pageNumbers: null, header: '', footer: '' };
const pdfFile = (bytes: Uint8Array) => new File([bytes as Uint8Array<ArrayBuffer>], 'a.pdf', { type: 'application/pdf' });

/** Text of each page and a reader that says whether a region of a rendered page has ink. */
async function inspect(pdf: Uint8Array) {
  const { doc, close } = await openPdf(pdfFile(pdf));
  try {
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const text = (await page.getTextContent()).items.map((item) => ('str' in item ? item.str : '')).join('|');
      const viewport = page.getViewport({ scale: 1 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
      /** Darkest value in the region given as fractions of the displayed page. */
      const darkest = (x0: number, y0: number, x1: number, y1: number) => {
        let min = 255;
        for (let y = Math.floor(y0 * data.height); y < y1 * data.height; y++) {
          for (let x = Math.floor(x0 * data.width); x < x1 * data.width; x++) min = Math.min(min, data.data[(y * data.width + x) * 4]);
        }
        return min;
      };
      /** Lightest value in the region. */
      const lightest = (x0: number, y0: number, x1: number, y1: number) => {
        let max = 0;
        for (let y = Math.floor(y0 * data.height); y < y1 * data.height; y++) {
          for (let x = Math.floor(x0 * data.width); x < x1 * data.width; x++) max = Math.max(max, data.data[(y * data.width + x) * 4]);
        }
        return max;
      };
      pages.push({ text, darkest, lightest });
    }
    return pages;
  } finally {
    await close();
  }
}

describe('labels', () => {
  it('formats page numbers and fills placeholders', () => {
    expect(pageLabel('number', 3, 9)).toBe('3');
    expect(pageLabel('page-number', 3, 9)).toBe('Page 3');
    expect(pageLabel('page-of-total', 3, 9)).toBe('Page 3 of 9');
    expect(fillPlaceholders('Draft – {page}/{total}', 2, 5)).toBe('Draft – 2/5');
  });
});

describe('stampPdf', () => {
  it('numbers every page in the chosen format', async () => {
    const out = await stampPdf(await makePdf(3), { ...NONE, pageNumbers: { position: 'bottom-center', format: 'page-of-total', startAt: 1, skipFirstPage: false } });
    expect((await inspect(out)).map((p) => p.text)).toEqual(['Page 1 of 3', 'Page 2 of 3', 'Page 3 of 3']);
  });

  it('can skip the cover page and start from another number', async () => {
    const out = await stampPdf(await makePdf(3), { ...NONE, pageNumbers: { position: 'bottom-right', format: 'page-of-total', startAt: 5, skipFirstPage: true } });
    expect((await inspect(out)).map((p) => p.text)).toEqual(['', 'Page 5 of 6', 'Page 6 of 6']);
  });

  for (const angle of [0, 90, 180, 270]) {
    it(`puts the page number bottom right of a page rotated ${angle}°`, async () => {
      const doc = await PDFDocument.create();
      doc.addPage([300, 400]).setRotation(degrees(angle));
      const out = await stampPdf(await doc.save(), { ...NONE, pageNumbers: { position: 'bottom-right', format: 'number', startAt: 8, skipFirstPage: false } });
      const [page] = await inspect(out);
      expect(page.darkest(0.7, 0.85, 1, 1)).toBeLessThan(120);
      expect(page.darkest(0, 0, 0.6, 0.8)).toBe(255);
    });
  }

  it('writes the header at the top and the footer at the bottom', async () => {
    const out = await stampPdf(await makePdf(2, [400, 300]), { ...NONE, header: 'Quarterly report', footer: 'Confidential · {page}/{total}' });
    const [first, second] = await inspect(out);
    expect(first.text).toBe('Quarterly report|Confidential · 1/2');
    expect(second.text).toContain('2/2');
    expect(first.darkest(0.2, 0, 0.8, 0.15)).toBeLessThan(120);
    expect(first.darkest(0, 0.85, 0.5, 1)).toBeLessThan(120);
    expect(first.darkest(0, 0.3, 1, 0.7)).toBe(255);
  });

  it('draws a faint watermark across the middle', async () => {
    const out = await stampPdf(await makePdf(1, [300, 400]), { ...NONE, watermark: { text: 'DRAFT', size: 'large', opacity: 0.25 } });
    const [page] = await inspect(out);
    expect(page.text).toBe('DRAFT');
    const middle = page.darkest(0.4, 0.4, 0.6, 0.6);
    expect(middle).toBeLessThan(250);
    expect(middle).toBeGreaterThan(150); // faint, not solid
    expect(page.darkest(0, 0, 0.1, 0.1)).toBe(255);
  });

  it('rejects text the standard fonts cannot write', async () => {
    await expect(stampPdf(await makePdf(1), { ...NONE, header: '報告書' })).rejects.toMatchObject({ code: 'UNSUPPORTED_TEXT' });
  });

  it('needs something to add, and reports a password-protected PDF', async () => {
    await expect(stampPdf(await makePdf(1), NONE)).rejects.toThrow('Nothing to add');
    await expect(stampPdf(await makeEncryptedPdf(), { ...NONE, header: 'x' })).rejects.toMatchObject({ code: 'ENCRYPTED_PDF' });
  });
});

describe('stampPdf over page content', () => {
  it('keeps the page number readable on a page filled to the edge', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([300, 400]).drawRectangle({ x: 0, y: 0, width: 300, height: 400 }); // solid black page
    const out = await stampPdf(await doc.save(), { ...NONE, pageNumbers: { position: 'bottom-center', format: 'number', startAt: 1, skipFirstPage: false } });
    const [page] = await inspect(out);
    // Without a backing the area around the number would be black text on a black page.
    expect(page.lightest(0.45, 0.9, 0.55, 0.96)).toBeGreaterThan(240);
    expect(page.lightest(0.1, 0.1, 0.4, 0.4)).toBeLessThan(20);
  });
});
