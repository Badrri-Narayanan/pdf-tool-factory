import { crc32 } from './crc32';

const LOCAL_HEADER = 0x04034b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const VERSION = 20;
const UTF8_NAMES = 0x0800;
const MAX_32 = 0xffffffff;

/**
 * Bundles files into one ZIP without compressing them: PDFs and photos are already compressed, so
 * deflating again would cost time for almost no gain. File contents are streamed for the checksum
 * and passed to the Blob as-is, so they are never copied into one big buffer.
 */
export async function zipFiles(files: File[], name: string, date = new Date()): Promise<File> {
  if (files.length > 0xffff) throw new RangeError('Too many files for one ZIP.');
  const { time, day } = dosDateTime(date);
  const encoder = new TextEncoder();
  const parts: BlobPart[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;

  for (const file of files) {
    const fileName = encoder.encode(file.name);
    const crc = await fileCrc(file);
    if (offset + 30 + fileName.length + file.size > MAX_32) throw new RangeError('These files are too big for one ZIP.');

    const local = header(30, fileName);
    local.view.setUint32(0, LOCAL_HEADER, true);
    local.view.setUint16(4, VERSION, true);
    local.view.setUint16(6, UTF8_NAMES, true);
    local.view.setUint16(10, time, true);
    local.view.setUint16(12, day, true);
    local.view.setUint32(14, crc, true);
    local.view.setUint32(18, file.size, true);
    local.view.setUint32(22, file.size, true);
    local.view.setUint16(26, fileName.length, true);

    const entry = header(46, fileName);
    entry.view.setUint32(0, CENTRAL_HEADER, true);
    entry.view.setUint16(4, VERSION, true);
    entry.view.setUint16(6, VERSION, true);
    entry.view.setUint16(8, UTF8_NAMES, true);
    entry.view.setUint16(12, time, true);
    entry.view.setUint16(14, day, true);
    entry.view.setUint32(16, crc, true);
    entry.view.setUint32(20, file.size, true);
    entry.view.setUint32(24, file.size, true);
    entry.view.setUint16(28, fileName.length, true);
    entry.view.setUint32(42, offset, true);

    parts.push(local.bytes, file);
    central.push(entry.bytes);
    offset += local.bytes.length + file.size;
  }

  const centralSize = central.reduce((sum, entry) => sum + entry.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, END_OF_CENTRAL_DIRECTORY, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  return new File([...parts, ...central, end], name, { type: 'application/zip' });
}

function header(fixedLength: number, fileName: Uint8Array) {
  const bytes = new Uint8Array(fixedLength + fileName.length);
  bytes.set(fileName, fixedLength);
  return { bytes, view: new DataView(bytes.buffer) };
}

async function fileCrc(file: File): Promise<number> {
  let crc = 0;
  const reader = file.stream().getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return crc;
    crc = crc32(value, crc);
  }
}

/** MS-DOS date and time in local time, as ZIP stores them. Times are rounded down to even seconds. */
function dosDateTime(date: Date) {
  const year = Math.min(Math.max(date.getFullYear(), 1980), 2107);
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    day: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}
