import { describe, expect, it } from 'vitest';
import heicUrl from '../test/assets/tiny.heic?url';
import { removeLocation } from './removeLocation';
import { sniffImageFormat } from './image/sniff';
import { makeImage, toBlob, TINY_GIF } from '../test/fixtures';
import { exifSegment, insertJpegSegments, makeTiff } from '../test/metadata';

describe('removeLocation', () => {
  it('strips GPS from a JPEG without re-encoding it', async () => {
    const jpeg = await makeImage('jpeg', 8, 8);
    const out = await removeLocation(toBlob(insertJpegSegments(jpeg, exifSegment(makeTiff({ gps: true })))));
    expect(out).toMatchObject({ format: 'jpeg', hadLocation: true, removed: true, converted: false });
    expect(out.bytes).toEqual(jpeg);
  });

  it('says when there was nothing to remove', async () => {
    const out = await removeLocation(toBlob(await makeImage('png', 4, 4)));
    expect(out).toMatchObject({ format: 'png', hadLocation: false, removed: false });
  });

  it('passes a GIF through', async () => {
    expect(await removeLocation(toBlob(TINY_GIF))).toMatchObject({ format: 'gif', removed: false, bytes: TINY_GIF });
  });

  it('converts HEIC to JPEG, which drops all metadata', async () => {
    const out = await removeLocation(await (await fetch(heicUrl)).blob());
    expect(out).toMatchObject({ format: 'jpeg', converted: true, removed: true, hadLocation: null });
    expect(sniffImageFormat(out.bytes)).toBe('jpeg');
  });

  it('rejects a file that is not an image', async () => {
    await expect(removeLocation(toBlob(new TextEncoder().encode('plain text, not a photo')))).rejects.toMatchObject({ code: 'UNSUPPORTED_FORMAT' });
  });
});
