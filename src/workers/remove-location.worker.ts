import { processEach } from '../core/batch';
import { removeLocation, type CleanedImage } from '../core/removeLocation';
import { exposeJob } from './expose';

export interface RemoveLocationRequest {
  files: File[];
}

exposeJob<RemoveLocationRequest, CleanedImage[]>(async ({ files }, onProgress) => {
  const results = await processEach(files, removeLocation, onProgress);
  // A buffer may only be listed once in a transfer list.
  return { result: results, transfer: [...new Set(results.map((r) => r.bytes.buffer as ArrayBuffer))] };
});
