import { describe, expect, it } from 'vitest';
import { crc32 } from './crc32';
import { zipFiles } from './zip';
import { readZip } from '../test/zip';

const ascii = (text: string) => new TextEncoder().encode(text);

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(ascii('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('gives the same result when continued across chunks', () => {
    const data = ascii('The quick brown fox jumps over the lazy dog');
    expect(crc32(data.subarray(10), crc32(data.subarray(0, 10)))).toBe(crc32(data));
    expect(crc32(data)).toBe(0x414fa339);
  });
});

describe('zipFiles', () => {
  it('stores every file unchanged, in order, with checksums', async () => {
    const files = [new File([ascii('first file')], 'a.txt'), new File([new Uint8Array([0, 255, 7])], 'b.bin')];
    const zip = await zipFiles(files, 'bundle.zip');
    expect(zip.name).toBe('bundle.zip');
    expect(zip.type).toBe('application/zip');

    const entries = readZip(new Uint8Array(await zip.arrayBuffer()));
    expect(entries.map((e) => e.name)).toEqual(['a.txt', 'b.bin']);
    expect(entries[0].bytes).toEqual(ascii('first file'));
    expect(entries[1].bytes).toEqual(new Uint8Array([0, 255, 7]));
    for (const entry of entries) {
      expect(entry.method).toBe(0);
      expect(entry.crc).toBe(crc32(entry.bytes));
    }
  });

  it('marks names as UTF-8 so accented and non-Latin names survive', async () => {
    const zip = await zipFiles([new File([ascii('x')], 'Café — 写真.jpg')], 'photos.zip');
    const [entry] = readZip(new Uint8Array(await zip.arrayBuffer()));
    expect(entry.name).toBe('Café — 写真.jpg');
    expect(entry.flags & 0x0800).toBe(0x0800);
  });

  it('writes the given date in MS-DOS format', async () => {
    const zip = new Uint8Array(await (await zipFiles([new File([], 'empty.txt')], 'z.zip', new Date(2026, 11, 13, 14, 30, 41))).arrayBuffer());
    const view = new DataView(zip.buffer);
    expect(view.getUint16(10, true)).toBe((14 << 11) | (30 << 5) | 20);
    expect(view.getUint16(12, true)).toBe(((2026 - 1980) << 9) | (12 << 5) | 13);
  });

  it('handles an empty file and a file larger than one stream chunk', async () => {
    const big = new Uint8Array(300_000).map((_, i) => (i * 31) & 0xff);
    const zip = await zipFiles([new File([], 'empty.txt'), new File([big], 'big.bin')], 'z.zip');
    const [empty, entry] = readZip(new Uint8Array(await zip.arrayBuffer()));
    expect(empty.bytes).toHaveLength(0);
    expect(entry.bytes).toEqual(big);
    expect(entry.crc).toBe(crc32(big));
  });
});
