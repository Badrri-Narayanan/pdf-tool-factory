import { describe, expect, it } from 'vitest';
import { INK_COLORS, trimToInk, typedSignatureCanvas } from './signature';
import { readPixel } from '../test/fixtures';

function blankCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

describe('trimToInk', () => {
  it('returns null when nothing is drawn', async () => {
    expect(await trimToInk(blankCanvas(200, 100))).toBeNull();
  });

  it('crops to the ink plus padding and keeps the background transparent', async () => {
    const canvas = blankCanvas(400, 200);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#000';
    ctx.fillRect(100, 50, 60, 20);
    const signature = (await trimToInk(canvas))!;
    expect([signature.width, signature.height]).toEqual([60 + 16, 20 + 16]);
    expect((await readPixel(signature.png, 0, 0))[3]).toBe(0);
    expect(await readPixel(signature.png, 30, 18)).toEqual([0, 0, 0, 255]);
  });

  it('does not pad past the canvas edge', async () => {
    const canvas = blankCanvas(50, 50);
    const ctx = canvas.getContext('2d')!;
    ctx.fillRect(0, 0, 10, 10);
    const signature = (await trimToInk(canvas))!;
    expect([signature.width, signature.height]).toEqual([18, 18]);
  });
});

describe('typedSignatureCanvas', () => {
  it('writes the text in the chosen ink so it can be trimmed', async () => {
    const signature = (await trimToInk(typedSignatureCanvas('Ada Lovelace', INK_COLORS.blue)))!;
    expect(signature.width).toBeGreaterThan(signature.height);
  });
});
