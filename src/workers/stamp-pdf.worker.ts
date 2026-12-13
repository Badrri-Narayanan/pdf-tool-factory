import { stampPdf, type StampOptions } from '../core/stampPdf';
import { exposeJob } from './expose';

export interface StampPdfRequest {
  file: File;
  options: StampOptions;
}

exposeJob<StampPdfRequest, Uint8Array>(async ({ file, options }, onProgress) => {
  const pdf = await stampPdf(new Uint8Array(await file.arrayBuffer()), options, onProgress);
  return { result: pdf, transfer: [pdf.buffer as ArrayBuffer] };
});
