import { describe, expect, it } from 'vitest';
import heicUrl from '../test/assets/tiny.heic?url';
import { convertImage, DEFAULT_CONVERT_OPTIONS, resolveOutputFormat, withExtension, type ConvertOptions } from './convertImage';
import { sniffImageFormat } from './image/sniff';
import { makeImage, makeNoiseImage, makeTransparentPng, readPixel, toBlob, withExifOrientation } from '../test/fixtures';
import { exifSegment, insertJpegSegments, makeTiff } from '../test/metadata';
import { stripMetadata } from './image/metadata';

const options = (patch: Partial<ConvertOptions>): ConvertOptions => ({ ...DEFAULT_CONVERT_OPTIONS, ...patch });
const input = (bytes: Uint8Array, rotation: 0 | 90 | 180 | 270 = 0) => ({ file: toBlob(bytes), rotation });

describe('convertImage', () => {
  it('converts PNG to JPEG with a white background instead of black transparency', async () => {
    const out = await convertImage(input(await makeTransparentPng(10, 10)), options({ format: 'jpeg' }));
    expect(out.format).toBe('jpeg');
    expect(sniffImageFormat(out.bytes)).toBe('jpeg');
    const [r, g, b] = await readPixel(out.bytes, 5, 5);
    expect(Math.min(r, g, b)).toBeGreaterThan(245);
  });

  it('converts to WebP and PNG', async () => {
    const jpeg = await makeImage('jpeg', 12, 8);
    expect(sniffImageFormat((await convertImage(input(jpeg), options({ format: 'webp' }))).bytes)).toBe('webp');
    expect(sniffImageFormat((await convertImage(input(jpeg), options({ format: 'png' }))).bytes)).toBe('png');
  });

  it('shrinks to the longest-side limit, keeping the aspect ratio, and never enlarges', async () => {
    const big = await convertImage(input(await makeImage('png', 400, 200)), options({ maxLongEdge: 100 }));
    expect([big.width, big.height]).toEqual([100, 50]);
    const small = await convertImage(input(await makeImage('png', 40, 20)), options({ maxLongEdge: 100 }));
    expect([small.width, small.height]).toEqual([40, 20]);
  });

  it('applies the chosen rotation and the photo’s EXIF orientation', async () => {
    const rotated = await convertImage(input(await makeImage('png', 40, 20), 90), DEFAULT_CONVERT_OPTIONS);
    expect([rotated.width, rotated.height]).toEqual([20, 40]);
    const sideways = withExifOrientation(await makeImage('jpeg', 40, 20), 6);
    const upright = await convertImage(input(sideways), DEFAULT_CONVERT_OPTIONS);
    expect([upright.width, upright.height]).toEqual([20, 40]);
  });

  it('lower quality makes a smaller JPEG', async () => {
    const busy = await (async () => {
      const canvas = new OffscreenCanvas(300, 300);
      const ctx = canvas.getContext('2d')!;
      for (let i = 0; i < 400; i++) {
        ctx.fillStyle = `hsl(${i * 37}, 70%, 50%)`;
        ctx.fillRect((i * 53) % 300, (i * 29) % 300, 17, 13);
      }
      return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
    })();
    const high = await convertImage(input(busy), options({ format: 'jpeg', quality: 'high' }));
    const low = await convertImage(input(busy), options({ format: 'jpeg', quality: 'low' }));
    expect(low.bytes.length).toBeLessThan(high.bytes.length);
  });

  it('drops metadata such as GPS', async () => {
    const tagged = insertJpegSegments(await makeImage('jpeg', 8, 8), exifSegment(makeTiff({ gps: true })));
    const out = await convertImage(input(tagged), DEFAULT_CONVERT_OPTIONS);
    expect(stripMetadata(out.bytes, 'jpeg').hadLocation).toBe(false);
  });

  it('turns HEIC into JPEG', async () => {
    const heic = new Uint8Array(await (await fetch(heicUrl)).arrayBuffer());
    const out = await convertImage(input(heic), DEFAULT_CONVERT_OPTIONS);
    expect(out.format).toBe('jpeg');
    expect(sniffImageFormat(out.bytes)).toBe('jpeg');
  });

  it('rejects a file that is not an image', async () => {
    await expect(convertImage(input(new TextEncoder().encode('not an image at all')), DEFAULT_CONVERT_OPTIONS)).rejects.toMatchObject({
      code: 'UNSUPPORTED_FORMAT',
    });
  });
});

