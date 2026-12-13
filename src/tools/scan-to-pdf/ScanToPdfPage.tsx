import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2, Maximize, RotateCcw, Trash2, Crop } from 'lucide-react';
import { ErrorBanner } from '../../components/ErrorBanner';
import { OptionGroup } from '../../components/OptionGroup';
import { ProgressBar } from '../../components/ProgressBar';
import { ResultPanel } from '../../components/ResultPanel';
import { SizeLimitField } from '../../components/SizeLimitField';
import { ToolLayout } from '../../components/ToolLayout';
import { insetQuad, isConvex, type Quad } from '../../core/scan/geometry';
import type { ScanFilter } from '../../core/scan/pixels';
import type { ScanPageSize, ScanResult } from '../../core/scan/scanToPdf';
import { IMAGE_ACCEPT } from '../../lib/accept';
import { pdfFile } from '../../lib/download';
import { messageFor, ERROR_MESSAGES } from '../../lib/errorMessages';
import { loadPhoto, previewPage } from '../../lib/scanPhotos';
import { formatLimit, limitBytes, MB, type SizeLimitChoice } from '../../lib/sizeLimit';
import { useWorkerJob } from '../../lib/useWorkerJob';
import type { ScanToPdfRequest } from '../../workers/scan-to-pdf.worker';
import { CornerEditor } from './CornerEditor';

const createWorker = () => new Worker(new URL('../../workers/scan-to-pdf.worker.ts', import.meta.url), { type: 'module' });

interface ScannedPhoto {
  id: string;
  file: File;
  status: 'loading' | 'ready' | 'error';
  error?: string;
  canvas?: OffscreenCanvas;
  photoUrl?: string;
  detected?: Quad;
  corners?: Quad;
  previewUrl?: string;
}

const FILTER_OPTIONS: { value: ScanFilter; label: string; description: string }[] = [
  { value: 'document', label: 'Document', description: 'Crisp black and white, like a scanner' },
  { value: 'grey', label: 'Greyscale', description: 'Keeps pencil and shading' },
  { value: 'colour', label: 'Colour', description: 'For photos, stamps and highlighter' },
];
const SIZE_OPTIONS: { value: ScanPageSize; label: string; description?: string }[] = [
  { value: 'a4', label: 'A4' },
  { value: 'letter', label: 'Letter' },
  { value: 'fit', label: 'Fit to page', description: 'Page matches the paper' },
];
const LIMIT_PRESETS = [{ bytes: null }, { bytes: 2 * MB, description: 'Fits most upload forms' }, { bytes: 1 * MB }];

const WHOLE_PHOTO = insetQuad(1, 1);
const addButton =
  'inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl px-5 font-semibold sm:flex-none';

const todayName = () => `scan-${new Date().toISOString().slice(0, 10)}.pdf`;

