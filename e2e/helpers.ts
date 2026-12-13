import { readFile } from 'node:fs/promises';
import { expect, type Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

export interface UploadFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/** A flat blue image, or random pixels with `noisy` (which compress badly, so the file is large). */
export async function makeImageFile(
  page: Page,
  type: 'png' | 'jpeg',
  width: number,
  height: number,
  name: string,
  noisy = false,
): Promise<UploadFile> {
  const base64 = await page.evaluate(
    ({ type, width, height, noisy }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#3366cc';
      ctx.fillRect(0, 0, width, height);
      if (noisy) {
        const image = ctx.createImageData(width, height);
        for (let i = 0; i < image.data.length; i++) image.data[i] = i % 4 === 3 ? 255 : Math.random() * 255;
        ctx.putImageData(image, 0, 0);
      }
      return canvas.toDataURL(`image/${type}`, 1).split(',')[1];
    },
    { type, width, height, noisy },
  );
  return { name, mimeType: `image/${type}`, buffer: Buffer.from(base64, 'base64') };
}

export async function makePdfFile(pageCount: number, name: string, size: [number, number] = [300, 400]): Promise<UploadFile> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) doc.addPage(size);
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

/** Page i is (100 + i) points wide, so pages can be told apart after reordering: see pageNumbers(). */
export async function makeNumberedPdfFile(pageCount: number, name: string): Promise<UploadFile> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) doc.addPage([100 + i, 400]);
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

/** Original 1-based page numbers of a PDF built from makeNumberedPdfFile(). */
export function pageNumbers(doc: PDFDocument): number[] {
  return doc.getPages().map((p) => p.getWidth() - 99);
}

export async function makeTextPdfFile(name: string): Promise<UploadFile> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([300, 400]).drawText('Plain text only.', { x: 20, y: 360, size: 14, font });
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

/** A PDF holding one large noisy JPEG, so compression has something to shrink. */
export async function makeNoisyPdfFile(page: Page, name: string): Promise<UploadFile> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 900;
    const ctx = canvas.getContext('2d')!;
    const image = ctx.createImageData(1200, 900);
    for (let i = 0; i < image.data.length; i += 4) {
      image.data[i] = Math.random() * 255;
      image.data[i + 1] = Math.random() * 255;
      image.data[i + 2] = Math.random() * 255;
      image.data[i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL('image/jpeg', 1).split(',')[1];
  });
  const doc = await PDFDocument.create();
  const jpg = await doc.embedJpg(Buffer.from(base64, 'base64'));
  doc.addPage([612, 792]).drawImage(jpg, { x: 0, y: 0, width: 612, height: 792 });
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

export async function downloadBytes(page: Page, buttonName: string) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: buttonName, exact: true }).click()]);
  return { filename: download.suggestedFilename(), bytes: new Uint8Array(await readFile(await download.path())) };
}

/** Decoded width and height of image bytes, measured by the browser (so EXIF orientation is applied). */
export async function imageSize(page: Page, bytes: Uint8Array): Promise<[number, number]> {
  return page.evaluate(async (base64) => {
    const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([data]));
    return [bitmap.width, bitmap.height] as [number, number];
  }, Buffer.from(bytes).toString('base64'));
}

export async function downloadPdf(page: Page, buttonName = 'Download') {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: buttonName }).click()]);
  const bytes = await readFile(await download.path());
  return { filename: download.suggestedFilename(), size: bytes.length, doc: await PDFDocument.load(bytes) };
}

/**
 * Moves a file card one position earlier using the keyboard on its drag handle.
 * dnd-kit attaches its key listeners and measures droppables asynchronously after
 * pick-up, so each key press waits for the previous step's screen-reader
 * announcement instead of firing blind (including the initial over-self one and the final drop).
 */
export async function reorderBefore(page: Page, movingName: string) {
  const announcement = page.locator('[aria-live]').filter({ hasText: /\S/ });
  const handle = page.getByRole('button', { name: `Reorder ${movingName}` });
  await handle.focus();
  await page.keyboard.press('Space');
  await expect(announcement).toHaveText(/was moved over/);
  const settled = await announcement.textContent();
  // Droppable rects are measured asynchronously too, so an early arrow key can be a no-op; retry until the announcement changes.
  await expect(async () => {
    await page.keyboard.press('ArrowLeft');
    await expect(announcement).not.toHaveText(settled ?? '', { timeout: 500 });
  }).toPass({ timeout: 10_000 });
  await page.keyboard.press('Space');
  await expect(announcement).toHaveText(/was dropped/);
}
