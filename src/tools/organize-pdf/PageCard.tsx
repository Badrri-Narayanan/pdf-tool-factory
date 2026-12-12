import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { FileText, GripVertical, Loader2, RotateCw, Trash2 } from 'lucide-react';
import type { PageItem } from '../../lib/pageList';

interface Props {
  page: PageItem;
  thumbUrl?: string;
  /** False once rendering has finished without producing a thumbnail. */
  thumbPending: boolean;
  onToggle(id: string): void;
  onRotate(id: string): void;
  onRemove(id: string): void;
}

const iconButton =
  'flex size-11 items-center justify-center rounded-full bg-white/90 text-slate-700 shadow hover:bg-white dark:bg-slate-900/90 dark:text-slate-200';

export function PageCard({ page, thumbUrl, thumbPending, onToggle, onRotate, onRemove }: Props) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: page.id });
  const name = `page ${page.index + 1}`;

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`relative flex flex-col overflow-hidden rounded-xl border-2 bg-white dark:bg-slate-900 ${
        page.selected ? 'border-blue-600' : 'border-slate-200 dark:border-slate-800'
      } ${isDragging ? 'z-10 shadow-lg' : ''}`}
    >
      <div className="flex aspect-square items-center justify-center overflow-hidden bg-slate-100 p-2 dark:bg-slate-800">
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt=""
            style={{ transform: `rotate(${page.rotation}deg)` }}
            className="max-h-full max-w-full bg-white object-contain shadow-sm transition-transform"
          />
        ) : thumbPending ? (
          <Loader2 aria-label={`Drawing ${name}`} className="size-6 animate-spin text-slate-400" />
        ) : (
          <FileText aria-hidden className="size-10 text-slate-400" />
        )}
      </div>
      <div className="flex items-center gap-1 p-1">
        <button
          ref={setActivatorNodeRef}
          type="button"
          aria-label={`Reorder ${name}`}
          className="flex size-11 shrink-0 touch-none cursor-grab items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          {...attributes}
          {...listeners}
        >
          <GripVertical aria-hidden className="size-5" />
        </button>
        <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={page.selected}
            onChange={() => onToggle(page.id)}
            aria-label={`Select ${name}`}
            className="size-5 accent-blue-600"
          />
          <span aria-hidden>Page {page.index + 1}</span>
        </label>
      </div>
      <div className="absolute right-1 top-1 flex gap-1">
        <button type="button" aria-label={`Rotate ${name}`} onClick={() => onRotate(page.id)} className={iconButton}>
          <RotateCw aria-hidden className="size-4" />
        </button>
        <button type="button" aria-label={`Delete ${name}`} onClick={() => onRemove(page.id)} className={iconButton}>
          <Trash2 aria-hidden className="size-4" />
        </button>
      </div>
    </li>
  );
}
