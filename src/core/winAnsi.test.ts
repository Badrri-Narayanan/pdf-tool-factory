import { describe, expect, it } from 'vitest';
import { isWinAnsi } from './winAnsi';

describe('isWinAnsi', () => {
  it('accepts Latin text and common punctuation', () => {
    expect(isWinAnsi('Café – “Draft” © 2026 €5 • Ñandú')).toBe(true);
  });

  it('rejects characters the standard fonts lack', () => {
    expect(isWinAnsi('Привет')).toBe(false);
    expect(isWinAnsi('報告')).toBe(false);
    expect(isWinAnsi('ok 👍')).toBe(false);
    expect(isWinAnsi('tab\there')).toBe(false);
  });
});
