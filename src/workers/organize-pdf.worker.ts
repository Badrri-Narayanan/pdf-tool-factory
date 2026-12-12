import { buildPdfs, type PageSpec } from '../core/pagePdfs';
import { exposeJob } from './expose';

export interface OrganizePdfRequest {
  file: File;
  /** One list of pages per output PDF. */
  outputs: PageSpec[][];
}

exposeJob<OrganizePdfRequest, Uint8Array[]>(async ({ file, outputs }, onProgress) => {
  const pdfs = await buildPdfs(new Uint8Array(await file.arrayBuffer()), outputs, onProgress);
  return { result: pdfs, transfer: pdfs.map((pdf) => pdf.buffer as ArrayBuffer) };
});
