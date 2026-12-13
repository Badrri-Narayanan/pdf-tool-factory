import { scanToPdf, type ScanOptions, type ScanPage, type ScanResult } from '../core/scan/scanToPdf';
import { exposeJob } from './expose';

export interface ScanToPdfRequest {
  pages: ScanPage[];
  options: ScanOptions;
}

exposeJob<ScanToPdfRequest, ScanResult>(async ({ pages, options }, onProgress) => {
  const result = await scanToPdf(pages, options, onProgress);
  return { result, transfer: [result.bytes.buffer as ArrayBuffer] };
});
