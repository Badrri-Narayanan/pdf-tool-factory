/** A strict reader for the stored (uncompressed) ZIPs zipFiles() writes. Plain byte work, for unit and e2e tests. */

export interface ZipEntry {
  name: string;
  bytes: Uint8Array;
  crc: number;
  flags: number;
  method: number;
}

export function readZip(zip: Uint8Array): ZipEntry[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.length - 22;
  if (view.getUint32(end, true) !== 0x06054b50) throw new Error('No end-of-central-directory record.');
  const count = view.getUint16(end + 10, true);
  const centralSize = view.getUint32(end + 12, true);
  let at = view.getUint32(end + 16, true);
  if (at + centralSize !== end) throw new Error('Central directory does not end where the end record starts.');

  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error(`Bad central header ${i}.`);
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = decoder.decode(zip.subarray(at + 46, at + 46 + nameLength));

    if (view.getUint32(local, true) !== 0x04034b50) throw new Error(`Bad local header for ${name}.`);
    if (view.getUint32(local + 14, true) !== crc) throw new Error(`Local and central CRC differ for ${name}.`);
    const localNameLength = view.getUint16(local + 26, true);
    const data = local + 30 + localNameLength + view.getUint16(local + 28, true);
    if (decoder.decode(zip.subarray(local + 30, local + 30 + localNameLength)) !== name) throw new Error(`Name mismatch for ${name}.`);

    entries.push({ name, bytes: zip.slice(data, data + size), crc, flags, method });
    at += 46 + nameLength;
  }
  return entries;
}
