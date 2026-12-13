import { useMemo, useState } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { Loader2 } from 'lucide-react';
import { DropZone } from '../../components/DropZone';
import { ErrorBanner } from '../../components/ErrorBanner';
import { ProgressBar } from '../../components/ProgressBar';
import { ResultListPanel } from '../../components/ResultListPanel';
import { ResultPanel } from '../../components/ResultPanel';
import { ToolLayout } from '../../components/ToolLayout';
import { chunk } from '../../core/pagePdfs';
import { pdfFile } from '../../lib/download';
import { ERROR_MESSAGES } from '../../lib/errorMessages';
import { moveItem } from '../../lib/fileList';
import {
  derivedFilename,
  derivedZipName,
  initialPages,
  removePages,
  rotatePages,
  selectAll,
  selectedIds,
  toSpecs,
  toggleSelected,
  type PageItem,
} from '../../lib/pageList';
import { confirmLargeJob } from '../../lib/sizeGuard';
import { usePdfPages } from '../../lib/usePdfPages';
import { useIncomingFile } from '../../lib/handoff';
import { useWorkerJob } from '../../lib/useWorkerJob';
import type { OrganizePdfRequest } from '../../workers/organize-pdf.worker';
import { PageCard } from './PageCard';

const createWorker = () =>
  new Worker(new URL('../../workers/organize-pdf.worker.ts', import.meta.url), { type: 'module' });

type Action = 'save' | 'extract' | 'split';

const PROGRESS_LABELS: Record<Action, string> = { save: 'Saving', extract: 'Extracting pages', split: 'Splitting' };

const primaryButton =
  'min-h-12 flex-1 rounded-xl bg-blue-600 px-6 text-lg font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none';
const secondaryButton =
  'min-h-12 flex-1 rounded-xl border border-slate-300 bg-white px-4 font-semibold hover:border-blue-400 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none dark:border-slate-700 dark:bg-slate-900';
const toolbarButton =
  'min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium hover:border-blue-400 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900';

