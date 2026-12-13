import { ToolError } from './errors';
import { ghostscriptCompress } from './ghostscript';
import { recompressImages, type RecompressSettings } from './recompressImages';

export type CompressionLevel = 'light' | 'medium' | 'maximum';

export interface CompressOptions {
  onProgress?: (value: number) => void;
  /** App root URL (the page's document.baseURI); required for 'maximum'. */
  ghostscriptBaseUrl?: string;
}

export interface CompressResult {
  bytes: Uint8Array;
  originalSize: number;
  compressedSize: number;
  usedOriginal: boolean;
  /** Only for compressPdfToSize: whether the result is within the size limit. */
  fits?: boolean;
}

const IMAGE_SETTINGS: Record<Exclude<CompressionLevel, 'maximum'>, RecompressSettings> = {
  light: { quality: 0.8, dpi: 200 },
  medium: { quality: 0.6, dpi: 120 },
};

export async function compressPdf(
  pdf: Uint8Array,
  level: CompressionLevel,
  options: CompressOptions = {},
): Promise<CompressResult> {
  const onProgress = options.onProgress ?? (() => {});
  let output: Uint8Array;
  if (level === 'maximum') {
    if (!options.ghostscriptBaseUrl) {
      throw new ToolError('ENGINE_LOAD_FAILED', 'No location was given for the compression engine.');
    }
    output = await ghostscriptCompress(pdf, options.ghostscriptBaseUrl, onProgress);
  } else {
    output = await recompressImages(pdf, IMAGE_SETTINGS[level], onProgress);
  }
  return pickSmaller(pdf, output);
}

/**
 * Image settings from gentlest to harshest. Light and Medium are steps 1 and 3. Later steps go well
 * past Medium, so a size limit can still be met at the cost of visibly softer images.
 */
export const SIZE_STEPS: readonly RecompressSettings[] = [
  { quality: 0.85, dpi: 220 },
  IMAGE_SETTINGS.light,
  { quality: 0.7, dpi: 150 },
  IMAGE_SETTINGS.medium,
  { quality: 0.5, dpi: 100 },
  { quality: 0.45, dpi: 85 },
  { quality: 0.4, dpi: 72 },
  { quality: 0.35, dpi: 60 },
  { quality: 0.3, dpi: 50 },
];

/**
 * Finds the gentlest step whose result fits in `targetBytes`. Output shrinks as the steps get harsher,
 * so the harshest step is tried first (if even that is too big, nothing will fit) and then a binary
 * search narrows down the rest: about five passes over the file instead of nine.
 * When nothing fits, the smallest result is returned with `fits: false`.
 */
export async function compressPdfToSize(
  pdf: Uint8Array,
  targetBytes: number,
  onProgress: (value: number) => void = () => {},
  steps: readonly RecompressSettings[] = SIZE_STEPS,
): Promise<CompressResult> {
  if (pdf.length <= targetBytes) return { ...pickSmaller(pdf, pdf), fits: true };

  const maxPasses = 1 + Math.ceil(Math.log2(steps.length));
  let passes = 0;
  const results = new Map<number, Uint8Array>();
  const attempt = async (index: number) => {
    const base = passes++;
    const output = await recompressImages(pdf, steps[index], (value) => onProgress(Math.min(1, (base + value) / maxPasses)));
    results.set(index, output);
    return output.length <= targetBytes;
  };

  const last = steps.length - 1;
  if (!(await attempt(last))) {
    onProgress(1);
    return { ...pickSmaller(pdf, results.get(last)!), fits: false };
  }
  let low = 0;
  let high = last; // the gentlest step known to fit
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (await attempt(middle)) high = middle;
    else low = middle + 1;
  }
  onProgress(1);
  return { ...pickSmaller(pdf, results.get(high)!), fits: true };
}

function pickSmaller(original: Uint8Array, output: Uint8Array): CompressResult {
  if (output.length >= original.length) {
    return { bytes: original, originalSize: original.length, compressedSize: original.length, usedOriginal: true };
  }
  return { bytes: output, originalSize: original.length, compressedSize: output.length, usedOriginal: false };
}
