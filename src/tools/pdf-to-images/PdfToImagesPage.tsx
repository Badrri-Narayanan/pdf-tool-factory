import { useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import { DropZone } from '../../components/DropZone';
import { ErrorBanner } from '../../components/ErrorBanner';
import { OptionGroup } from '../../components/OptionGroup';
import { ProgressBar } from '../../components/ProgressBar';
import { ResultListPanel } from '../../components/ResultListPanel';
import { ResultPanel } from '../../components/ResultPanel';
import { ToolLayout } from '../../components/ToolLayout';
import { ERROR_MESSAGES } from '../../lib/errorMessages';
import { derivedZipName } from '../../lib/pageList';
import { pdfToImages, type PageImageFormat, type PageImages } from '../../lib/pdfToImages';
import { confirmLargeJob } from '../../lib/sizeGuard';
import { usePdfPages } from '../../lib/usePdfPages';
import { useIncomingFile } from '../../lib/handoff';
import { useTaskJob } from '../../lib/useTaskJob';

type Resolution = '96' | '150' | '300';

const FORMAT_OPTIONS: { value: PageImageFormat; label: string; description: string }[] = [
  { value: 'png', label: 'PNG', description: 'Sharpest text and drawings' },
  { value: 'jpeg', label: 'JPG', description: 'Smaller files, best for photos' },
];

const RESOLUTION_OPTIONS: { value: Resolution; label: string; description: string }[] = [
  { value: '96', label: 'Screen', description: '96 DPI · small files' },
  { value: '150', label: 'Standard', description: '150 DPI · good for most uses' },
  { value: '300', label: 'Print', description: '300 DPI · large files' },
];

const toolbarButton =
  'min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium hover:border-blue-400 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900';

export default function PdfToImagesPage() {
  const [file, setFile] = useState<File | null>(null);
  useIncomingFile(setFile);
  const pdf = usePdfPages(file);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [selectionFor, setSelectionFor] = useState<File | null>(null);
  const [format, setFormat] = useState<PageImageFormat>('png');
  const [resolution, setResolution] = useState<Resolution>('150');
  const job = useTaskJob<PageImages>();

  // Every page starts selected whenever a new PDF finishes loading.
  if (pdf.status === 'ready' && selectionFor !== file) {
    setSelectionFor(file);
    setSelected(new Set(Array.from({ length: pdf.pageCount }, (_, i) => i)));
  }

  const loaded = pdf.status === 'ready' && selectionFor === file ? pdf : null;
  const running = job.state.status === 'running';
  const result = job.state.status === 'done' ? job.state.result : null;
  const count = selected.size;

  const edit = (fn: (current: Set<number>) => Set<number>) => {
    job.reset();
    setSelected(fn);
  };

  const toggle = (index: number) =>
    edit((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });

  const start = () => {
    if (!file || !confirmLargeJob([file])) return;
    const pages = [...selected].sort((a, b) => a - b);
    const options = { format, dpi: Number(resolution) };
    job.run((onProgress, signal) => pdfToImages(file, pages, options, onProgress, signal));
  };

  const reset = () => {
    job.reset();
    setFile(null);
  };

  const reducedNote = result?.reduced && (
    <p className="text-sm text-amber-800 dark:text-amber-300">Some pages are very large, so they were saved at a lower resolution that phones can handle.</p>
  );

  return (
    <ToolLayout
      title="PDF → images"
      description="Save PDF pages as PNG or JPG pictures, to share in a chat or put in a slide."
      action={
        loaded &&
        !result && (
          <button
            type="button"
            disabled={count === 0 || running}
            onClick={start}
            className="min-h-12 w-full rounded-xl bg-blue-600 px-6 text-lg font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {count === 0 ? 'Choose pages to save' : `Save ${count} ${count === 1 ? 'page' : 'pages'} as ${format === 'png' ? 'PNG' : 'JPG'}`}
          </button>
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
                · {count} of {loaded.pageCount} pages chosen
              </span>
            </p>
            <button
              type="button"
              onClick={() => edit(() => (count === loaded.pageCount ? new Set() : new Set(Array.from({ length: loaded.pageCount }, (_, i) => i))))}
              className={toolbarButton}
            >
              {count === loaded.pageCount ? 'Select none' : 'Select all'}
            </button>
          </div>

          <ul aria-label="Pages" className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-6">
            {Array.from({ length: loaded.pageCount }, (_, index) => {
              const thumb = loaded.thumbs[index];
              const checked = selected.has(index);
              return (
                <li key={index}>
                  <label
                    className={`flex cursor-pointer flex-col overflow-hidden rounded-xl border-2 bg-white dark:bg-slate-900 ${
                      checked ? 'border-blue-600' : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <span className="flex aspect-square items-center justify-center bg-slate-100 p-2 dark:bg-slate-800">
                      {thumb ? (
                        <img src={thumb} alt="" className={`max-h-full max-w-full bg-white object-contain shadow-sm ${checked ? '' : 'opacity-50'}`} />
                      ) : index >= loaded.rendered ? (
                        <Loader2 aria-hidden className="size-6 animate-spin text-slate-400" />
                      ) : (
                        <FileText aria-hidden className="size-10 text-slate-400" />
                      )}
                    </span>
                    <span className="flex min-h-11 items-center gap-2 px-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(index)}
                        aria-label={`Save page ${index + 1}`}
                        className="size-5 accent-blue-600"
                      />
                      <span aria-hidden>Page {index + 1}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>

          <OptionGroup label="Image type" value={format} options={FORMAT_OPTIONS} onChange={(v) => { job.reset(); setFormat(v); }} />
          <OptionGroup label="Resolution" value={resolution} options={RESOLUTION_OPTIONS} onChange={(v) => { job.reset(); setResolution(v); }} />
        </>
      )}

      {job.state.status === 'running' && <ProgressBar value={job.state.progress} label="Drawing pages" />}
      {job.state.status === 'error' && <ErrorBanner message={ERROR_MESSAGES[job.state.code]} onRetry={start} />}
      {result &&
        (result.files.length === 1 ? (
          <ResultPanel file={result.files[0]} onReset={reset}>
            {reducedNote}
          </ResultPanel>
        ) : (
          <ResultListPanel files={result.files} zipName={derivedZipName(file?.name ?? '', 'images')} onReset={reset}>
            {reducedNote}
          </ResultListPanel>
        ))}
    </ToolLayout>
  );
}
