import { test, expect } from './fixtures';
import { downloadBytes, imageSize, makePdfFile } from './helpers';
import { readZip } from '../src/test/zip';

test.beforeEach(async ({ page }) => {
  await page.goto('/#/pdf-to-images');
});

async function openPdf(page: import('@playwright/test').Page, pageCount: number) {
  await page.getByLabel('Choose a PDF').setInputFiles(await makePdfFile(pageCount, 'doc.pdf'));
  await expect(page.getByRole('list', { name: 'Pages' }).getByRole('listitem')).toHaveCount(pageCount);
}

test('saves the chosen pages as JPG and downloads them as one ZIP', async ({ page }) => {
  await openPdf(page, 3);
  await page.getByLabel('Save page 2').uncheck();
  await page.getByRole('radio', { name: /^JPG/ }).click();
  await page.getByRole('button', { name: 'Save 2 pages as JPG' }).click();

  await expect(page.getByText('Your 2 files are ready')).toBeVisible();
  const { filename, bytes } = await downloadBytes(page, 'Download all as ZIP');
  expect(filename).toBe('doc-images.zip');
  const entries = readZip(bytes);
  expect(entries.map((e) => e.name)).toEqual(['doc-page-1.jpg', 'doc-page-3.jpg']);
  // 300 × 400 points at 150 DPI
  expect(await imageSize(page, entries[0].bytes)).toEqual([625, 833]);
});

test('saves a single page as a print-quality PNG', async ({ page }) => {
  await openPdf(page, 1);
  await page.getByRole('radio', { name: /^Print/ }).click();
  await page.getByRole('button', { name: 'Save 1 page as PNG' }).click();

  const { filename, bytes } = await downloadBytes(page, 'Download');
  expect(filename).toBe('doc-page-1.png');
  expect(await imageSize(page, bytes)).toEqual([1250, 1666]);
});

test('needs at least one page', async ({ page }) => {
  await openPdf(page, 2);
  await page.getByRole('button', { name: 'Select none' }).click();
  await expect(page.getByRole('button', { name: 'Choose pages to save' })).toBeDisabled();
  await page.getByRole('button', { name: 'Select all' }).click();
  await expect(page.getByRole('button', { name: 'Save 2 pages as PNG' })).toBeEnabled();
});

test('a file that is not a PDF is reported', async ({ page }) => {
  await page.getByLabel('Choose a PDF').setInputFiles({ name: 'fake.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') });
  await expect(page.getByRole('alert')).toHaveText("This file type isn't supported.");
});
