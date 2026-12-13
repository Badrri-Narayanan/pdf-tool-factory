import { test, expect } from './fixtures';
import { downloadPdf, makeNoisyPdfFile, makeTextPdfFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/#/compress-pdf');
});

test('light compression shrinks a photo PDF and shows the savings', async ({ page }) => {
  const input = await makeNoisyPdfFile(page, 'Scan 2026.pdf');
  await page.getByLabel('Choose a PDF').setInputFiles([input]);
  await expect(page.getByRole('radio', { name: /Light/ })).toBeChecked();
  await page.getByRole('button', { name: 'Compress PDF' }).click();

  await expect(page.getByText(/% smaller/)).toBeVisible();
  const { filename, size, doc } = await downloadPdf(page);
  expect(filename).toBe('Scan 2026-compressed.pdf');
  expect(size).toBeLessThan(input.buffer.length);
  expect(doc.getPageCount()).toBe(1);
});

test('an already optimized PDF comes back unchanged', async ({ page }) => {
  const input = await makeTextPdfFile('notes.pdf');
  await page.getByLabel('Choose a PDF').setInputFiles([input]);
  await page.getByRole('radio', { name: /Medium/ }).click();
  await page.getByRole('button', { name: 'Compress PDF' }).click();

  await expect(page.getByText('This PDF is already well optimized.')).toBeVisible();
  const { size } = await downloadPdf(page);
  expect(size).toBe(input.buffer.length);
});

test('maximum compression loads the engine and finishes', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', 'one run of the 16 MB engine is enough');
  test.slow();
  await page.getByLabel('Choose a PDF').setInputFiles([await makeNoisyPdfFile(page, 'big.pdf')]);
  await page.getByRole('radio', { name: /Maximum/ }).click();
  await expect(page.getByText(/16 MB download/)).toBeVisible();
  await page.getByRole('button', { name: 'Compress PDF' }).click();
  await expect(page.getByText(/% smaller/)).toBeVisible({ timeout: 90_000 });
});

test('adding a second file replaces the first', async ({ page }) => {
  await page.getByLabel('Choose a PDF').setInputFiles([await makeTextPdfFile('one.pdf')]);
  await page.getByLabel('Choose a PDF').setInputFiles([await makeTextPdfFile('two.pdf')]);
  await expect(page.getByText('two.pdf')).toBeVisible();
  await expect(page.getByText('one.pdf')).toHaveCount(0);
});

test('a non-PDF file is rejected as unsupported', async ({ page }) => {
  await page.getByLabel('Choose a PDF').setInputFiles([
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('shopping list') },
  ]);
  await expect(page.getByText("This file type isn't supported.")).toBeVisible();
  await expect(page.getByRole('button', { name: 'Compress PDF' })).toBeDisabled();
});

test('fits a PDF under a typed size limit', async ({ page }) => {
  const input = await makeNoisyPdfFile(page, 'form.pdf');
  expect(input.buffer.length).toBeGreaterThan(300_000);
  await page.getByLabel('Choose a PDF').setInputFiles([input]);
  await page.getByRole('radio', { name: /Fit a size limit/ }).click();
  await page.getByRole('radio', { name: /^Custom/ }).click();

  const field = page.getByLabel('Maximum size');
  await field.fill('abc');
  await expect(page.getByText('Enter a size of at least 0.01 MB')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Compress PDF' })).toBeDisabled();
  await field.fill('0.3');
  await page.getByRole('button', { name: 'Compress PDF' }).click();

  await expect(page.getByText('Now under 300 KB.')).toBeVisible();
  const { size, doc } = await downloadPdf(page);
  expect(size).toBeLessThanOrEqual(300_000);
  expect(doc.getPageCount()).toBe(1);
});

test('a PDF already under the limit is left as it is', async ({ page }) => {
  const input = await makeTextPdfFile('small.pdf');
  await page.getByLabel('Choose a PDF').setInputFiles([input]);
  await page.getByRole('radio', { name: /Fit a size limit/ }).click();
  await expect(page.getByRole('radio', { name: /^2 MB/ })).toBeChecked();
  await page.getByRole('button', { name: 'Compress PDF' }).click();

  await expect(page.getByText('This PDF is already under 2 MB, so it was left as it is.')).toBeVisible();
  expect((await downloadPdf(page)).size).toBe(input.buffer.length);
});
