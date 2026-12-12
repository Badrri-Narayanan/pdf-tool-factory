import { describe, expect, it, vi } from 'vitest';
import { PDFDocument, degrees } from 'pdf-lib';
import { buildPdfs, chunk, type PageSpec } from './pagePdfs';
import { makeEncryptedPdf } from '../test/fixtures';

/** A PDF whose page i is (100 + i) points wide, so pages can be told apart after reordering. */
async function makeNumberedPdf(pageCount: number, rotations: number[] = []): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([100 + i, 400]);
    if (rotations[i]) page.setRotation(degrees(rotations[i]));
  }
  return doc.save();
}

const describePages = async (pdf: Uint8Array) =>
  (await PDFDocument.load(pdf)).getPages().map((p) => ({ page: p.getWidth() - 99, rotation: p.getRotation().angle }));

const pages = (...indices: number[]): PageSpec[] => indices.map((index) => ({ index, rotation: 0 }));

describe('buildPdfs', () => {
  it('reorders and drops pages', async () => {
    const [out] = await buildPdfs(await makeNumberedPdf(4), [pages(3, 0, 2)]);
    expect((await describePages(out)).map((p) => p.page)).toEqual([4, 1, 3]);
  });

  it('adds rotation on top of the page’s own rotation', async () => {
    const [out] = await buildPdfs(await makeNumberedPdf(3, [0, 90, 270]), [
      [
        { index: 0, rotation: 90 },
        { index: 1, rotation: 180 },
        { index: 2, rotation: 180 },
      ],
    ]);
    expect((await describePages(out)).map((p) => p.rotation)).toEqual([90, 270, 90]);
  });

  it('leaves pages without added rotation untouched', async () => {
    const [out] = await buildPdfs(await makeNumberedPdf(1, [90]), [pages(0)]);
    expect(await describePages(out)).toEqual([{ page: 1, rotation: 90 }]);
  });

  it('makes one PDF per output for splitting', async () => {
    const outs = await buildPdfs(await makeNumberedPdf(5), chunk(pages(0, 1, 2, 3, 4), 2));
    expect(await Promise.all(outs.map(async (o) => (await describePages(o)).map((p) => p.page)))).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('reports progress by pages copied', async () => {
    const onProgress = vi.fn();
    await buildPdfs(await makeNumberedPdf(4), [pages(0), pages(1, 2, 3)], onProgress);
    expect(onProgress.mock.calls.map(([v]) => v)).toEqual([0.25, 1]);
  });

  it('rejects a password-protected PDF as file 0', async () => {
    await expect(buildPdfs(await makeEncryptedPdf(), [pages(0)])).rejects.toMatchObject({ code: 'ENCRYPTED_PDF', fileIndex: 0 });
  });

  it('rejects empty outputs and out-of-range pages', async () => {
    const pdf = await makeNumberedPdf(2);
    await expect(buildPdfs(pdf, [])).rejects.toThrow();
    await expect(buildPdfs(pdf, [pages(0), []])).rejects.toThrow();
    await expect(buildPdfs(pdf, [pages(2)])).rejects.toThrow(/out of range/);
  });
});

describe('chunk', () => {
  it('cuts into consecutive groups with a shorter last group', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([1, 2], 5)).toEqual([[1, 2]]);
    expect(chunk([], 3)).toEqual([]);
  });

  it('rejects a size below 1', () => {
    expect(() => chunk([1], 0)).toThrow(RangeError);
  });
});
