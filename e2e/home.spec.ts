import { test, expect } from './fixtures';

test('home lists every tool and the privacy notice', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Your private PDF and image toolkit' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Images → PDF/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Merge PDFs/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Compress PDF/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Organize PDF/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /PDF → images/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Sign a PDF/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Scan to PDF/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Page numbers & watermark/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Fill in a PDF form/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Password-protect or unlock/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Resize & convert images/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Remove photo location/ })).toBeVisible();
  await expect(page.getByText('Files are processed on your device. Nothing is uploaded.')).toBeVisible();
});

test('the footer links to the licence and the source code', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'GNU AGPL-3.0' })).toHaveAttribute('href', 'https://github.com/Badrri-Narayanan/pdf-tool-factory/blob/main/LICENSE');
  await expect(page.getByRole('link', { name: 'Source code' })).toHaveAttribute('href', 'https://github.com/Badrri-Narayanan/pdf-tool-factory');
});

test('unknown routes show a not-found page with a way home', async ({ page }) => {
  await page.goto('/#/nope');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to all tools' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your private PDF and image toolkit' })).toBeVisible();
});
