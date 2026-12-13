import type { Placement } from '../core/signPdf';

export interface PlacedSignature extends Placement {
  id: string;
  /** Displayed page width ÷ height, so the box keeps the signature's shape on this page. */
  pageRatio: number;
}

export const MIN_WIDTH = 0.05;
const START_WIDTH = 0.3;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Box height as a fraction of the page height, for each unit of width. */
export const heightPerWidth = (placement: Pick<PlacedSignature, 'pageRatio'>, aspect: number) => aspect * placement.pageRatio;

/** Keeps a placement inside its page, shrinking it only if it can't fit at all. */
export function clampPlacement(placement: PlacedSignature, aspect: number): PlacedSignature {
  const perWidth = heightPerWidth(placement, aspect);
  const width = clamp(placement.width, Math.min(MIN_WIDTH, 1 / perWidth), Math.min(1, 1 / perWidth));
  return { ...placement, width, x: clamp(placement.x, 0, 1 - width), y: clamp(placement.y, 0, 1 - width * perWidth) };
}

/** Changes the width while the top-left corner stays put, stopping at the page edges. */
export function resizePlacement(placement: PlacedSignature, width: number, aspect: number): PlacedSignature {
  const max = Math.min(1 - placement.x, (1 - placement.y) / heightPerWidth(placement, aspect));
  return { ...placement, width: clamp(width, MIN_WIDTH, Math.max(MIN_WIDTH, max)) };
}

export function centredPlacement(id: string, page: number, pageRatio: number, aspect: number): PlacedSignature {
  const placement = { id, page, pageRatio, x: 0, y: 0, width: START_WIDTH };
  const sized = clampPlacement(placement, aspect);
  const height = sized.width * heightPerWidth(sized, aspect);
  return { ...sized, x: (1 - sized.width) / 2, y: (1 - height) / 2 };
}
