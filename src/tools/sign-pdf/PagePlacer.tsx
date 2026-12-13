import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Loader2, MoveDiagonal2, X } from 'lucide-react';
import { renderPage, type RenderedPage } from '../../lib/inspect';
import { clampPlacement, heightPerWidth, resizePlacement, type PlacedSignature } from '../../lib/placements';

const PREVIEW_EDGE = 1400;

interface Props {
  doc: PDFDocumentProxy;
  pageIndex: number;
  /** Placements on this page only. */
  placements: PlacedSignature[];
  signatureUrl?: string;
  /** Signature height ÷ width. */
  aspect: number;
  onChange(placement: PlacedSignature): void;
  onRemove(id: string): void;
  /** Called with the page's displayed width ÷ height once it is drawn. */
  onPageShape(ratio: number): void;
}

export function PagePlacer({ doc, pageIndex, placements, signatureUrl, aspect, onChange, onRemove, onPageShape }: Props) {
  const preview = usePagePreview(doc, pageIndex);
  const containerRef = useRef<HTMLDivElement>(null);
  const ratio = preview && preview !== 'error' ? preview.widthPt / preview.heightPt : 0;
  // While the next page draws, keep the last page's shape so the layout doesn't jump.
  const [lastRatio, setLastRatio] = useState(1 / Math.SQRT2);
  if (ratio && ratio !== lastRatio) setLastRatio(ratio);

  useEffect(() => {
    if (ratio) onPageShape(ratio);
  }, [ratio, onPageShape]);

  if (preview === 'error') return <p className="text-sm text-slate-600 dark:text-slate-400">This page can't be shown, but you can still sign the others.</p>;
  if (!preview)
    return (
      <div
        style={{ aspectRatio: lastRatio }}
        className="mx-auto flex max-w-2xl items-center justify-center gap-2 border border-slate-300 bg-slate-50 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
      >
        <Loader2 aria-hidden className="size-4 animate-spin" /> Drawing page {pageIndex + 1}…
      </div>
    );

  return (
    <div ref={containerRef} className="relative mx-auto max-w-2xl select-none overflow-hidden border border-slate-300 bg-white shadow-sm dark:border-slate-700">
      <img src={preview.url} alt={`Page ${pageIndex + 1}`} className="block w-full" draggable={false} />
      {placements.map((placement, i) => (
        <PlacementBox
          key={placement.id}
          number={i + 1}
          placement={placement}
          aspect={aspect}
          signatureUrl={signatureUrl}
          containerRef={containerRef}
          onChange={(next) => onChange(clampPlacement(next, aspect))}
          onRemove={() => onRemove(placement.id)}
        />
      ))}
    </div>
  );
}

interface BoxProps {
  number: number;
  placement: PlacedSignature;
  aspect: number;
  signatureUrl?: string;
  containerRef: RefObject<HTMLDivElement | null>;
  onChange(placement: PlacedSignature): void;
  onRemove(): void;
}

const STEP = 0.01;
const BIG_STEP = 0.05;

function PlacementBox({ number, placement, aspect, signatureUrl, containerRef, onChange, onRemove }: BoxProps) {
  const drag = useRef<{ mode: 'move' | 'resize'; startX: number; startY: number; start: PlacedSignature } | null>(null);

  const begin = (mode: 'move' | 'resize', event: PointerEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { mode, startX: event.clientX, startY: event.clientY, start: placement };
  };

  const move = (event: PointerEvent<HTMLElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!drag.current || !rect) return;
    const { mode, startX, startY, start } = drag.current;
    const dx = (event.clientX - startX) / rect.width;
    const dy = (event.clientY - startY) / rect.height;
    onChange(mode === 'move' ? { ...start, x: start.x + dx, y: start.y + dy } : resizePlacement(start, start.width + dx, aspect));
  };

  const end = () => {
    drag.current = null;
  };

  const keyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      onRemove();
      return;
    }
    const step = event.shiftKey ? BIG_STEP : STEP;
    const { x, y, width } = placement;
    const moves: Record<string, () => PlacedSignature> = {
      ArrowLeft: () => ({ ...placement, x: x - step }),
      ArrowRight: () => ({ ...placement, x: x + step }),
      ArrowUp: () => ({ ...placement, y: y - step }),
      ArrowDown: () => ({ ...placement, y: y + step }),
      '+': () => resizePlacement(placement, width + step, aspect),
      '=': () => resizePlacement(placement, width + step, aspect),
      '-': () => resizePlacement(placement, width - step, aspect),
    };
    const action = moves[event.key];
    if (!action) return;
    event.preventDefault();
    onChange(action());
  };

  return (
    <div
      className="absolute"
      style={{
        left: `${placement.x * 100}%`,
        top: `${placement.y * 100}%`,
        width: `${placement.width * 100}%`,
        height: `${placement.width * heightPerWidth(placement, aspect) * 100}%`,
      }}
    >
      <button
        type="button"
        aria-label={`Signature ${number}. Drag, or use the arrow keys to move it and plus or minus to resize it.`}
        onPointerDown={(e) => begin('move', e)}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onKeyDown={keyDown}
        className="block size-full cursor-move touch-none rounded border-2 border-dashed border-blue-500 bg-blue-500/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
      >
        {signatureUrl ? (
          <img src={signatureUrl} alt="" draggable={false} className="pointer-events-none size-full object-contain" />
        ) : (
          <span className="text-xs text-blue-700">Signature</span>
        )}
      </button>
      <button
        type="button"
        aria-label={`Remove signature ${number}`}
        onClick={onRemove}
        className="absolute -left-3 -top-3 flex size-8 items-center justify-center rounded-full bg-white text-slate-700 shadow ring-1 ring-slate-300 hover:text-red-600"
      >
        <X aria-hidden className="size-4" />
      </button>
      <span
        aria-hidden
        onPointerDown={(e) => begin('resize', e)}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        className="absolute -bottom-3 -right-3 flex size-8 cursor-nwse-resize touch-none items-center justify-center rounded-full bg-blue-600 text-white shadow"
      >
        <MoveDiagonal2 className="size-4" />
      </span>
    </div>
  );
}

/** Draws one page large enough to place a signature precisely. */
function usePagePreview(doc: PDFDocumentProxy, pageIndex: number): RenderedPage | 'error' | null {
  const [preview, setPreview] = useState<{ key: string; page: RenderedPage | 'error' } | null>(null);
  const key = `${pageIndex}`;

  useEffect(() => {
    let cancelled = false;
    let url: string | undefined;
    renderPage(doc, pageIndex + 1, PREVIEW_EDGE).then(
      (page) => {
        url = page.url;
        if (cancelled) URL.revokeObjectURL(url);
        else setPreview({ key: `${pageIndex}`, page });
      },
      () => {
        if (!cancelled) setPreview({ key: `${pageIndex}`, page: 'error' });
      },
    );
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [doc, pageIndex]);

  return preview?.key === key ? preview.page : null;
}
