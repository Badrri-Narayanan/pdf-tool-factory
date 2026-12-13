import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { flatSize, insetQuad, isConvex, project, rectToQuad, scaleQuad, type Quad } from './geometry';
import { detectDocument } from './detect';
import { applyFilter, warp, type Pixels } from './pixels';

const TILTED: Quad = [
  { x: 60, y: 40 },
  { x: 330, y: 70 },
  { x: 300, y: 460 },
  { x: 40, y: 420 },
];

/** A dark table with a white sheet at `quad`, and a black square near the sheet's top-left corner. */
function photo(quad: Quad, width = 400, height = 500): Pixels {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#3a3029';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#f4f1ea';
  ctx.beginPath();
  quad.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.fill();
  const m = rectToQuad(1, 1, quad);
  const corner = [project(m, 0.1, 0.1), project(m, 0.3, 0.1), project(m, 0.3, 0.25), project(m, 0.1, 0.25)];
  ctx.fillStyle = '#111';
  ctx.beginPath();
  corner.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.fill();
  return ctx.getImageData(0, 0, width, height);
}

const at = (p: Pixels, fx: number, fy: number) => p.data[(Math.floor(fy * p.height) * p.width + Math.floor(fx * p.width)) * 4];

describe('geometry', () => {
  it('maps the rectangle corners onto the quad', () => {
    const m = rectToQuad(200, 300, TILTED);
    const corners = [project(m, 0, 0), project(m, 200, 0), project(m, 200, 300), project(m, 0, 300)];
    corners.forEach((p, i) => {
      expect(p.x).toBeCloseTo(TILTED[i].x, 6);
      expect(p.y).toBeCloseTo(TILTED[i].y, 6);
    });
  });

  it('accepts clockwise convex corners only', () => {
    expect(isConvex(TILTED)).toBe(true);
    expect(isConvex([TILTED[0], TILTED[3], TILTED[2], TILTED[1]])).toBe(false); // anticlockwise
    expect(isConvex([TILTED[0], TILTED[2], TILTED[1], TILTED[3]])).toBe(false); // crossed
  });

  it('sizes the flat page from the longer edges', () => {
    expect(flatSize(insetQuad(100, 50))).toEqual({ width: 100, height: 50 });
  });
});

describe('warp', () => {
  it('straightens the sheet so the mark lands top left', () => {
    const flat = warp(photo(TILTED), TILTED, 1000);
    expect(flat.width).toBeGreaterThan(250);
    expect(flat.height).toBeGreaterThan(flat.width);
    expect(at(flat, 0.2, 0.17)).toBeLessThan(60); // the black mark
    expect(at(flat, 0.7, 0.7)).toBeGreaterThan(220); // white paper
    expect(at(flat, 0.02, 0.6)).toBeGreaterThan(200); // no table left at the edges
  });

  it('keeps the longer edge within the limit', () => {
    const flat = warp(photo(TILTED), TILTED, 120);
    expect(Math.max(flat.width, flat.height)).toBe(120);
  });
});

describe('detectDocument', () => {
  it('finds the corners of a light sheet on a dark table', () => {
    const quad = detectDocument(photo(TILTED));
    quad.forEach((p, i) => {
      expect(Math.abs(p.x - TILTED[i].x)).toBeLessThan(6);
      expect(Math.abs(p.y - TILTED[i].y)).toBeLessThan(6);
    });
  });

  it('falls back to most of the photo when no sheet stands out', () => {
    const blank = new OffscreenCanvas(200, 100).getContext('2d')!;
    blank.fillStyle = '#888';
    blank.fillRect(0, 0, 200, 100);
    expect(detectDocument(blank.getImageData(0, 0, 200, 100))).toEqual(insetQuad(200, 100, 0.05));
  });
});

describe('applyFilter', () => {
  /** A page lit from one side (grey to white) with dark strokes on both halves. */
  function unevenPage(): Pixels {
    const ctx = new OffscreenCanvas(300, 200).getContext('2d')!;
    const light = ctx.createLinearGradient(0, 0, 300, 0);
    light.addColorStop(0, '#8a8a8a');
    light.addColorStop(1, '#f8f8f8');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 300, 200);
    ctx.fillStyle = '#404040';
    ctx.fillRect(30, 90, 40, 6);
    ctx.fillStyle = '#707070';
    ctx.fillRect(220, 90, 40, 6);
    return ctx.getImageData(0, 0, 300, 200);
  }

  it('document: whitens the paper and blackens the text, even in shadow', () => {
    const out = applyFilter(unevenPage(), 'document');
    expect(at(out, 0.05, 0.2)).toBe(255); // shadowed paper becomes white
    expect(at(out, 0.15, 0.465)).toBe(0); // text in the shadow
    expect(at(out, 0.8, 0.465)).toBe(0); // faint text in the light
  });

  it('grey: no colour, with full contrast', () => {
    const page = unevenPage();
    page.data[0] = 255; // a red-ish pixel must turn grey
    const out = applyFilter(page, 'grey');
    expect(out.data[0]).toBe(out.data[1]);
    expect(at(out, 0.99, 0.2)).toBe(255);
  });
});

describe('scanToPdf', () => {
  async function photoFile(quad: Quad, name = 'page.jpg') {
    const p = photo(quad);
    const canvas = new OffscreenCanvas(p.width, p.height);
    canvas.getContext('2d')!.putImageData(new ImageData(p.data as Uint8ClampedArray<ArrayBuffer>, p.width, p.height), 0, 0);
    return new File([await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })], name, { type: 'image/jpeg' });
  }
  const corners = scaleQuad(TILTED, 1 / 400, 1 / 500);

  it('makes one A4 page per photo and reports progress', async () => {
    const { scanToPdf } = await import('./scanToPdf');
    const seen: number[] = [];
    const file = await photoFile(TILTED);
    const { bytes, fits } = await scanToPdf(
      [{ file, corners }, { file, corners }],
      { filter: 'document', pageSize: 'a4', maxBytes: null },
      (v) => seen.push(v),
    );
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getPage(0).getSize()).toEqual({ width: 595.28, height: 841.89 });
    expect(fits).toBeUndefined();
    expect(seen.at(-1)).toBe(1);
  });

  it('can fit a size limit', async () => {
    const { scanToPdf } = await import('./scanToPdf');
    const file = await photoFile(TILTED);
    const { bytes, fits } = await scanToPdf([{ file, corners }], { filter: 'colour', pageSize: 'fit', maxBytes: 40_000 });
    expect(fits).toBe(true);
    expect(bytes.length).toBeLessThanOrEqual(40_000);
  });

  it('marks the photo that could not be read', async () => {
    const { scanToPdf } = await import('./scanToPdf');
    const good = await photoFile(TILTED);
    const bad = new File([new TextEncoder().encode('not a photo')], 'bad.jpg', { type: 'image/jpeg' });
    await expect(scanToPdf([{ file: good, corners }, { file: bad, corners }], { filter: 'grey', pageSize: 'a4', maxBytes: null })).rejects.toMatchObject({ fileIndex: 1 });
  });

  it('rejects corners that cross over', async () => {
    const { scanToPdf } = await import('./scanToPdf');
    const crossed: Quad = [corners[0], corners[2], corners[1], corners[3]];
    await expect(scanToPdf([{ file: await photoFile(TILTED), corners: crossed }], { filter: 'grey', pageSize: 'a4', maxBytes: null })).rejects.toMatchObject({ fileIndex: 0 });
  });
});
