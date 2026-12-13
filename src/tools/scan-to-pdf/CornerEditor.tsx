import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { isConvex, type Point, type Quad } from '../../core/scan/geometry';

const NAMES = ['top left', 'top right', 'bottom right', 'bottom left'] as const;
const STEP = 0.005;
const BIG_STEP = 0.03;

interface Props {
  photoUrl: string;
  /** Width ÷ height of the photo. */
  aspect: number;
  corners: Quad;
  onChange(corners: Quad): void;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** The photo with the page outline on top; drag the four corner handles onto the page's corners. */
export function CornerEditor({ photoUrl, aspect, corners, onChange }: Props) {
  const frameRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<number | null>(null);

  const moveTo = (index: number, point: Point) => {
    onChange(corners.map((c, i) => (i === index ? { x: clamp(point.x), y: clamp(point.y) } : c)) as Quad);
  };

  const begin = (index: number, event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = index;
  };

  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (dragging.current === null || !rect) return;
    moveTo(dragging.current, { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height });
  };

  const end = () => {
    dragging.current = null;
  };

  const keyDown = (index: number, event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.shiftKey ? BIG_STEP : STEP;
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const d = delta[event.key];
    if (!d) return;
    event.preventDefault();
    moveTo(index, { x: corners[index].x + d[0], y: corners[index].y + d[1] });
  };

  const outline = corners.map((c) => `${c.x * 100},${c.y * 100}`).join(' ');
  const valid = isConvex(corners);

  return (
    <div className="space-y-2">
      <div
        ref={frameRef}
        className="relative mx-auto touch-none select-none"
        style={{ aspectRatio: aspect, width: `min(100%, calc(65vh * ${aspect}))` }}
      >
        <img src={photoUrl} alt="Photo of the page" draggable={false} className="block size-full rounded-lg" />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="pointer-events-none absolute inset-0 size-full">
          <polygon
            points={outline}
            vectorEffect="non-scaling-stroke"
            strokeWidth={2}
            className={valid ? 'fill-blue-500/15 stroke-blue-500' : 'fill-red-500/15 stroke-red-500'}
          />
        </svg>
        {corners.map((c, i) => (
          <button
            key={NAMES[i]}
            type="button"
            aria-label={`Move the ${NAMES[i]} corner. Drag, or use the arrow keys.`}
            onPointerDown={(e) => begin(i, e)}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onKeyDown={(e) => keyDown(i, e)}
            style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%` }}
            className="absolute size-11 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none rounded-full border-4 border-white bg-blue-600/70 shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          />
        ))}
      </div>
      {!valid && <p className="text-sm text-red-600 dark:text-red-400">The corners cross over. Drag each one onto its own corner of the page.</p>}
    </div>
  );
}
