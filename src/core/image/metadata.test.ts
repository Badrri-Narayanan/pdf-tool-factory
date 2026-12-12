import { describe, expect, it } from 'vitest';
import { readJpegOrientation, readTiff } from './exif';
import { stripMetadata } from './metadata';
import { makeImage, readPixel, toBlob } from '../../test/fixtures';
import {
  GPS_XMP,
  commentSegment,
  concatBytes,
  exifSegment,
  iccSegment,
  insertJpegSegments,
  insertPngChunks,
  jpegMarkers,
  makeExtendedWebp,
  makeTiff,
  pngChunk,
  pngChunkTypes,
  pngText,
  webpChunks,
  xmpSegment,
} from '../../test/metadata';

const decodes = async (bytes: Uint8Array) => {
  const bitmap = await createImageBitmap(toBlob(bytes));
  const size = [bitmap.width, bitmap.height];
  bitmap.close();
  return size;
};

describe('readTiff', () => {
  it.each([true, false])('reads orientation and GPS (little-endian: %s)', (littleEndian) => {
    const tiff = makeTiff({ orientation: 6, gps: true, littleEndian });
    expect(readTiff(new DataView(tiff.buffer), 0, tiff.length)).toEqual({ orientation: 6, hasGps: true });
  });

  it('reports no GPS when the tag is missing', () => {
    const tiff = makeTiff({ orientation: 3 });
    expect(readTiff(new DataView(tiff.buffer), 0, tiff.length)).toEqual({ orientation: 3, hasGps: false });
  });

  it('survives a truncated block', () => {
    const tiff = makeTiff({ orientation: 6, gps: true }).subarray(0, 12);
    expect(readTiff(new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength), 0, tiff.length)).toEqual({ orientation: 1, hasGps: false });
  });
});

describe('stripMetadata: JPEG', () => {
  it('removes EXIF with GPS, XMP and comments, and keeps the image intact', async () => {
    const jpeg = await makeImage('jpeg', 40, 20);
    const tagged = insertJpegSegments(jpeg, exifSegment(makeTiff({ gps: true })), xmpSegment(GPS_XMP), commentSegment('Taken at home'));
    const result = stripMetadata(tagged, 'jpeg');
    expect(result).toMatchObject({ removed: true, hadLocation: true });
    expect(result.bytes).toEqual(jpeg);
    expect(await decodes(result.bytes)).toEqual([40, 20]);
  });

  it.each([true, false])('detects GPS in big- or little-endian EXIF (little-endian: %s)', async (littleEndian) => {
    const tagged = insertJpegSegments(await makeImage('jpeg', 8, 8), exifSegment(makeTiff({ gps: true, littleEndian })));
    expect(stripMetadata(tagged, 'jpeg').hadLocation).toBe(true);
  });

  it('detects GPS that is only in XMP', async () => {
    const tagged = insertJpegSegments(await makeImage('jpeg', 8, 8), xmpSegment(GPS_XMP));
    expect(stripMetadata(tagged, 'jpeg')).toMatchObject({ removed: true, hadLocation: true });
  });

  it('keeps orientation so the photo stays upright, after JFIF', async () => {
    const jpeg = await makeImage('jpeg', 40, 20); // canvas JPEGs start with a JFIF APP0
    const tagged = insertJpegSegments(jpeg, exifSegment(makeTiff({ orientation: 6, gps: true, littleEndian: false })));
    const { bytes } = stripMetadata(tagged, 'jpeg');
    expect(readJpegOrientation(bytes)).toBe(6);
    expect(jpegMarkers(bytes).slice(0, 2)).toEqual([0xe0, 0xe1]);
    expect(stripMetadata(bytes, 'jpeg').hadLocation).toBe(false);
    expect(await decodes(bytes)).toEqual([20, 40]); // browsers apply the kept orientation
  });

  it('keeps ICC colour profiles', async () => {
    const tagged = insertJpegSegments(await makeImage('jpeg', 8, 8), iccSegment(), commentSegment('x'));
    expect(jpegMarkers(stripMetadata(tagged, 'jpeg').bytes)).toContain(0xe2);
  });

  it('drops data after the end of the image, such as extra embedded pictures', async () => {
    const jpeg = await makeImage('jpeg', 8, 8);
    const result = stripMetadata(concatBytes(jpeg, insertJpegSegments(jpeg, exifSegment(makeTiff({ gps: true })))), 'jpeg');
    expect(result.removed).toBe(true);
    expect(result.bytes).toEqual(jpeg);
  });

  it('returns the same bytes when there is nothing to remove', async () => {
    const jpeg = await makeImage('jpeg', 8, 8);
    expect(stripMetadata(jpeg, 'jpeg')).toEqual({ bytes: jpeg, removed: false, hadLocation: false });
  });

  it('rejects a damaged JPEG', () => {
    expect(() => stripMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]), 'jpeg')).toThrow(expect.objectContaining({ code: 'CORRUPT_FILE' }));
  });
});

