import { test, expect } from './fixtures';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { makePdfFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/#/protect-pdf');
});

const isEncrypted = async (bytes: Buffer) => (await PDFDocument.load(bytes, { ignoreEncryption: true })).isEncrypted;

test('locks a PDF with a password, then unlocks it', async ({ page }) => {
  await page.getByLabel('Choose a PDF').setInputFiles(await makePdfFile(2, 'tax.pdf'));
  await expect(page.getByText('· not password-protected')).toBeVisible();
  await page.getByLabel('New password').fill('test-pass-123');
  await page.getByLabel('Type it again').fill('test-pass-12');
  await expect(page.getByText("The passwords don't match.")).toBeVisible();
  await expect(page.getByRole('button', { name: 'Protect PDF' })).toBeDisabled();
  await page.getByLabel('Type it again').fill('test-pass-123');
  await page.getByRole('button', { name: 'Protect PDF' }).click();

  await expect(page.getByText('It is encrypted with AES-256.', { exact: false })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Continue with another tool' })).toHaveCount(0);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]);
  expect(download.suggestedFilename()).toBe('tax-protected.pdf');
  const locked = await readFile(await download.path());
  expect(await isEncrypted(locked)).toBe(true);

  await page.getByRole('button', { name: 'Start over' }).click();
  await page.getByLabel('Choose a PDF').setInputFiles({ name: 'tax-protected.pdf', mimeType: 'application/pdf', buffer: locked });
  await expect(page.getByText('· password-protected or restricted')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill('wrong');
  await page.getByRole('button', { name: 'Unlock PDF' }).click();
  await expect(page.getByRole('alert')).toContainText("That password didn't open the PDF.");

  await page.getByLabel('Password', { exact: true }).fill('test-pass-123');
  await page.getByRole('button', { name: 'Unlock PDF' }).click();
  const [unlockedDownload] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]);
  expect(unlockedDownload.suggestedFilename()).toBe('tax-protected-unlocked.pdf');
  const unlocked = await readFile(await unlockedDownload.path());
  expect(await isEncrypted(unlocked)).toBe(false);
  expect((await PDFDocument.load(unlocked)).getPageCount()).toBe(2);
});
