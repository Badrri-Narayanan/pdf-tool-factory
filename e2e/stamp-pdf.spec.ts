import { test, expect } from './fixtures';
import { PDFDict, PDFName } from 'pdf-lib';
import { downloadPdf, makePdfFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/#/stamp-pdf');
});

test('adds page numbers, a footer and a watermark', async ({ page }) => {
  await page.getByLabel('Choose a PDF').setInputFiles(await makePdfFile(3, 'report.pdf'));
  await expect(page.getByText('· 3 pages')).toBeVisible();
  await expect(page.getByLabel('Page numbers')).toBeChecked();
  await page.getByLabel('Footer (bottom left)').fill('Confidential · {page}/{total}');
  await page.getByLabel('Watermark').check();
  await page.getByRole('radio', { name: /^Strong/ }).click();
  await page.getByRole('button', { name: 'Add to 3 pages' }).click();

  const { filename, doc } = await downloadPdf(page);
  expect(filename).toBe('report-stamped.pdf');
  expect(doc.getPageCount()).toBe(3);
  // Every page now draws with the regular and bold standard fonts.
  for (const p of doc.getPages()) {
    const fonts = p.node.Resources()!.lookup(PDFName.of('Font'), PDFDict);
    expect(new Set(fonts.values().map(String)).size).toBe(2);
  }
});

test('needs something to add, and a valid first number', async ({ page }) => {
  await page.getByLabel('Choose a PDF').setInputFiles(await makePdfFile(1, 'a.pdf'));
  await page.getByLabel('Page numbers').uncheck();
  await expect(page.getByRole('button', { name: 'Choose something to add' })).toBeDisabled();
  await page.getByLabel('Page numbers').check();
  await page.getByLabel('First number').fill('x');
  await expect(page.getByText('Enter a whole number, for example 1.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add to 1 page' })).toBeDisabled();
});

test('explains text the built-in font cannot write', async ({ page }) => {
  await page.getByLabel('Choose a PDF').setInputFiles(await makePdfFile(1, 'a.pdf'));
  await page.getByLabel('Header (top centre)').fill('報告書');
  await expect(page.getByText("Some characters can't be written with the built-in font.", { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add to 1 page' })).toBeDisabled();
});

test('hands the result to another tool without downloading it', async ({ page }) => {
  await page.getByLabel('Choose a PDF').setInputFiles(await makePdfFile(2, 'report.pdf'));
  await page.getByRole('button', { name: 'Add to 2 pages' }).click();
  const next = page.getByRole('navigation', { name: 'Continue with another tool' });
  await expect(next.getByRole('button', { name: 'Add page numbers' })).toHaveCount(0); // not the current tool
  await next.getByRole('button', { name: 'Compress' }).click();

  await expect(page).toHaveURL(/#\/compress-pdf$/);
  await expect(page.getByText('report-stamped.pdf')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Compress PDF' })).toBeEnabled();
});
