import { useMemo, useState } from 'react';
import { DropZone } from '../../components/DropZone';
import { ErrorBanner } from '../../components/ErrorBanner';
import { OptionGroup } from '../../components/OptionGroup';
import { ProgressBar } from '../../components/ProgressBar';
import { ResultListPanel } from '../../components/ResultListPanel';
import { SizeLimitField } from '../../components/SizeLimitField';
import { SortableFileGrid } from '../../components/SortableFileGrid';
import { ToolLayout } from '../../components/ToolLayout';
import { DEFAULT_CONVERT_OPTIONS, withExtension, type ConvertedImage, type ConvertOptions, type ConvertQuality, type OutputFormat } from '../../core/convertImage';
import { IMAGE_ACCEPT, IMAGE_HINT } from '../../lib/accept';
import { imageFile } from '../../lib/download';
import { ERROR_MESSAGES } from '../../lib/errorMessages';
import { applyJobError } from '../../lib/fileList';
import { uniqueNames } from '../../lib/filenames';
import { formatBytes, percentSaved } from '../../lib/format';
import { inspectImage } from '../../lib/inspect';
import { confirmLargeJob } from '../../lib/sizeGuard';
import { formatLimit, limitBytes, MB, type SizeLimitChoice } from '../../lib/sizeLimit';
import { canEncodeWebp } from '../../lib/support';
import { useFileList } from '../../lib/useFileList';
import { useIncomingFiles } from '../../lib/handoff';
import { useWorkerJob } from '../../lib/useWorkerJob';
import type { ConvertImagesRequest } from '../../workers/convert-images.worker';

const createWorker = () =>
  new Worker(new URL('../../workers/convert-images.worker.ts', import.meta.url), { type: 'module' });

type SizeOption = 'original' | '2560' | '1920' | '1280';

const SIZE_OPTIONS: { value: SizeOption; label: string; description: string }[] = [
  { value: 'original', label: 'Original', description: 'Keep every pixel' },
  { value: '2560', label: 'Large', description: 'Up to 2560 px' },
  { value: '1920', label: 'Medium', description: 'Up to 1920 px' },
  { value: '1280', label: 'Small', description: 'Up to 1280 px · good for email' },
];

const QUALITY_OPTIONS: { value: ConvertQuality; label: string; description: string }[] = [
  { value: 'high', label: 'High', description: 'Looks the same, modest savings' },
  { value: 'medium', label: 'Medium', description: 'Good for sharing' },
  { value: 'low', label: 'Low', description: 'Smallest files' },
];

const LIMIT_PRESETS = [
  { bytes: null, description: 'Choose the quality yourself' },
  { bytes: 2 * MB, description: 'Fits most upload forms' },
  { bytes: 1 * MB },
];

