import type { PDFPage } from 'pdf-lib';

/** A page as it is displayed: its crop box, its rotation, and its on-screen width and height in points. */
export interface DisplayFrame {
  box: { x: number; y: number; width: number; height: number };
  rotation: 0 | 90 | 180 | 270;
  width: number;
  height: number;
}

export function displayFrame(page: PDFPage): DisplayFrame {
  const box = page.getCropBox();
  const rotation = (((page.getRotation().angle % 360) + 360) % 360) as DisplayFrame['rotation'];
  const sideways = rotation === 90 || rotation === 270;
  return { box, rotation, width: sideways ? box.height : box.width, height: sideways ? box.width : box.height };
}

/**
 * Maps a point on the displayed page (origin top-left, y down, in points) into PDF user space.
 * Anything drawn there should also be rotated by `frame.rotation` (anticlockwise) to appear upright.
 */
export function toPdfPoint(frame: DisplayFrame, dx: number, dy: number): [number, number] {
  const { box } = frame;
  switch (frame.rotation) {
    case 0:
      return [box.x + dx, box.y + box.height - dy];
    case 90:
      return [box.x + dy, box.y + dx];
    case 180:
      return [box.x + box.width - dx, box.y + dy];
    case 270:
      return [box.x + box.width - dy, box.y + box.height - dx];
  }
}
