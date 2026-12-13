import { flatSize, project, rectToQuad, type Quad } from './geometry';

/** RGBA pixels, like ImageData but constructible anywhere. */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export type ScanFilter = 'document' | 'grey' | 'colour';

export const createPixels = (width: number, height: number): Pixels => ({ data: new Uint8ClampedArray(width * height * 4), width, height });

const luminance = (data: Uint8ClampedArray, i: number) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];

/**
 * Flattens the quad of `source` into an upright rectangle, as if the page had been photographed straight on.
 * The longer edge of the result is at most `maxEdge` pixels.
 */
export function warp(source: Pixels, quad: Quad, maxEdge: number): Pixels {
  const size = flatSize(quad);
  const scale = Math.min(1, maxEdge / Math.max(size.width, size.height));
  const width = Math.max(1, Math.round(size.width * scale));
  const height = Math.max(1, Math.round(size.height * scale));
  const m = rectToQuad(width, height, quad);
  const out = createPixels(width, height);
  const { data: src, width: sw, height: sh } = source;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = project(m, x + 0.5, y + 0.5);
      // Bilinear sample, clamped to the photo's edges.
      const fx = Math.min(Math.max(p.x - 0.5, 0), sw - 1);
      const fy = Math.min(Math.max(p.y - 0.5, 0), sh - 1);
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = Math.min(x0 + 1, sw - 1);
      const y1 = Math.min(y0 + 1, sh - 1);
      const [dx, dy] = [fx - x0, fy - y0];
      const o = (y * width + x) * 4;
      for (let c = 0; c < 4; c++) {
        const top = src[(y0 * sw + x0) * 4 + c] * (1 - dx) + src[(y0 * sw + x1) * 4 + c] * dx;
        const bottom = src[(y1 * sw + x0) * 4 + c] * (1 - dx) + src[(y1 * sw + x1) * 4 + c] * dx;
        out.data[o + c] = top * (1 - dy) + bottom * dy;
      }
    }
  }
  return out;
}

/** Brightness below which `low` of the pixels fall, and above which `1 - high` fall. */
function percentiles(pixels: Pixels, low: number, high: number): [number, number] {
  const histogram = new Uint32Array(256);
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) histogram[Math.round(luminance(data, i))]++;
  const total = pixels.width * pixels.height;
  let [lo, hi, seen] = [0, 255, 0];
  for (let v = 0; v < 256; v++) {
    seen += histogram[v];
    if (seen <= total * low) lo = v;
    if (seen < total * high) hi = v;
  }
  return [lo, Math.max(hi, lo + 1)];
}

/** Applies the scan look in place: crisp black-and-white text, clean greys, or colour with a whiter page. */
export function applyFilter(pixels: Pixels, filter: ScanFilter): Pixels {
  if (filter === 'document') return threshold(pixels);
  const [lo, hi] = percentiles(pixels, 0.01, 0.95);
  const stretch = (v: number) => ((v - lo) * 255) / (hi - lo);
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) {
    if (filter === 'grey') {
      data[i] = data[i + 1] = data[i + 2] = stretch(luminance(data, i));
    } else {
      data[i] = stretch(data[i]);
      data[i + 1] = stretch(data[i + 1]);
      data[i + 2] = stretch(data[i + 2]);
    }
    data[i + 3] = 255;
  }
  return pixels;
}

/**
 * Adaptive threshold (Bradley–Roth): a pixel turns black when it is noticeably darker than its
 * neighbourhood, so text stays sharp even when the photo is unevenly lit.
 */
function threshold(pixels: Pixels): Pixels {
  const { data, width, height } = pixels;
  const integral = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += luminance(data, (y * width + x) * 4);
      integral[(y + 1) * (width + 1) + x + 1] = integral[y * (width + 1) + x + 1] + row;
    }
  }
  const half = Math.max(7, Math.round(Math.max(width, height) / 32));
  const darker = 0.15;
  for (let y = 0; y < height; y++) {
    const [y0, y1] = [Math.max(0, y - half), Math.min(height, y + half + 1)];
    for (let x = 0; x < width; x++) {
      const [x0, x1] = [Math.max(0, x - half), Math.min(width, x + half + 1)];
      const sum = integral[y1 * (width + 1) + x1] - integral[y0 * (width + 1) + x1] - integral[y1 * (width + 1) + x0] + integral[y0 * (width + 1) + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      const i = (y * width + x) * 4;
      const value = luminance(data, i) < mean * (1 - darker) ? 0 : 255;
      data[i] = data[i + 1] = data[i + 2] = value;
      data[i + 3] = 255;
    }
  }
  return pixels;
}