export default function ConvertImagesPage() {
  const files = useFileList(inspectImage);
  useIncomingFiles(files.add);
  const [options, setOptions] = useState<ConvertOptions>(DEFAULT_CONVERT_OPTIONS);
  const [limit, setLimit] = useState<SizeLimitChoice>({ preset: 'none', custom: '' });
  const maxBytes = limitBytes(limit);
  const job = useWorkerJob<ConvertImagesRequest, ConvertedImage[]>(createWorker);
  const items = applyJobError(files.items, job.state);

  const hasErrors = items.some((i) => i.status === 'error');
  const ready = items.length > 0 && items.every((i) => i.status === 'ready');
  const running = job.state.status === 'running';

  const formatOptions = useMemo(() => {
    const all: { value: OutputFormat; label: string; description?: string }[] = [
      { value: 'same', label: 'Same as original', description: 'HEIC becomes JPG' },
      { value: 'jpeg', label: 'JPG', description: 'Photos, works everywhere' },
      { value: 'png', label: 'PNG', description: 'Sharp edges, transparency' },
      { value: 'webp', label: 'WebP', description: 'Smaller, for the web' },
    ];
    return canEncodeWebp() ? all : all.filter((o) => o.value !== 'webp');
  }, []);

  const done = job.state.status === 'done' ? job.state.result : null;
  const results = useMemo(() => {
    if (!done) return null;
    const names = uniqueNames(done.map((r, i) => withExtension(items[i].file.name, r.format)));
    return done.map((r, i) => imageFile(r.bytes, names[i], r.format));
  }, [done, items]);

  const set = <K extends keyof ConvertOptions>(key: K) => (value: ConvertOptions[K]) => {
    job.reset();
    setOptions((o) => ({ ...o, [key]: value }));
  };
  const edit = <A extends unknown[]>(fn: (...args: A) => void) => (...args: A) => {
    job.reset();
    fn(...args);
  };

  const start = () => {
    if (!confirmLargeJob(items.map((i) => i.file))) return;
    if (maxBytes === undefined) return;
    job.run({ images: items.map((i) => ({ file: i.file, rotation: i.rotation })), options: { ...options, maxBytes } });
  };

  const before = items.reduce((sum, i) => sum + i.file.size, 0);
  const after = results?.reduce((sum, f) => sum + f.size, 0) ?? 0;
  const change = percentSaved(before, after);
  const overLimit = done?.filter((r) => r.fits === false).length ?? 0;

  return (
    <ToolLayout
      title="Resize & convert images"
      description="Make photos smaller, resize them, or change their format. iPhone HEIC photos become JPG."
      action={
        !results && (
          <button
            type="button"
            disabled={!ready || running || maxBytes === undefined}
            onClick={start}
            className="min-h-12 w-full rounded-xl bg-blue-600 px-6 text-lg font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {items.length > 1 ? `Convert ${items.length} images` : 'Convert image'}
          </button>
        )
      }
    >
      <DropZone accept={IMAGE_ACCEPT} multiple label="Choose images" hint={`${IMAGE_HINT} You can also drop them anywhere on this page.`} onFiles={edit(files.add)} />

      {items.length > 0 && <SortableFileGrid items={items} onRemove={edit(files.remove)} onRotate={edit(files.rotate)} />}
      {hasErrors && <p className="text-sm text-red-600 dark:text-red-400">Remove the files marked in red to continue.</p>}

      <div className="space-y-5">
        <OptionGroup label="Format" value={options.format} onChange={set('format')} options={formatOptions} />
        <OptionGroup
          label="Size"
          value={options.maxLongEdge === null ? 'original' : (String(options.maxLongEdge) as SizeOption)}
          onChange={(value) => set('maxLongEdge')(value === 'original' ? null : Number(value))}
          options={SIZE_OPTIONS}
        />
        <SizeLimitField
          label="File size limit"
          presets={LIMIT_PRESETS}
          value={limit}
          onChange={(value) => {
            job.reset();
            setLimit(value);
          }}
        />
        {maxBytes === null && options.format !== 'png' && (
          <OptionGroup label="Quality" value={options.quality} onChange={set('quality')} options={QUALITY_OPTIONS} />
        )}
        {maxBytes && (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Each image keeps the best quality and size that fits under {formatLimit(maxBytes)}.
            {options.format === 'png' && ' PNG can only get smaller by shrinking the picture, so pick JPG for photos.'}
          </p>
        )}
        <p className="text-xs text-slate-500 dark:text-slate-400">Saved images don't keep hidden details such as location or camera settings.</p>
      </div>

      {job.state.status === 'running' && <ProgressBar value={job.state.progress} label="Converting" />}
      {job.state.status === 'error' && (
        <ErrorBanner
          message={job.state.fileIndex !== undefined ? 'One image could not be used. It is marked in red above.' : ERROR_MESSAGES[job.state.code]}
          onRetry={job.state.fileIndex === undefined ? start : undefined}
        />
      )}
      {results && done && (
        <ResultListPanel
          files={results}
          zipName="converted-images.zip"
          notes={done.map(
            (r, i) =>
              `${r.width} × ${r.height} px · was ${formatBytes(items[i].file.size)}${r.fits === false && maxBytes ? ` · still over ${formatLimit(maxBytes)}` : ''}`,
          )}
          onReset={() => {
            job.reset();
            files.clear();
          }}
        >
          <p>
            {formatBytes(before)} → {formatBytes(after)}{' '}
            <strong>{change >= 0 ? `(${change}% smaller)` : `(${-change}% larger)`}</strong>
          </p>
          {overLimit > 0 && maxBytes && (
            <p className="font-medium text-amber-800 dark:text-amber-300">
              {overLimit === done.length && done.length === 1 ? "This image couldn't" : `${overLimit} of ${done.length} images couldn't`} get under{' '}
              {formatLimit(maxBytes)} without shrinking below 320 px. Try a bigger limit.
            </p>
          )}
        </ResultListPanel>
      )}
    </ToolLayout>
  );
}