describe('stripMetadata: PNG', () => {
  it('removes text, time and EXIF chunks and keeps the pixels', async () => {
    const png = await makeImage('png', 10, 10, 'rgb(10, 200, 30)');
    const tagged = insertPngChunks(png, pngText('Author', 'me'), pngChunk('tIME', new Uint8Array(7)), pngChunk('eXIf', makeTiff({ gps: true })));
    const result = stripMetadata(tagged, 'png');
    expect(result).toMatchObject({ removed: true, hadLocation: true });
    expect(pngChunkTypes(result.bytes)).toEqual(pngChunkTypes(png));
    expect(await readPixel(result.bytes, 5, 5)).toEqual([10, 200, 30, 255]);
  });

  it('detects GPS in an XMP text chunk', async () => {
    const tagged = insertPngChunks(await makeImage('png', 4, 4), pngChunk('iTXt', new TextEncoder().encode(`XML:com.adobe.xmp\0\0\0\0\0${GPS_XMP}`)));
    expect(stripMetadata(tagged, 'png').hadLocation).toBe(true);
  });

  it('returns the same bytes when there is nothing to remove', async () => {
    const png = await makeImage('png', 4, 4);
    expect(stripMetadata(png, 'png').bytes).toBe(png);
  });
});

describe('stripMetadata: WebP', () => {
  it('removes EXIF and XMP chunks, keeps orientation, and still decodes', async () => {
    const encoded = await makeImage('webp', 30, 10);
    const imageChunks = webpChunks(encoded).filter((c) => c !== 'VP8X');
    const tagged = makeExtendedWebp(encoded, 30, 10, makeTiff({ orientation: 6, gps: true }), GPS_XMP);
    expect(webpChunks(tagged)).toEqual(['VP8X', ...imageChunks, 'EXIF', 'XMP ']);

    const result = stripMetadata(tagged, 'webp');
    expect(result).toMatchObject({ removed: true, hadLocation: true });
    expect(webpChunks(result.bytes)).toEqual(['VP8X', ...imageChunks, 'EXIF']);
    expect(result.bytes[20] & 0x0c).toBe(0x08); // VP8X flags: EXIF on, XMP off
    const view = new DataView(result.bytes.buffer, result.bytes.byteOffset);
    expect(view.getUint32(4, true)).toBe(result.bytes.length - 8);
    expect(stripMetadata(result.bytes, 'webp').hadLocation).toBe(false);
    expect((await decodes(result.bytes)).sort()).toEqual([10, 30]);
  });

  it('drops EXIF entirely when the photo is already upright', async () => {
    const encoded = await makeImage('webp', 8, 8);
    const tagged = makeExtendedWebp(encoded, 8, 8, makeTiff({ gps: true }), '<x/>');
    const { bytes } = stripMetadata(tagged, 'webp');
    expect(webpChunks(bytes)).toEqual(['VP8X', ...webpChunks(encoded).filter((c) => c !== 'VP8X')]);
    expect(await decodes(bytes)).toEqual([8, 8]);
    expect(bytes[20] & 0x0c).toBe(0);
  });
});

describe('stripMetadata: other formats', () => {
  it('passes GIF and BMP through unchanged', () => {
    const bytes = new Uint8Array([1, 2, 3]);
    expect(stripMetadata(bytes, 'gif')).toEqual({ bytes, removed: false, hadLocation: false });
    expect(stripMetadata(bytes, 'bmp').bytes).toBe(bytes);
  });
});
