import { describe, expect, it } from 'vitest';
import { centredPlacement, clampPlacement, heightPerWidth, resizePlacement, type PlacedSignature } from './placements';

// A portrait page (width ÷ height = 0.75) and a signature twice as wide as tall.
const ratio = 0.75;
const aspect = 0.5;
const base: PlacedSignature = { id: 'a', page: 0, pageRatio: ratio, x: 0.2, y: 0.2, width: 0.3 };

describe('placements', () => {
  it('starts centred on the page', () => {
    const p = centredPlacement('a', 2, ratio, aspect);
    const height = p.width * heightPerWidth(p, aspect);
    expect(p.page).toBe(2);
    expect(p.x + p.width / 2).toBeCloseTo(0.5);
    expect(p.y + height / 2).toBeCloseTo(0.5);
  });

  it('keeps a moved placement inside the page', () => {
    expect(clampPlacement({ ...base, x: -0.5, y: 2 }, aspect)).toMatchObject({ x: 0, y: 1 - 0.3 * aspect * ratio });
    expect(clampPlacement({ ...base, x: 0.9 }, aspect).x).toBeCloseTo(0.7);
  });

  it('shrinks a placement that is taller than the page', () => {
    // A very tall signature on a wide page: height per width = 4 × 2 = 8, so at most 1/8 wide.
    const tall = clampPlacement({ ...base, pageRatio: 2, width: 0.5 }, 4);
    expect(tall.width).toBeCloseTo(1 / 8);
    expect(tall.y).toBe(0);
  });

  it('resizes from the top-left corner and stops at the page edge', () => {
    expect(resizePlacement(base, 0.4, aspect).width).toBeCloseTo(0.4);
    expect(resizePlacement(base, 2, aspect).width).toBeCloseTo(0.8);
    expect(resizePlacement(base, 0, aspect).width).toBeCloseTo(0.05);
  });
});
