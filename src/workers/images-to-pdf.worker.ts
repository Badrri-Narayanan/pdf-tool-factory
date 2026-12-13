import { compressPdfToSize } from '../core/compressPdf';
import { imagesToPdf, type ImageInput, type ImagesToPdfOptions } from '../core/imagesToPdf';
import { exposeJob } from './expose';

export interface ImagesToPdfRequest {
  images: ImageInput[];
  options: ImagesToPdfOptions;
  /** Shrink the PDF to fit this many bytes, if set. */
  maxBytes?: number | null;
}

export interface ImagesToPdfResult {
  bytes: Uint8Array;
  /** With a size limit: whether the PDF fits it. */
  fits?: boolean;
}

const BUILD_SHARE_WITH_LIMIT = 0.6;

exposeJob<ImagesToPdfRequest, ImagesToPdfResult>(async ({ images, options, maxBytes }, onProgress) => {
  const share = maxBytes ? BUILD_SHARE_WITH_LIMIT : 1;
  const bytes = await imagesToPdf(images, options, (v) => onProgress(v * share));
  const result: ImagesToPdfResult = maxBytes
    ? await compressPdfToSize(bytes, maxBytes, (v) => onProgress(share + v * (1 - share))).then(({ bytes, fits }) => ({ bytes, fits }))
    : { bytes };
  return { result, transfer: [result.bytes.buffer as ArrayBuffer] };
});
