import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { fillForm, readForm, tidyName } from './pdfForm';
import { openPdf } from '../lib/inspect';
import { makeEncryptedPdf, makePdf } from '../test/fixtures';
import { makeFormPdf } from '../test/forms';

const pdfFile = (bytes: Uint8Array) => new File([bytes as Uint8Array<ArrayBuffer>], 'a.pdf', { type: 'application/pdf' });

async function pageText(pdf: Uint8Array, pageNumber: number) {
  const { doc, close } = await openPdf(pdfFile(pdf));
  try {
    const content = await (await doc.getPage(pageNumber)).getTextContent();
    return content.items.map((item) => ('str' in item ? item.str : '')).join(' ');
  } finally {
    await close();
  }
}

describe('tidyName', () => {
  it('turns generated names into readable labels', () => {
    expect(tidyName('topmostSubform[0].Page1[0].first_name[0]')).toBe('first name');
    expect(tidyName('Email-Address')).toBe('Email Address');
  });
});

describe('readForm', () => {
  it('lists each fillable field with its kind, label, page and current value', async () => {
    const fields = await readForm(await makeFormPdf());
    expect(fields.map((f) => [f.kind, f.label, f.page])).toEqual([
      ['text', 'Full name', 1],
      ['text', 'notes', 1],
      ['checkbox', 'agree terms', 1],
      ['radio', 'plan', 1],
      ['dropdown', 'country', 2],
      ['list', 'topics', 2],
      ['text', 'reference', 2],
    ]);
    expect(fields[1]).toMatchObject({ multiline: true, maxLength: 200 });
    expect(fields[3]).toMatchObject({ options: ['Basic', 'Pro'], value: null });
    expect(fields[5]).toMatchObject({ options: ['Art', 'Maths', 'Music'], multiple: true });
    expect(fields[6]).toMatchObject({ readOnly: true, value: 'REF-42' });
  });

  it('returns no fields for a plain PDF', async () => {
    expect(await readForm(await makePdf(1))).toEqual([]);
  });

  it('reports a password-protected PDF', async () => {
    await expect(readForm(await makeEncryptedPdf())).rejects.toMatchObject({ code: 'ENCRYPTED_PDF' });
  });
});

describe('fillForm', () => {
  const answers = {
    'applicant.full_name[0]': 'Zoë Martín',
    notes: 'Line one\nLine two',
    agree_terms: true,
    plan: 'Pro',
    country: 'Kenya',
    topics: ['Art', 'Music'],
  };

  it('fills every kind of field and keeps the rest', async () => {
    const filled = await fillForm(await makeFormPdf(), answers, { flatten: false });
    const fields = await readForm(filled);
    expect(fields.map((f) => ('value' in f ? f.value : 'checked' in f ? f.checked : f.values))).toEqual([
      'Zoë Martín',
      'Line one\nLine two',
      true,
      'Pro',
      'Kenya',
      ['Art', 'Music'],
      'REF-42',
    ]);
  });

  it('clears fields given an empty answer', async () => {
    const once = await fillForm(await makeFormPdf(), answers, { flatten: false });
    const cleared = await fillForm(once, { 'applicant.full_name[0]': '', agree_terms: false, plan: null }, { flatten: false });
    const [name, , agree, plan] = await readForm(cleared);
    expect(name).toMatchObject({ value: '' });
    expect(agree).toMatchObject({ checked: false });
    expect(plan).toMatchObject({ value: null });
  });

  it('can flatten the answers into the page', async () => {
    const flat = await fillForm(await makeFormPdf(), answers, { flatten: true });
    expect((await PDFDocument.load(flat)).getForm().getFields()).toHaveLength(0);
    expect(await pageText(flat, 1)).toContain('Zoë Martín');
    expect(await pageText(flat, 2)).toContain('Kenya');
  });

  it('rejects answers the standard fonts cannot write', async () => {
    await expect(fillForm(await makeFormPdf(), { notes: 'Привет' }, { flatten: false })).rejects.toMatchObject({ code: 'UNSUPPORTED_TEXT' });
  });
});
