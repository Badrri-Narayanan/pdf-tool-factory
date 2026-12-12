import { describe, expect, it } from 'vitest';
import heicUrl from '../test/assets/tiny.heic?url';
import { convertImage, DEFAULT_CONVERT_OPTIONS, resolveOutputFormat, withExtension, type ConvertOptions } from './convertImage';
import { sniffImageFormat } from './image/sniff';
import { makeImage, makeTransparentPng, readPixel, toBlob, withExifOrientation } from '../test/fixtures';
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
