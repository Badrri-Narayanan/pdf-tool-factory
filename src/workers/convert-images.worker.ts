import { processEach } from '../core/batch';
import { convertImage, type ConvertedImage, type ConvertOptions } from '../core/convertImage';
import type { ImageInput } from '../core/image/prepare';
import { exposeJob } from './expose';

export interface ConvertImagesRequest {
  images: ImageInput[];
  options: ConvertOptions;
}

exposeJob<ConvertImagesRequest, ConvertedImage[]>(async ({ images, options }, onProgress) => {
  const results = await processEach(images, (image) => convertImage(image, options), onProgress);
  return { result: results, transfer: results.map((r) => r.bytes.buffer as ArrayBuffer) };
});
