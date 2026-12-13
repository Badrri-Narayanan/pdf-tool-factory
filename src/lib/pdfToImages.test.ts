import { describe, expect, it } from 'vitest';
import { PDFDocument, rgb } from 'pdf-lib';
import { MAX_EDGE, MAX_PIXELS, pageImageName, pdfToImages, renderScale } from './pdfToImages';
import { makeEncryptedPdf, makePdf, readPixel } from '../test/fixtures';

const pdfFile = (bytes: Uint8Array, name = 'report.pdf') => new File([bytes as Uint8Array<ArrayBuffer>], name, { type: 'application/pdf' });

async function bitmapSize(file: File): Promise<[number, number]> {
  const bitmap = await createImageBitmap(file);
  return [bitmap.width, bitmap.height];
}

describe('renderScale', () => {
  it('turns DPI into pixels per point', () => {
    expect(renderScale(612, 792, 144)).toEqual({ scale: 2, reduced: false });
  });

  it('caps huge pages to what phones can draw', () => {
    const { scale, reduced } = renderScale(2000, 2000, 300);
    expect(reduced).toBe(true);
    expect(2000 * scale * 2000 * scale).toBeLessThanOrEqual(MAX_PIXELS + 1);
  });

  it('caps a very long edge', () => {
    const { scale } = renderScale(10_000, 50, 150);
    expect(10_000 * scale).toBeLessThanOrEqual(MAX_EDGE);
  });
});

describe('pageImageName', () => {
  it('pads page numbers so files sort in order', () => {
    expect(pageImageName('report.pdf', 3, 12, 'png')).toBe('report-page-03.png');
    expect(pageImageName('Scan.PDF', 7, 9, 'jpeg')).toBe('Scan-page-7.jpg');
    expect(pageImageName('.pdf', 1, 1, 'png')).toBe('document-page-1.png');
  });
});

describe('pdfToImages', () => {
  it('draws the chosen pages at the chosen resolution', async () => {
    const seen: number[] = [];
    const { files, reduced } = await pdfToImages(pdfFile(await makePdf(3, [72, 144])), [0, 2], { format: 'png', dpi: 144 }, (v) => seen.push(v));
    expect(files.map((f) => f.name)).toEqual(['report-page-1.png', 'report-page-3.png']);
    expect(files.every((f) => f.type === 'image/png')).toBe(true);
    expect(await bitmapSize(files[0])).toEqual([144, 288]);
    expect(reduced).toBe(false);
    expect(seen).toEqual([0.5, 1]);
  });

  it('saves JPG on a white background and keeps the page content', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([100, 100]).drawRectangle({ x: 0, y: 50, width: 50, height: 50, color: rgb(0, 0, 0) });
    const { files } = await pdfToImages(pdfFile(await doc.save()), [0], { format: 'jpeg', dpi: 72 });
    expect(files[0].name).toBe('report-page-1.jpg');
    expect(files[0].type).toBe('image/jpeg');
    const bytes = new Uint8Array(await files[0].arrayBuffer());
    expect((await readPixel(bytes, 25, 25))[0]).toBeLessThan(40); // top-left square is black
    expect((await readPixel(bytes, 75, 75))[0]).toBeGreaterThan(230); // the rest is white
  });

  it('stops when aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(pdfToImages(pdfFile(await makePdf(2)), [0, 1], { format: 'png', dpi: 72 }, undefined, controller.signal)).rejects.toThrow();
  });

  it('rejects pages that do not exist and a password-protected PDF', async () => {
    await expect(pdfToImages(pdfFile(await makePdf(1)), [1], { format: 'png', dpi: 72 })).rejects.toThrow('out of range');
    await expect(pdfToImages(pdfFile(await makeEncryptedPdf()), [0], { format: 'png', dpi: 72 })).rejects.toMatchObject({ code: expect.stringMatching(/ENCRYPTED_PDF|CORRUPT_FILE/) });
  });
});
