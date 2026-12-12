const SOI = 0xffd8;
const APP1 = 0xffe1;
const SOS = 0xffda;
const EXIF_HEADER = 0x45786966; // "Exif"
const ORIENTATION_TAG = 0x0112;
const GPS_IFD_TAG = 0x8825;

export interface TiffInfo {
  /** EXIF orientation 1–8; 1 when absent or invalid. */
  orientation: number;
  /** True when the GPS IFD exists and has at least one entry. */
  hasGps: boolean;
}

export function readJpegOrientation(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.byteLength < 4 || view.getUint16(0) !== SOI) return 1;
  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    const marker = view.getUint16(offset);
    if ((marker & 0xff00) !== 0xff00 || marker === SOS) return 1;
    const size = view.getUint16(offset + 2);
    if (marker === APP1 && isExifPayload(view, offset + 4)) {
      const end = offset + 2 + size;
      return end > view.byteLength ? 1 : readTiff(view, offset + 10, end).orientation;
    }
    offset += 2 + size;
  }
  return 1;
}

/** Whether a JPEG APP1 payload starting at `start` is EXIF (rather than XMP or something else). */
export function isExifPayload(view: DataView, start: number): boolean {
  return start + 4 <= view.byteLength && view.getUint32(start) === EXIF_HEADER;
}

/** Reads orientation and GPS presence from a TIFF structure (the body of an EXIF block) in [tiff, end). */
export function readTiff(view: DataView, tiff: number, end: number): TiffInfo {
  const info: TiffInfo = { orientation: 1, hasGps: false };
  end = Math.min(end, view.byteLength);
  if (tiff + 8 > end) return info;
  const order = view.getUint16(tiff);
  if (order !== 0x4949 && order !== 0x4d4d) return info;
  const le = order === 0x4949;
  const ifd0 = tiff + view.getUint32(tiff + 4, le);
  if (ifd0 + 2 > end) return info;
  const count = view.getUint16(ifd0, le);
  for (let i = 0; i < count; i++) {
    const entry = ifd0 + 2 + i * 12;
    if (entry + 12 > end) break;
    const tag = view.getUint16(entry, le);
    if (tag === ORIENTATION_TAG) {
      const value = view.getUint16(entry + 8, le);
      if (value >= 1 && value <= 8) info.orientation = value;
    } else if (tag === GPS_IFD_TAG) {
      const gpsIfd = tiff + view.getUint32(entry + 8, le);
      info.hasGps = gpsIfd + 2 <= end && view.getUint16(gpsIfd, le) > 0;
    }
  }
  return info;
}

/** A minimal little-endian TIFF block holding only an Orientation tag. */
export function orientationTiff(orientation: number): Uint8Array {
  const tiff = new Uint8Array(26);
  const view = new DataView(tiff.buffer);
  view.setUint16(0, 0x4949);
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true); // IFD0 right after the header
  view.setUint16(8, 1, true); // one entry
  view.setUint16(10, ORIENTATION_TAG, true);
  view.setUint16(12, 3, true); // SHORT
  view.setUint32(14, 1, true); // count
  view.setUint16(18, orientation, true);
  view.setUint32(22, 0, true); // no next IFD
  return tiff;
}
