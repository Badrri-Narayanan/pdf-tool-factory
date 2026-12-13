import { test, expect } from './fixtures';
import { PDFDocument } from 'pdf-lib';
import { downloadBytes, downloadPdf, makeNumberedPdfFile, pageNumbers, reorderBefore } from './helpers';
import { readZip } from '../src/test/zip';

test.beforeEach(async ({ page }) => {
  await page.goto('/#/organize-pdf');
});

async function openPdf(page: import('@playwright/test').Page, pageCount: number) {
  await page.getByLabel('Choose a PDF').setInputFiles(await makeNumberedPdfFile(pageCount, 'doc.pdf'));
  await expect(page.getByRole('list', { name: 'Pages' }).getByRole('listitem')).toHaveCount(pageCount);
}

test('reorders, rotates and deletes pages, then saves', async ({ page }) => {
  await openPdf(page, 4);
  await expect(page.getByRole('list', { name: 'Pages' }).locator('img')).toHaveCount(4);

  await reorderBefore(page, 'page 2');
  await page.getByRole('button', { name: 'Rotate page 1' }).click();
  await page.getByRole('button', { name: 'Delete page 4' }).click();
  await expect(page.getByText('3 of 4 pages kept')).toBeVisible();
  await page.getByRole('button', { name: 'Save PDF' }).click();

  const { filename, doc } = await downloadPdf(page);
  expect(filename).toBe('doc-edited.pdf');
  expect(pageNumbers(doc)).toEqual([2, 1, 3]);
  expect(doc.getPages().map((p) => p.getRotation().angle)).toEqual([0, 90, 0]);
});

test('extracts the selected pages', async ({ page }) => {
  await openPdf(page, 5);
  await page.getByLabel('Select page 2').check();
  await page.getByLabel('Select page 5').check();
  await page.getByRole('button', { name: 'Extract 2 pages' }).click();

  const { filename, doc } = await downloadPdf(page);
  expect(filename).toBe('doc-extracted.pdf');
  expect(pageNumbers(doc)).toEqual([2, 5]);
});

test('rotates and deletes selected pages in bulk', async ({ page }) => {
  await openPdf(page, 3);
  await page.getByRole('button', { name: 'Select all' }).click();
  await page.getByRole('button', { name: 'Rotate selected' }).click();
  await page.getByLabel('Select page 2').uncheck();
  await page.getByRole('button', { name: 'Delete selected' }).click();
  await page.getByRole('button', { name: 'Save PDF' }).click();

  const { doc } = await downloadPdf(page);
  expect(pageNumbers(doc)).toEqual([2]);
  expect(doc.getPage(0).getRotation().angle).toBe(90);
});

test('splits into files of a chosen size', async ({ page }) => {
  await openPdf(page, 5);
  await page.getByLabel('Pages per file when splitting').fill('2');
  await page.getByRole('button', { name: 'Split into 3 files' }).click();

  await expect(page.getByText('Your 3 files are ready')).toBeVisible();
  const parts = [];
  for (const n of [1, 2, 3]) {
    const name = `doc-part-${n}.pdf`;
    const { filename, doc } = await downloadPdf(page, `Download ${name}`);
    expect(filename).toBe(name);
    parts.push(pageNumbers(doc));
  }
  expect(parts).toEqual([[1, 2], [3, 4], [5]]);
});

test('deleting every page disables saving until reset', async ({ page }) => {
  await openPdf(page, 2);
  await page.getByRole('button', { name: 'Select all' }).click();
  await page.getByRole('button', { name: 'Delete selected' }).click();
  await expect(page.getByText('All pages are deleted.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save PDF' })).toBeDisabled();
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.getByRole('list', { name: 'Pages' }).getByRole('listitem')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Save PDF' })).toBeEnabled();
});

test('a file that is not a PDF is reported', async ({ page }) => {
  await page.getByLabel('Choose a PDF').setInputFiles({ name: 'fake.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') });
  await expect(page.getByRole('alert')).toHaveText("This file type isn't supported.");
  await expect(page.getByRole('button', { name: 'Save PDF' })).toHaveCount(0);
});

test('downloads all split parts as one ZIP', async ({ page }) => {
  await openPdf(page, 3);
  await page.getByLabel('Pages per file when splitting').fill('1');
  await page.getByRole('button', { name: 'Split into 3 files' }).click();

  const { filename, bytes } = await downloadBytes(page, 'Download all as ZIP');
  expect(filename).toBe('doc-parts.zip');
  const entries = readZip(bytes);
  expect(entries.map((e) => e.name)).toEqual(['doc-part-1.pdf', 'doc-part-2.pdf', 'doc-part-3.pdf']);
  const parts = await Promise.all(entries.map(async (e) => pageNumbers(await PDFDocument.load(e.bytes))));
  expect(parts).toEqual([[1], [2], [3]]);
});
