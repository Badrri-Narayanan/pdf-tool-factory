import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { isEncrypted, protectPdf, unlockPdf } from './qpdf';
import { openPdf } from '../lib/inspect';
import { makePdf } from '../test/fixtures';

const BASE = `${location.origin}/`;
const pdfFile = (bytes: Uint8Array) => new File([bytes as Uint8Array<ArrayBuffer>], 'a.pdf', { type: 'application/pdf' });

describe('protectPdf and unlockPdf', () => {
  it('locks a PDF so it needs the password, then unlocks it', { timeout: 60_000 }, async () => {
    const original = await makePdf(3);
    const progress: number[] = [];
    const locked = await protectPdf(original, 'correct horse', BASE, (v) => progress.push(v));
    expect(progress.at(-1)).toBe(1);
    expect(await isEncrypted(locked)).toBe(true);
    await expect(openPdf(pdfFile(locked))).rejects.toMatchObject({ code: 'ENCRYPTED_PDF' });

    const unlocked = await unlockPdf(locked, 'correct horse', BASE);
    expect(await isEncrypted(unlocked)).toBe(false);
    expect((await PDFDocument.load(unlocked)).getPageCount()).toBe(3);
  });

  it('accepts passwords with accents and spaces', { timeout: 60_000 }, async () => {
    const locked = await protectPdf(await makePdf(1), 'Ünïcødé pass 2026', BASE);
    expect(await isEncrypted(await unlockPdf(locked, 'Ünïcødé pass 2026', BASE))).toBe(false);
  });

  it('reports a wrong password', { timeout: 60_000 }, async () => {
    const locked = await protectPdf(await makePdf(1), 'right', BASE);
    await expect(unlockPdf(locked, 'wrong', BASE)).rejects.toMatchObject({ code: 'WRONG_PASSWORD' });
    await expect(unlockPdf(locked, '', BASE)).rejects.toMatchObject({ code: 'WRONG_PASSWORD' });
  });

  it('reports a damaged file and a missing engine', async () => {
    const junk = new TextEncoder().encode('%PDF-1.7 not really');
    await expect(unlockPdf(junk, '', BASE)).rejects.toMatchObject({ code: 'CORRUPT_FILE' });
    await expect(protectPdf(await makePdf(1), 'x', `${location.origin}/missing/`)).rejects.toMatchObject({ code: 'ENGINE_LOAD_FAILED' });
  });

  it('tells plain PDFs apart from encrypted ones', async () => {
    expect(await isEncrypted(await makePdf(1))).toBe(false);
    await expect(isEncrypted(new TextEncoder().encode('nope'))).rejects.toMatchObject({ code: 'CORRUPT_FILE' });
  });
});