export default function ScanToPdfPage() {
  const [photos, setPhotos] = useState<ScannedPhoto[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [filter, setFilter] = useState<ScanFilter>('document');
  const [pageSize, setPageSize] = useState<ScanPageSize>('a4');
  const [limit, setLimit] = useState<SizeLimitChoice>({ preset: 'none', custom: '' });
  const maxBytes = limitBytes(limit);
  const job = useWorkerJob<ScanToPdfRequest, ScanResult>(createWorker);
  const cameraRef = useRef<HTMLInputElement>(null);
  const pickerRef = useRef<HTMLInputElement>(null);
  const urls = useRef(new Set<string>());

  useEffect(() => {
    const live = urls.current;
    return () => live.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const track = (url: string) => {
    urls.current.add(url);
    return url;
  };
  const release = (...list: (string | undefined)[]) =>
    list.forEach((url) => {
      if (url && urls.current.delete(url)) URL.revokeObjectURL(url);
    });

  const update = (id: string, patch: Partial<ScannedPhoto>) => setPhotos((current) => current.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  const add = (files: File[]) => {
    job.reset();
    const added = files.map((file) => ({ id: crypto.randomUUID(), file, status: 'loading' as const }));
    setPhotos((current) => [...current, ...added]);
    for (const photo of added) {
      loadPhoto(photo.file).then(
        ({ canvas, url, corners }) => update(photo.id, { status: 'ready', canvas, photoUrl: track(url), detected: corners, corners }),
        (err: unknown) => update(photo.id, { status: 'error', error: messageFor(err) }),
      );
    }
  };

  // Redraw the small previews whenever corners or the filter change.
  const previewKey = photos.map((p) => `${p.id}:${p.status}:${JSON.stringify(p.corners)}`).join('|') + filter;
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      for (const photo of photos) {
        if (photo.status !== 'ready' || !photo.canvas || !photo.corners || !isConvex(photo.corners)) continue;
        void previewPage(photo.canvas, photo.corners, filter).then((url) => {
          if (cancelled) return URL.revokeObjectURL(url);
          setPhotos((current) =>
            current.map((p) => {
              if (p.id !== photo.id) return p;
              release(p.previewUrl);
              return { ...p, previewUrl: track(url) };
            }),
          );
        });
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // previewKey stands for the photo fields that matter, so previews don't redraw on unrelated updates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey]);

  const remove = (id: string) => {
    job.reset();
    const photo = photos.find((p) => p.id === id);
    release(photo?.photoUrl, photo?.previewUrl);
    if (editing === id) setEditing(null);
    setPhotos((current) => current.filter((p) => p.id !== id));
  };

  const setCorners = (id: string, corners: Quad) => {
    job.reset();
    update(id, { corners });
  };

  const ready = photos.length > 0 && photos.every((p) => p.status === 'ready' && p.corners && isConvex(p.corners));
  const running = job.state.status === 'running';
  const result = useMemo(() => (job.state.status === 'done' ? { file: pdfFile(job.state.result.bytes, todayName()), fits: job.state.result.fits } : null), [job.state]);
  const editingPhoto = photos.find((p) => p.id === editing && p.status === 'ready');

  const start = () => {
    if (!ready || maxBytes === undefined) return;
    job.run({ pages: photos.map((p) => ({ file: p.file, corners: p.corners! })), options: { filter, pageSize, maxBytes } });
  };

  const reset = () => {
    job.reset();
    photos.forEach((p) => release(p.photoUrl, p.previewUrl));
    setPhotos([]);
    setEditing(null);
  };

  const failedIndex = job.state.status === 'error' ? job.state.fileIndex : undefined;

  return (
    <ToolLayout
      title="Scan to PDF"
      description="Photograph paper documents with your phone. The page is found, straightened and cleaned up, then saved as a PDF."
      action={
        photos.length > 0 &&
        !result && (
          <button
            type="button"
            disabled={!ready || running || maxBytes === undefined}
            onClick={start}
            className="min-h-12 w-full rounded-xl bg-blue-600 px-6 text-lg font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            Create PDF ({photos.length} {photos.length === 1 ? 'page' : 'pages'})
          </button>
        )
      }
    >
      {!result && (
        <div className="space-y-3 rounded-2xl border-2 border-dashed border-slate-300 bg-white p-6 text-center dark:border-slate-700 dark:bg-slate-900">
          <div className="flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => cameraRef.current?.click()} className={`${addButton} bg-blue-600 text-white hover:bg-blue-700`}>
              <Camera aria-hidden className="size-5" /> {photos.length ? 'Take another photo' : 'Take a photo'}
            </button>
            <button
              type="button"
              onClick={() => pickerRef.current?.click()}
              className={`${addButton} border border-slate-300 bg-white hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900`}
            >
              <ImagePlus aria-hidden className="size-5" /> Add photos
            </button>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Lay the page flat on a darker surface, in good light, and fill most of the photo with it. One photo per page.
          </p>
          <input
            ref={cameraRef}
            type="file"
            hidden
            aria-label="Take a photo"
            accept="image/*"
            capture="environment"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              if (files.length) add(files);
            }}
          />
          <input
            ref={pickerRef}
            type="file"
            hidden
            multiple
            aria-label="Add photos"
            accept={IMAGE_ACCEPT}
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              if (files.length) add(files);
            }}
          />
        </div>
      )}

      {photos.length > 0 && !result && (
        <ol aria-label="Scanned pages" className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
          {photos.map((photo, i) => (
            <li
              key={photo.id}
              className={`flex flex-col overflow-hidden rounded-xl border-2 bg-white dark:bg-slate-900 ${
                photo.status === 'error' || failedIndex === i ? 'border-red-500' : editing === photo.id ? 'border-blue-600' : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex aspect-[3/4] items-center justify-center bg-slate-100 p-2 dark:bg-slate-800">
                {photo.status === 'loading' ? (
                  <Loader2 aria-label={`Finding the page in photo ${i + 1}`} className="size-6 animate-spin text-slate-400" />
                ) : photo.status === 'error' ? (
                  <p className="p-2 text-center text-xs text-red-600">{photo.error}</p>
                ) : photo.previewUrl ? (
                  <img src={photo.previewUrl} alt={`Page ${i + 1} preview`} className="max-h-full max-w-full bg-white object-contain shadow-sm" />
                ) : (
                  <Loader2 aria-hidden className="size-6 animate-spin text-slate-400" />
                )}
              </div>
              <div className="flex items-center gap-1 p-1">
                <span className="flex-1 px-1 text-sm font-medium">Page {i + 1}</span>
                {photo.status === 'ready' && (
                  <button
                    type="button"
                    aria-label={`Adjust the corners of page ${i + 1}`}
                    aria-pressed={editing === photo.id}
                    onClick={() => setEditing(editing === photo.id ? null : photo.id)}
                    className="flex size-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Crop aria-hidden className="size-5" />
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Remove page ${i + 1}`}
                  onClick={() => remove(photo.id)}
                  className="flex size-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-red-600 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Trash2 aria-hidden className="size-5" />
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}

      {editingPhoto?.photoUrl && editingPhoto.canvas && editingPhoto.corners && !result && (
        <section aria-label={`Corners of page ${photos.indexOf(editingPhoto) + 1}`} className="space-y-3 rounded-2xl border border-blue-300 p-4 dark:border-blue-800">
          <h2 className="font-semibold">Page {photos.indexOf(editingPhoto) + 1}: drag the circles onto the corners of the paper</h2>
          <CornerEditor
            photoUrl={editingPhoto.photoUrl}
            aspect={editingPhoto.canvas.width / editingPhoto.canvas.height}
            corners={editingPhoto.corners}
            onChange={(corners) => setCorners(editingPhoto.id, corners)}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCorners(editingPhoto.id, editingPhoto.detected!)}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium dark:border-slate-700 dark:bg-slate-900"
            >
              <RotateCcw aria-hidden className="size-4" /> Back to detected
            </button>
            <button
              type="button"
              onClick={() => setCorners(editingPhoto.id, WHOLE_PHOTO)}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium dark:border-slate-700 dark:bg-slate-900"
            >
              <Maximize aria-hidden className="size-4" /> Use the whole photo
            </button>
            <button type="button" onClick={() => setEditing(null)} className="ml-auto min-h-11 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white">
              Done
            </button>
          </div>
        </section>
      )}

      {photos.length > 0 && !result && (
        <div className="space-y-5">
          <OptionGroup
            label="Look"
            value={filter}
            options={FILTER_OPTIONS}
            onChange={(v) => {
              job.reset();
              setFilter(v);
            }}
          />
          <OptionGroup
            label="Page size"
            value={pageSize}
            options={SIZE_OPTIONS}
            onChange={(v) => {
              job.reset();
              setPageSize(v);
            }}
          />
          <SizeLimitField
            label="File size limit"
            presets={LIMIT_PRESETS}
            value={limit}
            onChange={(v) => {
              job.reset();
              setLimit(v);
            }}
          />
        </div>
      )}

      {job.state.status === 'running' && <ProgressBar value={job.state.progress} label="Making the PDF" />}
      {job.state.status === 'error' && (
        <ErrorBanner
          message={failedIndex !== undefined ? `Page ${failedIndex + 1} could not be used. Remove it or take it again.` : ERROR_MESSAGES[job.state.code]}
          onRetry={failedIndex === undefined ? start : undefined}
        />
      )}
      {result && (
        <ResultPanel file={result.file} onReset={reset}>
          {maxBytes && result.fits === false && (
            <p className="text-sm text-amber-800 dark:text-amber-300">
              This is as small as it gets without becoming unreadable, but it's still over {formatLimit(maxBytes)}. Try the Document look, or fewer pages per file.
            </p>
          )}
          {maxBytes && result.fits && <p className="text-sm">Under {formatLimit(maxBytes)}.</p>}
        </ResultPanel>
      )}
    </ToolLayout>
  );
}
