import { test, expect } from './fixtures';
import { downloadBytes, imageSize, makeImageFile } from './helpers';
import { sniffImageFormat } from '../src/core/image/sniff';
import { readZip } from '../src/test/zip';

test.beforeEach(async ({ page }) => {
  await page.goto('/#/convert-images');
});

test('converts a PNG to a smaller JPG', async ({ page }) => {
  await page.getByLabel('Choose images').setInputFiles(await makeImageFile(page, 'png', 3000, 1500, 'wide.png'));
  await page.getByRole('radio', { name: /^JPG/ }).click();
  await page.getByRole('radio', { name: /^Small/ }).click();
  await page.getByRole('button', { name: 'Convert image' }).click();

  await expect(page.getByText('Your file is ready')).toBeVisible();
  await expect(page.getByText('1280 × 640 px', { exact: false })).toBeVisible();
  const { filename, bytes } = await downloadBytes(page, 'Download wide.jpg');
  expect(filename).toBe('wide.jpg');
  expect(sniffImageFormat(bytes)).toBe('jpeg');
  expect(await imageSize(page, bytes)).toEqual([1280, 640]);
});

test('rotates an image and keeps two files with the same name apart', async ({ page }) => {
  await page.getByLabel('Choose images').setInputFiles([
    await makeImageFile(page, 'png', 40, 20, 'photo.png'),
    await makeImageFile(page, 'jpeg', 30, 30, 'photo.jpeg'),
  ]);
  await page.getByRole('button', { name: 'Rotate photo.png' }).click();
  await page.getByRole('radio', { name: /^PNG/ }).click();
  await page.getByRole('button', { name: 'Convert 2 images' }).click();

  await expect(page.getByText('Your 2 files are ready')).toBeVisible();
  const first = await downloadBytes(page, 'Download photo.png');
  expect(await imageSize(page, first.bytes)).toEqual([20, 40]);
  const second = await downloadBytes(page, 'Download photo (2).png');
  expect(sniffImageFormat(second.bytes)).toBe('png');
});

test('a file that is not an image is flagged', async ({ page }) => {
  await page.getByLabel('Choose images').setInputFiles({ name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('just some text') });
  await expect(page.getByText("This file type isn't supported.")).toBeVisible();
  await expect(page.getByRole('button', { name: 'Convert image' })).toBeDisabled();
});

test('keeps each image under a size limit', async ({ page }) => {
  const input = await makeImageFile(page, 'jpeg', 1600, 1200, 'holiday.jpg', true);
  expect(input.buffer.length).toBeGreaterThan(1_000_000);
  await page.getByLabel('Choose images').setInputFiles(input);
  await page.getByRole('radio', { name: /^1 MB/ }).click();
  await expect(page.getByRole('radiogroup', { name: 'Quality' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Convert image' }).click();

  await expect(page.getByText('Your file is ready')).toBeVisible();
  const { bytes } = await downloadBytes(page, 'Download holiday.jpg');
  expect(bytes.length).toBeLessThanOrEqual(1_000_000);
  expect(sniffImageFormat(bytes)).toBe('jpeg');
});

test('downloads every converted image in one ZIP', async ({ page }) => {
  await page.getByLabel('Choose images').setInputFiles([
    await makeImageFile(page, 'png', 40, 20, 'photo.png'),
    await makeImageFile(page, 'png', 30, 30, 'photo.png'),
  ]);
  await page.getByRole('button', { name: 'Convert 2 images' }).click();

  const { filename, bytes } = await downloadBytes(page, 'Download all as ZIP');
  expect(filename).toBe('converted-images.zip');
  const entries = readZip(bytes);
  expect(entries.map((e) => e.name)).toEqual(['photo.png', 'photo (2).png']);
  expect(await imageSize(page, entries[1].bytes)).toEqual([30, 30]);
});
