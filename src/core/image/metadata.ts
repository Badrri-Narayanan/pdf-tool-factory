import { ToolError } from '../errors';
import { isExifPayload, orientationTiff, readTiff } from './exif';
import type { ImageFormat } from './sniff';

export interface StripResult {
  bytes: Uint8Array;
  /** True when anything was taken out. */
  removed: boolean;
  /** True when GPS location was found (in EXIF or XMP). */
  hadLocation: boolean;
}

/**
 * Removes EXIF, XMP, comments and other hidden details without touching the image data,
 * so there is no quality loss. A photo's orientation is kept so it doesn't turn sideways.
 * GIF and BMP don't carry this kind of metadata and come back unchanged.
 */
export function stripMetadata(bytes: Uint8Array, format: ImageFormat): StripResult {
  switch (format) {
    case 'jpeg':
      return stripJpeg(bytes);
    case 'png':
      return stripPng(bytes);
    case 'webp':
      return stripWebp(bytes);
    default:
      return { bytes, removed: false, hadLocation: false };
  }
}

const corrupt = () => new ToolError('CORRUPT_FILE', 'Could not read this image.');
const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const latin1 = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);
/** XMP stores location as exif:GPSLatitude / GPSLongitude. */
const xmpHasGps = (bytes: Uint8Array) => /GPS(Latitude|Longitude)/.test(latin1(bytes));

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

// --- JPEG -------------------------------------------------------------------

const APP0 = 0xe0;
const APP1 = 0xe1;
const APP2 = 0xe2;
const APP14 = 0xee;
const COM = 0xfe;
const SOS = 0xda;

/** APP0 (JFIF), ICC profiles in APP2 and APP14 (Adobe colour transform) affect how the image looks; everything else is metadata. */
function isJpegMetadata(marker: number, payload: Uint8Array): boolean {
  if (marker === COM) return true;
  if (marker < APP0 || marker > 0xef || marker === APP0 || marker === APP14) return false;
  if (marker === APP2) return !latin1(payload.subarray(0, 12)).startsWith('ICC_PROFILE');
  return true;
}

function stripJpeg(bytes: Uint8Array): StripResult {
  const view = viewOf(bytes);
  if (bytes.length < 4 || view.getUint16(0) !== 0xffd8) throw corrupt();
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let removed = false;
  let hadLocation = false;
  let orientation = 1;
  let offset = 2;

  for (;;) {
    if (offset + 4 > bytes.length || bytes[offset] !== 0xff) throw corrupt();
    const marker = bytes[offset + 1];
    if (marker === 0xff) {
      offset++; // fill byte before a marker
      continue;
    }
    if (marker === SOS) break;
    const end = offset + 2 + view.getUint16(offset + 2);
    if (end > bytes.length) throw corrupt();
    const payload = bytes.subarray(offset + 4, end);
    if (isJpegMetadata(marker, payload)) {
      removed = true;
      if (marker === APP1 && isExifPayload(view, offset + 4)) {
        const info = readTiff(view, offset + 10, end);
        orientation = info.orientation;
        hadLocation ||= info.hasGps;
      } else if (marker === APP1) {
        hadLocation ||= xmpHasGps(payload);
      }
    } else {
      kept.push(bytes.subarray(offset, end));
    }
    offset = end;
  }

  // Anything after the main image's end marker (extra MPF images, vendor trailers) can carry its own metadata.
  const eoi = findJpegEnd(bytes, offset);
  kept.push(bytes.subarray(offset, eoi));
  if (eoi < bytes.length) removed = true;

  if (orientation !== 1) {
    const afterJfif = kept[1] && kept[1][1] === APP0 ? 2 : 1; // JFIF must stay right after SOI
    kept.splice(afterJfif, 0, jpegExifSegment(orientation));
  }
  return { bytes: removed ? concat(kept) : bytes, removed, hadLocation };
}

/** Byte stuffing guarantees FF D9 inside scan data is the end-of-image marker. */
function findJpegEnd(bytes: Uint8Array, from: number): number {
  for (let i = from; i + 1 < bytes.length; i++) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0xd9) return i + 2;
  }
  return bytes.length;
}

