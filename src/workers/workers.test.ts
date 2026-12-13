import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import type { WorkerResponse } from './protocol';
import { makeEncryptedPdf, makeImage, makeNoiseImage, makePdf } from '../test/fixtures';
import { DEFAULT_IMAGES_TO_PDF_OPTIONS } from '../core/imagesToPdf';
import type { CompressResult } from '../core/compressPdf';
import { DEFAULT_CONVERT_OPTIONS, type ConvertedImage } from '../core/convertImage';
import type { CleanedImage } from '../core/removeLocation';
import { exifSegment, insertJpegSegments, makeTiff } from '../test/metadata';

function runWorker<Result>(worker: Worker, request: unknown): Promise<WorkerResponse<Result>[]> {
  return new Promise((resolve) => {
    const messages: WorkerResponse<Result>[] = [];
    worker.onmessage = (event: MessageEvent<WorkerResponse<Result>>) => {
      messages.push(event.data);
      if (event.data.type !== 'progress') {
        worker.terminate();
        resolve(messages);
      }
    };
    worker.postMessage(request);
  });
}

const pdfFile = (bytes: Uint8Array, name: string) => new File([bytes as Uint8Array<ArrayBuffer>], name, { type: 'application/pdf' });

describe('workers', () => {
  it('merge worker reports progress and returns the merged PDF', async () => {
    const worker = new Worker(new URL('./merge-pdf.worker.ts', import.meta.url), { type: 'module' });
    const messages = await runWorker<Uint8Array>(worker, { files: [pdfFile(await makePdf(1), 'a.pdf'), pdfFile(await makePdf(2), 'b.pdf')] });
    const last = messages.at(-1)!;
    expect(messages.filter((m) => m.type === 'progress').length).toBeGreaterThan(0);
    expect(last.type).toBe('done');
    if (last.type === 'done') expect((await PDFDocument.load(last.result)).getPageCount()).toBe(3);
  });

  it('merge worker reports a typed error with the failing file index', async () => {
    const worker = new Worker(new URL('./merge-pdf.worker.ts', import.meta.url), { type: 'module' });
    const messages = await runWorker(worker, { files: [pdfFile(await makePdf(1), 'a.pdf'), pdfFile(await makeEncryptedPdf(), 'locked.pdf')] });
    expect(messages.at(-1)).toMatchObject({ type: 'error', code: 'ENCRYPTED_PDF', fileIndex: 1 });
  });

  it('organize worker returns one PDF per output', async () => {
    const worker = new Worker(new URL('./organize-pdf.worker.ts', import.meta.url), { type: 'module' });
    const outputs = [[{ index: 2, rotation: 90 }], [{ index: 0, rotation: 0 }, { index: 1, rotation: 0 }]];
    const messages = await runWorker<Uint8Array[]>(worker, { file: pdfFile(await makePdf(3), 'a.pdf'), outputs });
    const last = messages.at(-1)!;
    expect(last.type).toBe('done');
    if (last.type === 'done') {
      const docs = await Promise.all(last.result.map((bytes) => PDFDocument.load(bytes)));
      expect(docs.map((d) => d.getPageCount())).toEqual([1, 2]);
      expect(docs[0].getPage(0).getRotation().angle).toBe(90);
    }
  });

  it('organize worker reports an encrypted PDF as file 0', async () => {
    const worker = new Worker(new URL('./organize-pdf.worker.ts', import.meta.url), { type: 'module' });
    const messages = await runWorker(worker, { file: pdfFile(await makeEncryptedPdf(), 'locked.pdf'), outputs: [[{ index: 0, rotation: 0 }]] });
    expect(messages.at(-1)).toMatchObject({ type: 'error', code: 'ENCRYPTED_PDF', fileIndex: 0 });
  });

  it('convert worker returns one image per input', async () => {
    const worker = new Worker(new URL('./convert-images.worker.ts', import.meta.url), { type: 'module' });
    const images = [new File([(await makeImage('png', 40, 20)) as Uint8Array<ArrayBuffer>], 'a.png')].map((file) => ({ file, rotation: 90 }));
    const messages = await runWorker<ConvertedImage[]>(worker, { images, options: { ...DEFAULT_CONVERT_OPTIONS, format: 'jpeg' } });
    expect(messages.at(-1)).toMatchObject({ type: 'done', result: [{ format: 'jpeg', width: 20, height: 40 }] });
  });

  it('convert worker marks the file it could not read', async () => {
    const worker = new Worker(new URL('./convert-images.worker.ts', import.meta.url), { type: 'module' });
    const good = new File([(await makeImage('png', 4, 4)) as Uint8Array<ArrayBuffer>], 'a.png');
    const bad = new File(['this is not an image file'], 'b.png');
    const messages = await runWorker(worker, { images: [good, bad].map((file) => ({ file, rotation: 0 })), options: DEFAULT_CONVERT_OPTIONS });
    expect(messages.at(-1)).toMatchObject({ type: 'error', code: 'UNSUPPORTED_FORMAT', fileIndex: 1 });
  });

  it('remove-location worker strips GPS', async () => {
    const worker = new Worker(new URL('./remove-location.worker.ts', import.meta.url), { type: 'module' });
    const tagged = insertJpegSegments(await makeImage('jpeg', 8, 8), exifSegment(makeTiff({ gps: true })));
    const files = [new File([tagged as Uint8Array<ArrayBuffer>], 'a.jpg'), new File([(await makeImage('png', 4, 4)) as Uint8Array<ArrayBuffer>], 'b.png')];
    const messages = await runWorker<CleanedImage[]>(worker, { files });
    expect(messages.at(-1)).toMatchObject({ type: 'done', result: [{ hadLocation: true }, { hadLocation: false }] });
  });

  it('images worker returns a PDF', async () => {
    const worker = new Worker(new URL('./images-to-pdf.worker.ts', import.meta.url), { type: 'module' });
    const image = new File([(await makeImage('png', 20, 10)) as Uint8Array<ArrayBuffer>], 'a.png');
    const messages = await runWorker<{ bytes: Uint8Array }>(worker, { images: [{ file: image, rotation: 0 }], options: DEFAULT_IMAGES_TO_PDF_OPTIONS });
    const last = messages.at(-1)!;
    expect(last.type).toBe('done');
    if (last.type === 'done') expect((await PDFDocument.load(last.result.bytes)).getPageCount()).toBe(1);
  });

  it('images-to-pdf worker can fit a size limit', async () => {
    const worker = new Worker(new URL('./images-to-pdf.worker.ts', import.meta.url), { type: 'module' });
    const image = new File([(await makeNoiseImage('jpeg', 900, 700)) as Uint8Array<ArrayBuffer>], 'noise.jpg');
    const messages = await runWorker<{ bytes: Uint8Array; fits?: boolean }>(worker, {
      images: [{ file: image, rotation: 0 }],
      options: DEFAULT_IMAGES_TO_PDF_OPTIONS,
      maxBytes: 150_000,
    });
    expect(messages.at(-1)).toMatchObject({ type: 'done', result: { fits: true } });
    const last = messages.at(-1)!;
    if (last.type === 'done') expect(last.result.bytes.length).toBeLessThanOrEqual(150_000);
  });

  it('scan worker flattens photos into a PDF', async () => {
    const worker = new Worker(new URL('./scan-to-pdf.worker.ts', import.meta.url), { type: 'module' });
    const photo = new File([(await makeImage('jpeg', 300, 400, '#eeeeee')) as Uint8Array<ArrayBuffer>], 'page.jpg');
    const corners = [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }];
    const messages = await runWorker<{ bytes: Uint8Array }>(worker, { pages: [{ file: photo, corners }], options: { filter: 'document', pageSize: 'a4', maxBytes: null } });
    const last = messages.at(-1)!;
    expect(last.type).toBe('done');
    if (last.type === 'done') expect((await PDFDocument.load(last.result.bytes)).getPageCount()).toBe(1);
  });

  it('stamp worker returns the stamped PDF', async () => {
    const stamp = new Worker(new URL('./stamp-pdf.worker.ts', import.meta.url), { type: 'module' });
    const stamped = await runWorker<Uint8Array>(stamp, { file: pdfFile(await makePdf(2), 'a.pdf'), options: { watermark: null, pageNumbers: null, header: 'Hi', footer: '' } });
    expect(stamped.at(-1)?.type).toBe('done');
  });

  it('form worker lists the fields', async () => {
    const form = new Worker(new URL('./pdf-form.worker.ts', import.meta.url), { type: 'module' });
    const read = await runWorker(form, { action: 'read', file: pdfFile(await makePdf(1), 'a.pdf') });
    expect(read.at(-1)).toMatchObject({ type: 'done', result: { action: 'read', fields: [] } });
  });

  it('protect worker says whether a PDF is encrypted', async () => {
    const protect = new Worker(new URL('./protect-pdf.worker.ts', import.meta.url), { type: 'module' });
    const inspected = await runWorker(protect, { action: 'inspect', file: pdfFile(await makePdf(1), 'a.pdf') });
    expect(inspected.at(-1)).toMatchObject({ type: 'done', result: { action: 'inspect', encrypted: false } });
  });

  it('compress worker returns a CompressResult', async () => {
    const worker = new Worker(new URL('./compress-pdf.worker.ts', import.meta.url), { type: 'module' });
    const messages = await runWorker<CompressResult>(worker, { file: pdfFile(await makePdf(1), 'a.pdf'), level: 'light', baseUrl: `${location.origin}/` });
    expect(messages.at(-1)).toMatchObject({ type: 'done', result: { usedOriginal: true } });
  });

  it('compress worker can aim for a size limit', async () => {
    const worker = new Worker(new URL('./compress-pdf.worker.ts', import.meta.url), { type: 'module' });
    const pdf = await makePdf(1);
    const messages = await runWorker<CompressResult>(worker, { file: pdfFile(pdf, 'a.pdf'), level: 'target', targetBytes: pdf.length, baseUrl: `${location.origin}/` });
    expect(messages.at(-1)).toMatchObject({ type: 'done', result: { usedOriginal: true, fits: true } });
  });

  it('compress worker attaches file index 0 to an encrypted PDF error', async () => {
    const worker = new Worker(new URL('./compress-pdf.worker.ts', import.meta.url), { type: 'module' });
    const messages = await runWorker(worker, { file: pdfFile(await makeEncryptedPdf(), 'locked.pdf'), level: 'light', baseUrl: `${location.origin}/` });
    expect(messages.at(-1)).toMatchObject({ type: 'error', code: 'ENCRYPTED_PDF', fileIndex: 0 });
  });

  it('sign worker returns the signed PDF', async () => {
    const worker = new Worker(new URL('./sign-pdf.worker.ts', import.meta.url), { type: 'module' });
    const placements = [{ page: 1, x: 0.1, y: 0.1, width: 0.3 }];
    const signaturePng = await makeImage('png', 40, 20, '#000000');
    const messages = await runWorker<Uint8Array>(worker, { file: pdfFile(await makePdf(2), 'a.pdf'), signaturePng, placements });
    const last = messages.at(-1)!;
    expect(last.type).toBe('done');
    if (last.type === 'done') expect((await PDFDocument.load(last.result)).getPageCount()).toBe(2);
  });

  it('sign worker reports a password-protected PDF', async () => {
    const worker = new Worker(new URL('./sign-pdf.worker.ts', import.meta.url), { type: 'module' });
    const signaturePng = await makeImage('png', 40, 20, '#000000');
    const messages = await runWorker(worker, { file: pdfFile(await makeEncryptedPdf(), 'a.pdf'), signaturePng, placements: [{ page: 0, x: 0, y: 0, width: 0.2 }] });
    expect(messages.at(-1)).toMatchObject({ type: 'error', code: 'ENCRYPTED_PDF' });
  });
});
