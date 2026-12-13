export interface Point {
  x: number;
  y: number;
}

/** Corners of a document in a photo, clockwise from top left. */
export type Quad = [topLeft: Point, topRight: Point, bottomRight: Point, bottomLeft: Point];

/** A 3 × 3 projective transform, row by row, with the last entry fixed at 1. */
export type Homography = [number, number, number, number, number, number, number, number, number];

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Whole-image quad, inset by `inset` (a fraction of each side). */
export function insetQuad(width: number, height: number, inset = 0): Quad {
  const [x0, y0, x1, y1] = [width * inset, height * inset, width * (1 - inset), height * (1 - inset)];
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}

export const scaleQuad = (quad: Quad, sx: number, sy = sx): Quad => quad.map((p) => ({ x: p.x * sx, y: p.y * sy })) as Quad;

/** Size of the flattened page: the longer of each pair of opposite edges. */
export function flatSize(quad: Quad): { width: number; height: number } {
  const [tl, tr, br, bl] = quad;
  return { width: Math.max(distance(tl, tr), distance(bl, br)), height: Math.max(distance(tl, bl), distance(tr, br)) };
}

/** True if the four corners form a convex shape in clockwise order (so the page can be flattened). */
export function isConvex(quad: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [a, b, c] = [quad[i], quad[(i + 1) % 4], quad[(i + 2) % 4]];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-9) return false;
    if (sign === 0) sign = Math.sign(cross);
    else if (Math.sign(cross) !== sign) return false;
  }
  return sign > 0; // clockwise in screen coordinates (y down)
}

/** The transform taking (0,0), (w,0), (w,h), (0,h) to the quad's corners. */
export function rectToQuad(width: number, height: number, quad: Quad): Homography {
  const from = [
    [0, 0],
    [width, 0],
    [width, height],
    [0, height],
  ];
  // Solve the 8 unknowns of H from four point pairs: x' = (ax + by + c) / (gx + hy + 1), likewise y'.
  const rows: number[][] = [];
  quad.forEach((to, i) => {
    const [x, y] = from[i];
    rows.push([x, y, 1, 0, 0, 0, -x * to.x, -y * to.x, to.x]);
    rows.push([0, 0, 0, x, y, 1, -x * to.y, -y * to.y, to.y]);
  });
  const [a, b, c, d, e, f, g, h] = solve(rows);
  return [a, b, c, d, e, f, g, h, 1];
}

export function project(m: Homography, x: number, y: number): Point {
  const w = m[6] * x + m[7] * y + m[8];
  return { x: (m[0] * x + m[1] * y + m[2]) / w, y: (m[3] * x + m[4] * y + m[5]) / w };
}

/** Gaussian elimination with partial pivoting on an n × (n + 1) augmented matrix. */
function solve(matrix: number[][]): number[] {
  const n = matrix.length;
  const m = matrix.map((row) => [...row]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    if (Math.abs(m[pivot][col]) < 1e-12) throw new Error('The corners do not form a page shape.');
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = m[r][col] / m[col][col];
      for (let k = col; k <= n; k++) m[r][k] -= factor * m[col][k];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}