function jpegExifSegment(orientation: number): Uint8Array {
  const tiff = orientationTiff(orientation);
  const segment = new Uint8Array(4 + 6 + tiff.length);
  const view = new DataView(segment.buffer);
  view.setUint16(0, 0xffe1);
  view.setUint16(2, segment.length - 2);
  segment.set([0x45, 0x78, 0x69, 0x66, 0, 0], 4); // "Exif\0\0"
  segment.set(tiff, 10);
  return segment;
}

// --- PNG --------------------------------------------------------------------

const PNG_METADATA = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);

function stripPng(bytes: Uint8Array): StripResult {
  const view = viewOf(bytes);
  if (bytes.length < 8 || view.getUint32(0) !== 0x89504e47) throw corrupt();
  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  let removed = false;
  let hadLocation = false;
  let offset = 8;
  let ended = false;

  while (offset + 12 <= bytes.length && !ended) {
    const length = view.getUint32(offset);
    const type = latin1(bytes.subarray(offset + 4, offset + 8));
    const end = offset + 12 + length;
    if (end > bytes.length) throw corrupt();
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (PNG_METADATA.has(type)) {
      removed = true;
      if (type === 'eXIf') hadLocation ||= readTiff(view, offset + 8, offset + 8 + length).hasGps;
      else hadLocation ||= xmpHasGps(data);
    } else {
      kept.push(bytes.subarray(offset, end));
    }
    ended = type === 'IEND';
    offset = end;
  }
  if (!ended) throw corrupt();
  if (offset < bytes.length) removed = true; // data appended after IEND
  return { bytes: removed ? concat(kept) : bytes, removed, hadLocation };
}

// --- WebP -------------------------------------------------------------------

const VP8X_EXIF = 0x08;
const VP8X_XMP = 0x04;

function stripWebp(bytes: Uint8Array): StripResult {
  const view = viewOf(bytes);
  if (bytes.length < 12 || latin1(bytes.subarray(0, 4)) !== 'RIFF' || latin1(bytes.subarray(8, 12)) !== 'WEBP') throw corrupt();
  const kept: Uint8Array[] = [];
  let removed = false;
  let hadLocation = false;
  let orientation = 1;
  let vp8x: Uint8Array | null = null;
  let offset = 12;

  while (offset + 8 <= bytes.length) {
    const fourcc = latin1(bytes.subarray(offset, offset + 4));
    const size = view.getUint32(offset + 4, true);
    const dataEnd = offset + 8 + size;
    if (dataEnd > bytes.length) throw corrupt();
    const end = Math.min(bytes.length, dataEnd + (size & 1)); // chunks are padded to an even length
    const data = bytes.subarray(offset + 8, dataEnd);
    if (fourcc === 'EXIF') {
      removed = true;
      // Some writers keep the JPEG-style "Exif\0\0" prefix in front of the TIFF data.
      const tiff = offset + 8 + (latin1(data.subarray(0, 4)) === 'Exif' ? 6 : 0);
      const info = readTiff(view, tiff, dataEnd);
      orientation = info.orientation;
      hadLocation ||= info.hasGps;
    } else if (fourcc === 'XMP ') {
      removed = true;
      hadLocation ||= xmpHasGps(data);
    } else {
      const chunk = bytes.slice(offset, end);
      if (fourcc === 'VP8X') vp8x = chunk;
      kept.push(chunk);
    }
    offset = end;
  }
  if (!removed) return { bytes, removed, hadLocation };

  if (vp8x) vp8x[8] &= ~(VP8X_EXIF | VP8X_XMP);
  if (vp8x && orientation !== 1) {
    vp8x[8] |= VP8X_EXIF;
    const tiff = orientationTiff(orientation);
    const chunk = new Uint8Array(8 + tiff.length);
    chunk.set([0x45, 0x58, 0x49, 0x46]); // "EXIF"
    new DataView(chunk.buffer).setUint32(4, tiff.length, true);
    chunk.set(tiff, 8);
    kept.push(chunk); // tiff.length is even, so no padding needed
  }

  const body = concat(kept);
  const out = new Uint8Array(12 + body.length);
  out.set(bytes.subarray(0, 12));
  new DataView(out.buffer).setUint32(4, 4 + body.length, true);
  out.set(body, 12);
  return { bytes: out, removed, hadLocation };
}
