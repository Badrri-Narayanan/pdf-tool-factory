import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';
import { PDFDict, PDFName, PDFRef, type PDFDocument } from 'pdf-lib';
import { downloadPdf, makePdfFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/#/sign-pdf');
});

/** Number of different images drawn on each page. */
function imagesPerPage(doc: PDFDocument): number[] {
  return doc.getPages().map((p) => {
    const xObjects = p.node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict);
    const refs = xObjects?.values().filter((v): v is PDFRef => v instanceof PDFRef) ?? [];
    return new Set(refs.map(String)).size;
  });
}

/**
 * Draws one stroke through the points (relative to the pad's top-left corner).
 * Chromium's phone emulation doesn't turn mouse presses into pointerdown, so phones get real touch events.
 */
async function drawStroke(page: Page, isMobile: boolean, points: [number, number][]) {
  const pad = page.getByLabel('Signature drawing area');
  // Centre it, so the fixed action bar at the bottom of a phone screen doesn't cover it.
  await pad.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const rect = (await pad.boundingBox())!;
  const at = ([x, y]: [number, number]) => ({ x: rect.x + x, y: rect.y + y });
  if (isMobile) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at(points[0])] });
    for (const point of points.slice(1)) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at(point)] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    return;
  }
  await page.mouse.move(at(points[0]).x, at(points[0]).y);
  await page.mouse.down();
  for (const point of points.slice(1)) await page.mouse.move(at(point).x, at(point).y);
  await page.mouse.up();
}

async function openPdf(page: import('@playwright/test').Page, pageCount: number) {
  await page.getByLabel('Choose a PDF').setInputFiles(await makePdfFile(pageCount, 'contract.pdf'));
  await expect(page.getByRole('img', { name: 'Page 1' })).toBeVisible();
}

test('types a signature, places it on page 2 and signs', async ({ page }) => {
  await openPdf(page, 2);
  await expect(page.getByRole('button', { name: 'Create your signature first' })).toBeDisabled();

  await page.getByRole('radio', { name: /^Type/ }).click();
  await page.getByLabel('Your name').fill('Ada Lovelace');
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByRole('img', { name: 'Page 2' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Place your signature first' })).toBeDisabled();
  await page.getByRole('button', { name: 'Add signature to this page' }).click();

  const box = page.getByRole('button', { name: /^Signature 1\./ });
  await box.focus(); // focusing can scroll, so measure afterwards
  const before = await box.boundingBox();
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('+');
  const after = await box.boundingBox();
  expect(after!.y).toBeGreaterThan(before!.y);
  expect(after!.width).toBeGreaterThan(before!.width);
  await expect(page.getByText('1 signature on 1 page.')).toBeVisible();

  await page.getByRole('button', { name: 'Sign PDF' }).click();
  const { filename, doc } = await downloadPdf(page);
  expect(filename).toBe('contract-signed.pdf');
  expect(imagesPerPage(doc)).toEqual([0, 1]);
});

test('draws a signature and places it twice', async ({ page, isMobile }) => {
  await openPdf(page, 1);
  await drawStroke(page, isMobile, Array.from({ length: 11 }, (_, i) => [40 + i * 20, 120 - (i % 2) * 50] as [number, number]));

  await page.getByRole('button', { name: 'Add signature to this page' }).click();
  await page.getByRole('button', { name: 'Add signature to this page' }).click();
  await expect(page.getByText('2 signatures on 1 page.')).toBeVisible();
  await page.getByRole('button', { name: 'Sign PDF' }).click();

  const { doc } = await downloadPdf(page);
  expect(imagesPerPage(doc)).toEqual([1]); // one embedded image, drawn twice
  await expect(page.getByText('Signed in 2 places.')).toBeVisible();
});

test('removing the last signature disables signing', async ({ page }) => {
  await openPdf(page, 1);
  await page.getByRole('radio', { name: /^Type/ }).click();
  await page.getByLabel('Your name').fill('A. Person');
  await page.getByRole('button', { name: 'Add signature to this page' }).click();
  await expect(page.getByRole('button', { name: 'Sign PDF' })).toBeEnabled();
  await page.getByRole('button', { name: 'Remove signature 1' }).click();
  await expect(page.getByRole('button', { name: 'Place your signature first' })).toBeDisabled();
});
