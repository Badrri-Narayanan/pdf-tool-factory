import { test, expect } from './fixtures';
import { downloadBytes, imageSize, makeImageFile } from './helpers';
import { stripMetadata } from '../src/core/image/metadata';
import { readJpegOrientation } from '../src/core/image/exif';
import { exifSegment, insertJpegSegments, makeTiff } from '../src/test/metadata';

test.beforeEach(async ({ page }) => {
  await page.goto('/#/remove-location');
});

test('removes GPS from a photo and keeps it upright', async ({ page }) => {
  const plain = await makeImageFile(page, 'jpeg', 40, 20, 'beach.jpg');
  const tagged = insertJpegSegments(new Uint8Array(plain.buffer), exifSegment(makeTiff({ orientation: 6, gps: true })));
  expect(stripMetadata(tagged, 'jpeg').hadLocation).toBe(true);

  await page.getByLabel('Choose photos').setInputFiles([
    { ...plain, buffer: Buffer.from(tagged) },
    await makeImageFile(page, 'png', 10, 10, 'chart.png'),
  ]);
  await page.getByRole('button', { name: 'Remove location' }).click();

  await expect(page.getByText('Removed the location from 1 of 2 photos.')).toBeVisible();
  await expect(page.getByText('Location removed')).toBeVisible();
  await expect(page.getByText('Nothing to remove')).toBeVisible();

  const { filename, bytes } = await downloadBytes(page, 'Download beach.jpg');
  expect(filename).toBe('beach.jpg');
  expect(stripMetadata(bytes, 'jpeg')).toMatchObject({ hadLocation: false });
  expect(readJpegOrientation(bytes)).toBe(6);
  expect(await imageSize(page, bytes)).toEqual([20, 40]);
});

test('says so when no photo had a location', async ({ page }) => {
  await page.getByLabel('Choose photos').setInputFiles(await makeImageFile(page, 'jpeg', 10, 10, 'plain.jpg'));
  await page.getByRole('button', { name: 'Remove location' }).click();
  await expect(page.getByText('None of these photos had a location saved in them.')).toBeVisible();
});
