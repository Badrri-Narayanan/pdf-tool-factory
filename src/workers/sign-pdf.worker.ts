import { signPdf, type Placement } from '../core/signPdf';
import { exposeJob } from './expose';

export interface SignPdfRequest {
  file: File;
  signaturePng: Uint8Array;
  placements: Placement[];
}

exposeJob<SignPdfRequest, Uint8Array>(async ({ file, signaturePng, placements }, onProgress) => {
  const pdf = await signPdf(new Uint8Array(await file.arrayBuffer()), signaturePng, placements, onProgress);
  return { result: pdf, transfer: [pdf.buffer as ArrayBuffer] };
});
