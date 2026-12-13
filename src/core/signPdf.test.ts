import { describe, expect, it } from 'vitest';
import { PDFDocument, degrees, scale } from 'pdf-lib';
import { signPdf, type Placement } from './signPdf';
import { openPdf } from '../lib/inspect';
import { makeEncryptedPdf, makeImage, makePdf } from '../test/fixtures';

const pdfFile = (bytes: Uint8Array) => new File([bytes as Uint8Array<ArrayBuffer>], 'a.pdf', { type: 'application/pdf' });

/** Renders page 1 at 1 px per point and returns a pixel reader for the displayed page. */
async function renderFirstPage(pdf: Uint8Array) {
  const { doc, close } = await openPdf(pdfFile(pdf));
  try {
    const page = await doc.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    const dark = (x: number, y: number) => data.data[(Math.round(y) * data.width + Math.round(x)) * 4] < 100;
    return { width: canvas.width, height: canvas.height, dark };
  } finally {
    await close();
  }
}

async function pageWith(setup: (doc: PDFDocument) => void): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  setup(doc);
  return doc.save();
}

/** Black 100 × 50 signature, so its height is half its width. */
const signature = () => makeImage('png', 100, 50, '#000000');

async function expectSignatureAt(pdf: Uint8Array, placement: Omit<Placement, 'page'>) {
  const signed = await signPdf(pdf, await signature(), [{ page: 0, ...placement }]);
  const { width, height, dark } = await renderFirstPage(signed);
  const left = placement.x * width;
  const top = placement.y * height;
  const w = placement.width * width;
  const h = w / 2;
  const [cx, cy] = [left + w / 2, top + h / 2];
  expect(dark(cx, cy)).toBe(true);
  expect(dark(left + 3, top + 3)).toBe(true);
  expect(dark(left + w - 3, top + h - 3)).toBe(true);
  expect(dark(left - 4, cy)).toBe(false);
  expect(dark(left + w + 4, cy)).toBe(false);
  expect(dark(cx, top - 4)).toBe(false);
  expect(dark(cx, top + h + 4)).toBe(false);
}

describe('signPdf', () => {
  const placement = { x: 0.1, y: 0.2, width: 0.4 };

  for (const angle of [0, 90, 180, 270]) {
    it(`puts the signature where it was placed on a page rotated ${angle}°`, async () => {
      const pdf = await pageWith((doc) => doc.addPage([300, 400]).setRotation(degrees(angle)));
      await expectSignatureAt(pdf, placement);
    });
  }

  it('measures from the crop box, not the full sheet', async () => {
    const pdf = await pageWith((doc) => {
      const page = doc.addPage([300, 400]);
      page.setCropBox(50, 60, 200, 300);
    });
    await expectSignatureAt(pdf, placement);
  });

  it('is not moved by a coordinate change the page leaves behind', async () => {
    const pdf = await pageWith((doc) => doc.addPage([300, 400]).pushOperators(scale(0.5, 0.5)));
    await expectSignatureAt(pdf, placement);
  });

  it('places the signature on several pages and leaves the rest alone', async () => {
    const pdf = await makePdf(3);
    const signed = await signPdf(pdf, await signature(), [
      { page: 0, ...placement },
      { page: 2, ...placement },
      { page: 2, x: 0.5, y: 0.7, width: 0.3 },
    ]);
    const doc = await PDFDocument.load(signed);
    expect(doc.getPageCount()).toBe(3);
    const second = await PDFDocument.create();
    const [copy] = await second.copyPages(doc, [1]);
    second.addPage(copy);
    const untouched = await renderFirstPage(await second.save());
    expect(untouched.dark(untouched.width * 0.3, untouched.height * 0.3)).toBe(false);
  });

  it('reports progress up to 1', async () => {
    const seen: number[] = [];
    await signPdf(await makePdf(1), await signature(), [{ page: 0, ...placement }], (v) => seen.push(v));
    expect(seen.at(-1)).toBe(1);
  });

  it('rejects a page that does not exist and an empty placement list', async () => {
    const pdf = await makePdf(1);
    await expect(signPdf(pdf, await signature(), [{ page: 1, ...placement }])).rejects.toThrow('out of range');
    await expect(signPdf(pdf, await signature(), [])).rejects.toThrow();
  });

  it('reports a password-protected PDF', async () => {
    await expect(signPdf(await makeEncryptedPdf(), await signature(), [{ page: 0, ...placement }])).rejects.toMatchObject({ code: 'ENCRYPTED_PDF' });
  });
});
