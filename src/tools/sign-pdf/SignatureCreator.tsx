import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { OptionGroup } from '../../components/OptionGroup';
import { INK_COLORS, SIGNATURE_FONT, trimToInk, typedSignatureCanvas, type InkColor, type Signature } from '../../lib/signature';

type Style = 'draw' | 'type';

const STYLE_OPTIONS: { value: Style; label: string; description: string }[] = [
  { value: 'draw', label: 'Draw', description: 'With your finger, pen or mouse' },
  { value: 'type', label: 'Type', description: 'Your name in a handwriting style' },
];

const INK_OPTIONS: { value: InkColor; label: string }[] = [
  { value: 'black', label: 'Black' },
  { value: 'blue', label: 'Blue' },
];

const PAD_HEIGHT = 180;

interface Props {
  onChange(signature: Signature | null): void;
}

export function SignatureCreator({ onChange }: Props) {
  const [style, setStyle] = useState<Style>('draw');
  const [ink, setInk] = useState<InkColor>('black');
  const [name, setName] = useState('');

  return (
    <div className="space-y-4">
      <OptionGroup label="Signature" value={style} options={STYLE_OPTIONS} onChange={(v) => setStyle(v)} />
      {style === 'draw' ? (
        // A new ink colour starts a fresh drawing, so one signature is never two colours.
        <DrawPad key={ink} ink={ink} onChange={onChange} />
      ) : (
        <TypedSignature name={name} ink={ink} onNameChange={setName} onChange={onChange} />
      )}
      <OptionGroup label="Ink colour" value={ink} options={INK_OPTIONS} onChange={(v) => setInk(v)} />
    </div>
  );
}

function DrawPad({ ink, onChange }: { ink: InkColor; onChange: Props['onChange'] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [hasInk, setHasInk] = useState(false);

  // Size the drawing surface to the screen's pixel density so strokes stay sharp.
  useEffect(() => {
    const canvas = canvasRef.current!;
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(PAD_HEIGHT * ratio);
    onChange(null);
  }, [onChange]);

  const point = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * canvas.width, y: ((event.clientY - rect.top) / rect.height) * canvas.height };
  };

  const stroke = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    ctx.strokeStyle = INK_COLORS[ink];
    ctx.fillStyle = INK_COLORS[ink];
    ctx.lineWidth = canvas.width / canvas.clientWidth * 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  };

  const start = (event: PointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const p = point(event);
    last.current = p;
    stroke(p, { x: p.x + 0.01, y: p.y }); // a tap leaves a dot
  };

  const move = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!last.current) return;
    const p = point(event);
    stroke(last.current, p);
    last.current = p;
  };

  const end = () => {
    if (!last.current) return;
    last.current = null;
    setHasInk(true);
    void trimToInk(canvasRef.current!).then(onChange);
  };

  const clear = () => {
    const canvas = canvasRef.current!;
    canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false);
    onChange(null);
  };

  return (
    <div className="space-y-2">
      <div className="relative">
        <canvas
          ref={canvasRef}
          aria-label="Signature drawing area"
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          style={{ height: PAD_HEIGHT }}
          className="block w-full touch-none rounded-xl border-2 border-dashed border-slate-300 bg-white dark:border-slate-700"
        />
        {!hasInk && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-slate-400">Sign here</span>
        )}
        <span aria-hidden className="pointer-events-none absolute inset-x-6 bottom-10 border-b border-slate-300" />
      </div>
      <button type="button" onClick={clear} disabled={!hasInk} className="min-h-11 px-1 text-sm font-medium text-slate-600 underline disabled:opacity-50 dark:text-slate-400">
        Clear
      </button>
    </div>
  );
}

function TypedSignature({ name, ink, onNameChange, onChange }: { name: string; ink: InkColor; onNameChange(name: string): void; onChange: Props['onChange'] }) {
  useEffect(() => {
    const text = name.trim();
    if (!text) {
      onChange(null);
      return;
    }
    let current = true;
    void trimToInk(typedSignatureCanvas(text, INK_COLORS[ink])).then((signature) => current && onChange(signature));
    return () => {
      current = false;
    };
  }, [name, ink, onChange]);

  return (
    <div className="space-y-2">
      <label className="block space-y-1">
        <span className="text-sm font-semibold">Your name</span>
        <input
          type="text"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          autoComplete="name"
          maxLength={60}
          className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-900"
        />
      </label>
      <p
        aria-hidden
        style={{ fontFamily: SIGNATURE_FONT, color: INK_COLORS[ink] }}
        className="flex min-h-24 items-center overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-white px-4 text-5xl dark:border-slate-700"
      >
        {name.trim() || <span className="font-sans text-base text-slate-400">Your signature appears here</span>}
      </p>
    </div>
  );
}
