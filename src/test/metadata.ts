/** Builders for image metadata in tests. Plain byte work, so both unit and e2e tests can use them. */

export interface TiffSpec {
  orientation?: number;
  gps?: boolean;
  littleEndian?: boolean;
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

/** A TIFF/EXIF block with optional Orientation and a GPS IFD holding GPSLatitudeRef = "N". */
export function makeTiff({ orientation, gps = false, littleEndian = true }: TiffSpec): Uint8Array {
  const le = littleEndian;
  const count = (orientation ? 1 : 0) + (gps ? 1 : 0);
  const ifd0Size = 2 + 12 * count + 4;
  const gpsIfd = 8 + ifd0Size;
  const bytes = new Uint8Array(gpsIfd + (gps ? 18 : 0));
  const view = new DataView(bytes.buffer);
  view.setUint16(0, le ? 0x4949 : 0x4d4d);
  view.setUint16(2, 42, le);
  view.setUint32(4, 8, le);
  view.setUint16(8, count, le);
  let entry = 10;
  if (orientation) {
    view.setUint16(entry, 0x0112, le);
    view.setUint16(entry + 2, 3, le);
    view.setUint32(entry + 4, 1, le);
    view.setUint16(entry + 8, orientation, le);
    entry += 12;
  }
  if (gps) {
    view.setUint16(entry, 0x8825, le);
    view.setUint16(entry + 2, 4, le);
    view.setUint32(entry + 4, 1, le);
    view.setUint32(entry + 8, gpsIfd, le);
    view.setUint16(gpsIfd, 1, le);
    view.setUint16(gpsIfd + 2, 0x0001, le); // GPSLatitudeRef
    view.setUint16(gpsIfd + 4, 2, le); // ASCII
    view.setUint32(gpsIfd + 6, 2, le);
    bytes.set(ascii('N\0'), gpsIfd + 10);
  }
  return bytes;
}

export function jpegSegment(marker: number, payload: Uint8Array): Uint8Array {
  const head = new Uint8Array([0xff, marker, 0, 0]);
  new DataView(head.buffer).setUint16(2, payload.length + 2);
  return concatBytes(head, payload);
}

export const exifSegment = (tiff: Uint8Array) => jpegSegment(0xe1, concatBytes(ascii('Exif\0\0'), tiff));

export const xmpSegment = (xml: string) => jpegSegment(0xe1, concatBytes(ascii('http://ns.adobe.com/xap/1.0/\0'), ascii(xml)));

export const commentSegment = (text: string) => jpegSegment(0xfe, ascii(text));

export const iccSegment = () => jpegSegment(0xe2, concatBytes(ascii('ICC_PROFILE\0'), new Uint8Array([1, 1, 0, 0])));

export const GPS_XMP = '<x:xmpmeta><rdf:Description exif:GPSLatitude="51,30.0N"/></x:xmpmeta>';

/** Inserts segments right after the JPEG's SOI marker. */
export function insertJpegSegments(jpeg: Uint8Array, ...segments: Uint8Array[]): Uint8Array {
  return concatBytes(jpeg.subarray(0, 2), ...segments, jpeg.subarray(2));
}

/** Lists a JPEG's marker bytes up to the start of scan, e.g. [0xe1, 0xe0, 0xdb, ...]. */
export function jpegMarkers(jpeg: Uint8Array): number[] {
  const view = new DataView(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength);
  const markers: number[] = [];
  let offset = 2;
  while (offset + 4 <= jpeg.length && jpeg[offset + 1] !== 0xda) {
    markers.push(jpeg[offset + 1]);
    offset += 2 + view.getUint16(offset + 2);
  }
  return markers;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const b of bytes) crc = CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const body = concatBytes(ascii(type), data);
  const chunk = new Uint8Array(12 + data.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  chunk.set(body, 4);
  view.setUint32(8 + data.length, crc32(body));
  return chunk;
}

export const pngText = (key: string, value: string) => pngChunk('tEXt', ascii(`${key}\0${value}`));

/** Inserts chunks right after IHDR (which is always 8 + 25 bytes in). */
export function insertPngChunks(png: Uint8Array, ...chunks: Uint8Array[]): Uint8Array {
  return concatBytes(png.subarray(0, 33), ...chunks, png.subarray(33));
}

export function pngChunkTypes(png: Uint8Array): string[] {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const types: string[] = [];
  for (let offset = 8; offset + 12 <= png.length; offset += 12 + view.getUint32(offset)) {
    types.push(String.fromCharCode(...png.subarray(offset + 4, offset + 8)));
  }
  return types;
}

function riffChunk(fourcc: string, data: Uint8Array): Uint8Array {
  const padded = data.length + (data.length & 1);
  const chunk = new Uint8Array(8 + padded);
  chunk.set(ascii(fourcc));
  new DataView(chunk.buffer).setUint32(4, data.length, true);
  chunk.set(data, 8);
  return chunk;
}

/** Splits a WebP into its chunks (fourcc + raw bytes, padding included). */
function webpChunkList(webp: Uint8Array): { fourcc: string; bytes: Uint8Array }[] {
  const view = new DataView(webp.buffer, webp.byteOffset, webp.byteLength);
  const chunks = [];
  for (let offset = 12; offset + 8 <= webp.length; ) {
    const size = view.getUint32(offset + 4, true);
    const end = offset + 8 + size + (size & 1);
    chunks.push({ fourcc: String.fromCharCode(...webp.subarray(offset, offset + 4)), bytes: webp.subarray(offset, end) });
    offset = end;
  }
  return chunks;
}

/**
 * Rebuilds a WebP from the browser's encoder as an extended WebP with EXIF and XMP chunks,
 * keeping its image (and any ICC profile) chunks.
 */
export function makeExtendedWebp(source: Uint8Array, width: number, height: number, tiff: Uint8Array, xmp: string): Uint8Array {
  const kept = webpChunkList(source).filter((c) => c.fourcc !== 'VP8X');
  const vp8x = new Uint8Array(10);
  vp8x[0] = 0x08 | 0x04 | (kept.some((c) => c.fourcc === 'ICCP') ? 0x20 : 0); // EXIF + XMP (+ ICC)
  const view = new DataView(vp8x.buffer);
  view.setUint16(4, (width - 1) & 0xffff, true);
  vp8x[6] = ((width - 1) >> 16) & 0xff;
  view.setUint16(7, (height - 1) & 0xffff, true);
  vp8x[9] = ((height - 1) >> 16) & 0xff;
  const body = concatBytes(riffChunk('VP8X', vp8x), ...kept.map((c) => c.bytes), riffChunk('EXIF', tiff), riffChunk('XMP ', ascii(xmp)));
  const header = concatBytes(ascii('RIFF'), new Uint8Array(4), ascii('WEBP'));
  new DataView(header.buffer).setUint32(4, 4 + body.length, true);
  return concatBytes(header, body);
}

export function webpChunks(webp: Uint8Array): string[] {
  return webpChunkList(webp).map((c) => c.fourcc);
}
