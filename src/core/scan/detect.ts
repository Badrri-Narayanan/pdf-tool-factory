import { insetQuad, isConvex, type Quad } from './geometry';
import type { Pixels } from './pixels';

/** Below this share of the photo, a bright region is taken to be noise rather than the page. */
const MIN_AREA = 0.15;
const FALLBACK_INSET = 0.05;

/**
 * Finds the corners of a sheet of paper that is lighter than what it lies on.
 * Pass a small copy of the photo (a few hundred pixels across); corners come back in its coordinates.
 * If no page stands out, returns a rectangle slightly inside the photo's edges.
 */
export function detectDocument(pixels: Pixels): Quad {
  const { data, width, height } = pixels;
  const grey = new Uint8Array(width * height);
  for (let i = 0; i < grey.length; i++) grey[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  const bright = otsu(grey);
  const fallback = insetQuad(width, height, FALLBACK_INSET);
  if (bright < 0) return fallback;

  // The largest connected bright region, grown from the centre outwards, is taken to be the page.
  const mask = new Uint8Array(width * height);
  let best: number[] = [];
  for (const seed of seeds(width, height)) {
    if (grey[seed] <= bright || mask[seed]) continue;
    const region = flood(grey, mask, width, height, seed, bright);
    if (region.length > best.length) best = region;
  }
  const area = best.length / (width * height);
  if (area < MIN_AREA) return fallback;

  // Corners are the region's extreme points along the two diagonals.
  let [tl, tr, br, bl] = [best[0], best[0], best[0], best[0]];
  const score = (i: number, sx: number, sy: number) => sx * (i % width) + sy * Math.floor(i / width);
  for (const i of best) {
    if (score(i, -1, -1) > score(tl, -1, -1)) tl = i;
    if (score(i, 1, -1) > score(tr, 1, -1)) tr = i;
    if (score(i, 1, 1) > score(br, 1, 1)) br = i;
    if (score(i, -1, 1) > score(bl, -1, 1)) bl = i;
  }
  const point = (i: number) => ({ x: (i % width) + 0.5, y: Math.floor(i / width) + 0.5 });
  const quad: Quad = [point(tl), point(tr), point(br), point(bl)];
  return isConvex(quad) ? quad : fallback;
}

/** Otsu's threshold, or -1 if the picture is all one brightness. */
function otsu(grey: Uint8Array): number {
  const histogram = new Uint32Array(256);
  for (const v of grey) histogram[v]++;
  const total = grey.length;
  let sumAll = 0;
  for (let v = 0; v < 256; v++) sumAll += v * histogram[v];
  let [sumBelow, countBelow, bestVariance, best] = [0, 0, 0, -1];
  for (let t = 0; t < 256; t++) {
    countBelow += histogram[t];
    if (countBelow === 0 || countBelow === total) continue;
    sumBelow += t * histogram[t];
    const meanBelow = sumBelow / countBelow;
    const meanAbove = (sumAll - sumBelow) / (total - countBelow);
    const variance = countBelow * (total - countBelow) * (meanBelow - meanAbove) ** 2;
    if (variance > bestVariance) [bestVariance, best] = [variance, t];
  }
  return best;
}

/** Starting points in a grid, centre first, since the page is usually in the middle. */
function seeds(width: number, height: number): number[] {
  const points: { i: number; d: number }[] = [];
  for (let gy = 1; gy < 8; gy++) {
    for (let gx = 1; gx < 8; gx++) {
      const [x, y] = [Math.floor((gx * width) / 8), Math.floor((gy * height) / 8)];
      points.push({ i: y * width + x, d: Math.hypot(gx - 4, gy - 4) });
    }
  }
  return points.sort((a, b) => a.d - b.d).map((p) => p.i);
}

function flood(grey: Uint8Array, mask: Uint8Array, width: number, height: number, seed: number, bright: number): number[] {
  const region: number[] = [];
  const stack = [seed];
  mask[seed] = 1;
  while (stack.length) {
    const i = stack.pop()!;
    region.push(i);
    const [x, y] = [i % width, Math.floor(i / width)];
    for (const n of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, y > 0 ? i - width : -1, y < height - 1 ? i + width : -1]) {
      if (n >= 0 && !mask[n] && grey[n] > bright) {
        mask[n] = 1;
        stack.push(n);
      }
    }
  }
  return region;
}
