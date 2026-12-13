export interface Signature {
  png: Uint8Array;
  width: number;
  height: number;
}

export const INK_COLORS = { black: '#111827', blue: '#1e3a8a' } as const;
export type InkColor = keyof typeof INK_COLORS;

/** Handwriting-style fonts that ship with common systems; no web font is downloaded. */
export const SIGNATURE_FONT = '"Segoe Script", "Snell Roundhand", "Apple Chancery", "Brush Script MT", "Dancing Script", cursive';

const PADDING = 8;
const ALPHA_THRESHOLD = 8;

/** Crops a transparent canvas to its ink plus a little padding, as a PNG. Returns null if nothing is drawn. */
export async function trimToInk(canvas: HTMLCanvasElement): Promise<Signature | null> {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width === 0 || canvas.height === 0) return null;
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > ALPHA_THRESHOLD) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right < 0) return null;
  left = Math.max(0, left - PADDING);
  top = Math.max(0, top - PADDING);
  right = Math.min(width - 1, right + PADDING);
  bottom = Math.min(height - 1, bottom + PADDING);

  const out = document.createElement('canvas');
  out.width = right - left + 1;
  out.height = bottom - top + 1;
  out.getContext('2d')!.drawImage(canvas, left, top, out.width, out.height, 0, 0, out.width, out.height);
  const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, 'image/png'));
  if (!blob) return null;
  return { png: new Uint8Array(await blob.arrayBuffer()), width: out.width, height: out.height };
}

/** Writes a name in a handwriting font on a transparent canvas, ready for trimToInk. */
export function typedSignatureCanvas(text: string, color: string, fontSize = 96): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = `${fontSize}px ${SIGNATURE_FONT}`;
  ctx.font = font;
  const width = Math.ceil(ctx.measureText(text).width) + fontSize;
  canvas.width = Math.max(1, Math.min(width, 4000));
  canvas.height = Math.ceil(fontSize * 1.8);
  ctx.font = font; // resizing the canvas resets its state
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, fontSize / 2, canvas.height / 2, canvas.width - fontSize);
  return canvas;
}
