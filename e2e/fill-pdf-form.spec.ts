import { test, expect } from './fixtures';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { readForm } from '../src/core/pdfForm';
import { makeFormPdf } from '../src/test/forms';
import { makePdfFile } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/#/fill-pdf-form');
});

async function openForm(page: import('@playwright/test').Page) {
  await page.getByLabel('Choose a PDF').setInputFiles({ name: 'application.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await makeFormPdf()) });
  await expect(page.getByText('7 fields in')).toBeVisible();
}

test('fills in every kind of field and saves', async ({ page }) => {
  await openForm(page);
  await expect(page.getByRole('button', { name: 'Fill in a field first' })).toBeDisabled();
  await page.getByLabel('Full name').fill('Zoë Martín');
  await page.getByLabel('notes').fill('First line\nSecond line');
  await page.getByLabel('agree terms').check();
  await page.getByRole('radio', { name: 'Pro' }).check();
  await page.getByLabel('country').selectOption('Kenya');
  await page.getByRole('checkbox', { name: 'Art', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Music', exact: true }).check();
  await expect(page.getByLabel('reference')).toBeDisabled();

  await page.getByRole('button', { name: 'Save filled PDF' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]);
  expect(download.suggestedFilename()).toBe('application-filled.pdf');
  const fields = await readForm(new Uint8Array(await readFile(await download.path())));
  const values = Object.fromEntries(fields.map((f) => [f.label, 'value' in f ? f.value : 'checked' in f ? f.checked : f.values]));
  expect(values).toEqual({
    'Full name': 'Zoë Martín',
    notes: 'First line\nSecond line',
    'agree terms': true,
    plan: 'Pro',
    country: 'Kenya',
    topics: ['Art', 'Music'],
    reference: 'REF-42',
  });
});

test('can lock the answers into the page', async ({ page }) => {
  await openForm(page);
  await page.getByLabel('Full name').fill('Sam');
  await page.getByLabel('Lock the answers').check();
  await page.getByRole('button', { name: 'Save filled PDF' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]);
  const doc = await PDFDocument.load(await readFile(await download.path()));
  expect(doc.getForm().getFields()).toHaveLength(0);
});

test('says when a PDF has no form fields', async ({ page }) => {
  await page.getByLabel('Choose a PDF').setInputFiles(await makePdfFile(1, 'plain.pdf'));
  await expect(page.getByText('This PDF has no form fields to fill in.', { exact: false })).toBeVisible();
});