export default function OrganizePdfPage() {
  const [file, setFile] = useState<File | null>(null);
  useIncomingFile(setFile);
  const pdf = usePdfPages(file);
  const [pages, setPages] = useState<PageItem[]>([]);
  const [pagesFor, setPagesFor] = useState<File | null>(null);
  const [splitSize, setSplitSize] = useState('1');
  const [action, setAction] = useState<Action>('save');
  const job = useWorkerJob<OrganizePdfRequest, Uint8Array[]>(createWorker);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // Start a fresh page list whenever a new PDF finishes loading.
  if (pdf.status === 'ready' && pagesFor !== file) {
    setPagesFor(file);
    setPages(initialPages(pdf.pageCount));
  }

  const loaded = pdf.status === 'ready' && pagesFor === file ? pdf : null;
  const selected = selectedIds(pages);
  const perFile = Number.parseInt(splitSize, 10);
  const splitValid = Number.isInteger(perFile) && perFile >= 1;
  const splitCount = splitValid ? Math.ceil(pages.length / perFile) : 0;
  const running = job.state.status === 'running';

  const results = useMemo(() => {
    if (job.state.status !== 'done' || !file) return null;
    const pdfs = job.state.result;
    if (action === 'split') return pdfs.map((bytes, i) => pdfFile(bytes, derivedFilename(file.name, `part-${i + 1}`)));
    return [pdfFile(pdfs[0], derivedFilename(file.name, action === 'extract' ? 'extracted' : 'edited'))];
  }, [job.state, file, action]);

  const editPages = (fn: (current: PageItem[]) => PageItem[]) => {
    job.reset();
    setPages(fn);
  };

  const start = (next: Action) => {
    if (!file || !confirmLargeJob([file])) return;
    const outputs =
      next === 'split'
        ? chunk(toSpecs(pages), perFile)
        : [toSpecs(next === 'extract' ? pages.filter((p) => p.selected) : pages)];
    setAction(next);
    job.run({ file, outputs });
  };

  const reset = () => {
    job.reset();
    setFile(null);
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) editPages((c) => moveItem(c, String(active.id), String(over.id)));
  };

  return (
    <ToolLayout
      title="Organize PDF"
      description="Reorder, rotate and delete pages, pull out the pages you need, or split a PDF into smaller files."
      action={
        loaded &&
        !results && (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pages.length === 0 || running} onClick={() => start('save')} className={primaryButton}>
              Save PDF
            </button>
            <button type="button" disabled={selected.size === 0 || running} onClick={() => start('extract')} className={secondaryButton}>
              {selected.size > 0 ? `Extract ${selected.size} ${selected.size === 1 ? 'page' : 'pages'}` : 'Extract selected'}
            </button>
            <button type="button" disabled={splitCount < 2 || running} onClick={() => start('split')} className={secondaryButton}>
              {splitCount >= 2 ? `Split into ${splitCount} files` : 'Split PDF'}
            </button>
          </div>
        )
      }
    >
      <DropZone
        accept="application/pdf,.pdf"
        multiple={false}
        label={file ? 'Choose a different PDF' : 'Choose a PDF'}
        hint="One PDF at a time. You can also drop it anywhere on this page."
        onFiles={(chosen) => {
          job.reset();
          setFile(chosen[0] ?? null);
        }}
      />

      {pdf.status === 'checking' && (
        <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
          <Loader2 aria-hidden className="size-4 animate-spin" /> Opening {file?.name}…
        </p>
      )}
      {pdf.status === 'error' && <ErrorBanner message={pdf.error} />}

      {loaded && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <p className="mr-auto text-sm">
              <span className="font-medium">{file?.name}</span>{' '}
              <span className="text-slate-600 dark:text-slate-400">
                · {pages.length} of {loaded.pageCount} pages kept{selected.size > 0 && ` · ${selected.size} selected`}
              </span>
            </p>
            <button
              type="button"
              disabled={pages.length === 0}
              onClick={() => editPages((c) => selectAll(c, selected.size < c.length))}
              className={toolbarButton}
            >
              {pages.length > 0 && selected.size === pages.length ? 'Select none' : 'Select all'}
            </button>
            <button type="button" disabled={selected.size === 0} onClick={() => editPages((c) => rotatePages(c, selected))} className={toolbarButton}>
              Rotate selected
            </button>
            <button type="button" disabled={selected.size === 0} onClick={() => editPages((c) => removePages(c, selected))} className={toolbarButton}>
              Delete selected
            </button>
            <button type="button" onClick={() => editPages(() => initialPages(loaded.pageCount))} className={toolbarButton}>
              Reset
            </button>
          </div>

          {pages.length > 0 ? (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
              <SortableContext items={pages.map((p) => p.id)} strategy={rectSortingStrategy}>
                <ul aria-label="Pages" className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
                  {pages.map((page) => (
                    <PageCard
                      key={page.id}
                      page={page}
                      thumbUrl={loaded.thumbs[page.index]}
                      thumbPending={page.index >= loaded.rendered}
                      onToggle={(id) => editPages((c) => toggleSelected(c, id))}
                      onRotate={(id) => editPages((c) => rotatePages(c, new Set([id])))}
                      onRemove={(id) => editPages((c) => removePages(c, new Set([id])))}
                    />
                  ))}
                </ul>
              </SortableContext>
            </DndContext>
          ) : (
            <p className="text-sm text-slate-600 dark:text-slate-400">All pages are deleted. Use Reset to bring them back.</p>
          )}

          <label className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">When splitting, put</span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={Math.max(1, pages.length)}
              value={splitSize}
              onChange={(e) => {
                job.reset();
                setSplitSize(e.target.value);
              }}
              aria-label="Pages per file when splitting"
              className="min-h-11 w-20 rounded-lg border border-slate-300 bg-white px-3 dark:border-slate-700 dark:bg-slate-900"
            />
            <span className="font-semibold">{perFile === 1 ? 'page' : 'pages'} in each file.</span>
          </label>
        </>
      )}

      {job.state.status === 'running' && <ProgressBar value={job.state.progress} label={PROGRESS_LABELS[action]} />}
      {job.state.status === 'error' && <ErrorBanner message={ERROR_MESSAGES[job.state.code]} onRetry={() => start(action)} />}
      {results && (results.length === 1 ? <ResultPanel file={results[0]} onReset={reset} /> : <ResultListPanel files={results} zipName={derivedZipName(file?.name ?? '', 'parts')} onReset={reset} />)}
    </ToolLayout>
  );
}
