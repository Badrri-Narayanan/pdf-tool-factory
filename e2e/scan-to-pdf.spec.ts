import { test, expect } from './fixtures';
import { downloadPdf, type UploadFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/#/scan-to-pdf');
});

/** A photo of a tilted white sheet with some "text" on a dark table. */
async function makePagePhoto(page: import('@playwright/test').Page, name: string): Promise<UploadFile> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1200;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#3b2f28';
    ctx.fillRect(0, 0, 900, 1200);
    ctx.fillStyle = '#f2efe8';
    ctx.beginPath();
    ctx.moveTo(140, 110);
    ctx.lineTo(780, 170);
    ctx.lineTo(730, 1100);
    ctx.lineTo(100, 1040);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#222';
    for (let line = 0; line < 12; line++) ctx.fillRect(200, 260 + line * 60, 420, 14);
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
  });
  return { name, mimeType: 'image/jpeg', buffer: Buffer.from(base64, 'base64') };
}

test('turns photos into an A4 PDF, one page each', async ({ page }) => {
  await page.getByLabel('Add photos').setInputFiles([await makePagePhoto(page, 'IMG_1.jpg'), await makePagePhoto(page, 'IMG_2.jpg')]);
  await expect(page.getByRole('img', { name: 'Page 2 preview' })).toBeVisible();

  await page.getByRole('button', { name: 'Adjust the corners of page 1' }).click();
  const corner = page.getByRole('button', { name: /Move the top left corner/ });
  await corner.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.getByRole('button', { name: 'Done' }).click();

  await page.getByRole('button', { name: 'Remove page 2' }).click();
  await page.getByRole('button', { name: 'Create PDF (1 page)' }).click();
  const { filename, doc } = await downloadPdf(page);
  expect(filename).toMatch(/^scan-\d{4}-\d{2}-\d{2}\.pdf$/);
  expect(doc.getPageCount()).toBe(1);
  expect(doc.getPage(0).getSize()).toEqual({ width: 595.28, height: 841.89 });
});

test('fits a size limit and offers the next step', async ({ page }) => {
  await page.getByLabel('Add photos').setInputFiles(await makePagePhoto(page, 'IMG_1.jpg'));
  await expect(page.getByRole('img', { name: 'Page 1 preview' })).toBeVisible();
  await page.getByRole('radio', { name: /^Colour/ }).click();
  await page.getByRole('radio', { name: /^Custom/ }).click();
  await page.getByLabel(/Maximum size/).fill('0.05');
  await page.getByRole('button', { name: 'Create PDF (1 page)' }).click();

  await expect(page.getByText('Under 50 KB.')).toBeVisible();
  const { size } = await downloadPdf(page);
  expect(size).toBeLessThanOrEqual(50_000);
  await expect(page.getByRole('navigation', { name: 'Continue with another tool' }).getByRole('button', { name: 'Sign' })).toBeVisible();
});

test('marks a photo that cannot be read', async ({ page }) => {
  await page.getByLabel('Add photos').setInputFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a photo') });
  await expect(page.getByText("This file type isn't supported.")).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create PDF (1 page)' })).toBeDisabled();
});
