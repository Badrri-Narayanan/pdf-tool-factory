import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFName, PDFNumber, PDFRawStream } from 'pdf-lib';
import { compressPdf, compressPdfToSize, SIZE_STEPS } from './compressPdf';
import { recompressImages } from './recompressImages';
import { imageStreams, makeEncryptedPdf, makeImagePdf, makeNoisyAlphaPng, makeNoiseImage, makeTextPdf, makeTransparentPng } from '../test/fixtures';

describe('compressPdf (light/medium)', () => {
  it('shrinks a photo-heavy PDF and keeps it valid', async () => {
    const pdf = await makeImagePdf(await makeNoiseImage('jpeg', 1200, 900), 'jpeg');
    const result = await compressPdf(pdf, 'light');
    expect(result.usedOriginal).toBe(false);
    expect(result.compressedSize).toBeLessThan(result.originalSize);
    expect(result.compressedSize).toBe(result.bytes.length);
    expect((await PDFDocument.load(result.bytes)).getPageCount()).toBe(1);
  });

  it('downsamples to the DPI limit measured against the page size', async () => {
    // 200 pt wide page at 200 DPI → at most round(200 / 72 * 200) = 556 px.
    const pdf = await makeImagePdf(await makeNoiseImage('jpeg', 1200, 900), 'jpeg');
    const [image] = await imageStreams((await compressPdf(pdf, 'light')).bytes);
    expect(image.width).toBeLessThanOrEqual(556);
  });

  it('compresses harder at medium than at light', async () => {
    const pdf = await makeImagePdf(await makeNoiseImage('jpeg', 1200, 900), 'jpeg');
    const light = await compressPdf(pdf, 'light');
    const medium = await compressPdf(pdf, 'medium');
    expect(medium.compressedSize).toBeLessThan(light.compressedSize);
  });

  it('re-encodes uncompressed (Flate) RGB images as JPEG', async () => {
    const pdf = await makeImagePdf(await makeNoiseImage('png', 800, 600), 'png');
    const [image] = await imageStreams((await compressPdf(pdf, 'light')).bytes);
    expect(image.filter).toBe('/DCTDecode');
  });

  it('returns the original unchanged when there is nothing to shrink', async () => {
    const pdf = await makeTextPdf();
    const result = await compressPdf(pdf, 'medium');
    expect(result).toEqual({ bytes: pdf, originalSize: pdf.length, compressedSize: pdf.length, usedOriginal: true });
    expect(result.bytes).toBe(pdf);
  });

  it('leaves images with transparency alone', async () => {
    const pdf = await makeImagePdf(await makeTransparentPng(400, 300), 'png');
    const result = await compressPdf(pdf, 'medium');
    const [image] = await imageStreams(result.bytes);
    expect(image.hasSMask).toBe(true);
    expect(image.filter).not.toBe('/DCTDecode');
  });

  it('never re-encodes soft-mask images, even without /Decode', async () => {
    const source = await makeImagePdf(await makeNoisyAlphaPng(400, 300), 'png');
    const doc = await PDFDocument.load(source);
    const smasks = softMasks(doc);
    expect(smasks).toHaveLength(1);
    smasks[0].dict.delete(PDFName.of('Decode'));
    const pdf = await doc.save();

    const result = await compressPdf(pdf, 'medium');
    const [mask] = softMasks(await PDFDocument.load(result.bytes));
    expect(String(mask.dict.lookup(PDFName.of('Filter')))).toBe('/FlateDecode');
    expect(String(mask.dict.lookup(PDFName.of('ColorSpace')))).toBe('/DeviceGray');
    expect((mask.dict.lookup(PDFName.of('Width')) as PDFNumber).asNumber()).toBe(400);
  });

  it('rejects password-protected PDFs', async () => {
    await expect(compressPdf(await makeEncryptedPdf(), 'light')).rejects.toMatchObject({ code: 'ENCRYPTED_PDF' });
  });
});

describe('compressPdfToSize', () => {
  const photoPdf = async () => makeImagePdf(await makeNoiseImage('jpeg', 1200, 900), 'jpeg');

  it('returns the original when it already fits', async () => {
    const pdf = await photoPdf();
    const result = await compressPdfToSize(pdf, pdf.length);
    expect(result).toMatchObject({ usedOriginal: true, fits: true, compressedSize: pdf.length });
    expect(result.bytes).toBe(pdf);
  });

  it('picks the gentlest step that fits', async () => {
    const pdf = await photoPdf();
    const sizes = await Promise.all(SIZE_STEPS.map(async (step) => (await recompressImages(pdf, step)).length));
    // Steps get strictly smaller for this file, so a limit equal to step 3's size must pick exactly step 3.
    for (let i = 1; i < sizes.length; i++) expect(sizes[i]).toBeLessThan(sizes[i - 1]);

    const result = await compressPdfToSize(pdf, sizes[3]);
    expect(result.fits).toBe(true);
    expect(result.compressedSize).toBe(sizes[3]);

    const justBelow = await compressPdfToSize(pdf, sizes[3] - 1);
    expect(justBelow.compressedSize).toBe(sizes[4]);
  });

  it('returns the smallest result it could make when the limit is out of reach', async () => {
    const pdf = await photoPdf();
    const harshest = await recompressImages(pdf, SIZE_STEPS[SIZE_STEPS.length - 1]);
    const result = await compressPdfToSize(pdf, 1000);
    expect(result).toMatchObject({ fits: false, usedOriginal: false, compressedSize: harshest.length });
  });

  it('keeps the original when nothing can shrink', async () => {
    const pdf = await makeTextPdf();
    const result = await compressPdfToSize(pdf, 100);
    expect(result).toMatchObject({ fits: false, usedOriginal: true });
    expect(result.bytes).toBe(pdf);
  });

  it('reports progress that only goes up and ends at 100%', async () => {
    const pdf = await photoPdf();
    const values: number[] = [];
    await compressPdfToSize(pdf, Math.round(pdf.length / 4), (v) => values.push(v));
    expect(values.at(-1)).toBe(1);
    for (let i = 1; i < values.length; i++) expect(values[i]).toBeGreaterThanOrEqual(values[i - 1]);
    expect(Math.max(...values)).toBeLessThanOrEqual(1);
  });
});

function softMasks(doc: PDFDocument): PDFRawStream[] {
  const { context } = doc;
  return context
    .enumerateIndirectObjects()
    .map(([, obj]) => obj)
    .filter((obj): obj is PDFRawStream => obj instanceof PDFRawStream)
    .flatMap((obj) => {
      const target = context.lookup(obj.dict.get(PDFName.of('SMask')));
      return target instanceof PDFRawStream ? [target] : [];
    });
}