describe('resolveOutputFormat', () => {
  it('keeps formats the browser can write and picks a sensible one otherwise', () => {
    expect(resolveOutputFormat('jpeg', 'same')).toBe('jpeg');
    expect(resolveOutputFormat('webp', 'same')).toBe('webp');
    expect(resolveOutputFormat('heic', 'same')).toBe('jpeg');
    expect(resolveOutputFormat('gif', 'same')).toBe('png');
    expect(resolveOutputFormat('bmp', 'same')).toBe('png');
    expect(resolveOutputFormat('png', 'webp')).toBe('webp');
  });
});

describe('withExtension', () => {
  it('swaps the extension for the output format', () => {
    expect(withExtension('IMG_0001.HEIC', 'jpeg')).toBe('IMG_0001.jpg');
    expect(withExtension('scan.final.png', 'webp')).toBe('scan.final.webp');
    expect(withExtension('noext', 'png')).toBe('noext.png');
    expect(withExtension('.png', 'png')).toBe('image.png');
  });
});

describe('convertImage with a size limit', () => {
  it('keeps full size and top quality when that already fits', async () => {
    const out = await convertImage(input(await makeImage('jpeg', 600, 400)), options({ format: 'jpeg', maxBytes: 1_000_000 }));
    expect(out).toMatchObject({ fits: true, width: 600, height: 400 });
  });

  it('lowers quality before it shrinks the picture', async () => {
    const noise = await makeNoiseImage('png', 800, 600);
    const top = await convertImage(input(noise), options({ format: 'jpeg', quality: 'high', maxBytes: null }));
    const limit = Math.round(top.bytes.length * 0.75);
    const out = await convertImage(input(noise), options({ format: 'jpeg', maxBytes: limit }));
    expect(out.fits).toBe(true);
    expect(out.bytes.length).toBeLessThanOrEqual(limit);
    expect([out.width, out.height]).toEqual([800, 600]);
  });

  it('shrinks the picture when quality alone is not enough', async () => {
    const out = await convertImage(input(await makeNoiseImage('png', 1000, 500)), options({ format: 'webp', maxBytes: 40_000 }));
    expect(out.fits).toBe(true);
    expect(out.bytes.length).toBeLessThanOrEqual(40_000);
    expect(out.width).toBeLessThan(1000);
    expect(out.width / out.height).toBeCloseTo(2, 1);
  });

  it('only resizes PNGs, and starts from the chosen longest side', async () => {
    const noise = await makeNoiseImage('png', 1200, 600);
    const out = await convertImage(input(noise), options({ format: 'png', maxLongEdge: 1000, maxBytes: 400_000 }));
    expect(out.fits).toBe(true);
    expect(sniffImageFormat(out.bytes)).toBe('png');
    expect(out.bytes.length).toBeLessThanOrEqual(400_000);
    expect(out.width).toBeLessThan(1000);
  });

  it('returns its smallest attempt, no smaller than 320 px, when the limit is out of reach', async () => {
    const out = await convertImage(input(await makeNoiseImage('png', 1600, 800)), options({ format: 'jpeg', maxBytes: 100 }));
    expect(out.fits).toBe(false);
    expect(Math.max(out.width, out.height)).toBeGreaterThanOrEqual(320);
    expect(Math.max(out.width, out.height)).toBeLessThan(400);
  });

  it('never enlarges a small image to meet a limit', async () => {
    const out = await convertImage(input(await makeNoiseImage('png', 100, 50)), options({ format: 'jpeg', maxBytes: 50 }));
    expect(out).toMatchObject({ fits: false, width: 100, height: 50 });
  });
});
