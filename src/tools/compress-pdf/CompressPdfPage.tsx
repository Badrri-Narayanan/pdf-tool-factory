import { useMemo, useState } from 'react';
import { DropZone } from '../../components/DropZone';
import { ErrorBanner } from '../../components/ErrorBanner';
import { OptionGroup } from '../../components/OptionGroup';
import { ProgressBar } from '../../components/ProgressBar';
import { ResultPanel } from '../../components/ResultPanel';
import { SizeLimitField } from '../../components/SizeLimitField';
import { SortableFileGrid } from '../../components/SortableFileGrid';
import { ToolLayout } from '../../components/ToolLayout';
import type { CompressionLevel, CompressResult } from '../../core/compressPdf';
import { pdfFile } from '../../lib/download';
import { ERROR_MESSAGES } from '../../lib/errorMessages';
import { compressedFilename, formatBytes, percentSaved } from '../../lib/format';
import { inspectPdf } from '../../lib/inspect';
import { confirmLargeJob } from '../../lib/sizeGuard';
import { formatLimit, limitBytes, MB, type SizeLimitChoice } from '../../lib/sizeLimit';
import { applyJobError } from '../../lib/fileList';
import { useFileList } from '../../lib/useFileList';
import { useIncomingFiles } from '../../lib/handoff';
import { useWorkerJob } from '../../lib/useWorkerJob';
import type { CompressPdfRequest } from '../../workers/compress-pdf.worker';

const createWorker = () =>
  new Worker(new URL('../../workers/compress-pdf.worker.ts', import.meta.url), { type: 'module' });

type Mode = CompressionLevel | 'target';

const LEVELS: { value: Mode; label: string; description: string }[] = [
  { value: 'light', label: 'Light', description: 'Fast · keeps quality · best for scans and photos' },
  { value: 'medium', label: 'Medium', description: 'Fast · softer images · bigger savings' },
  { value: 'maximum', label: 'Maximum', description: 'One-time ~16 MB download · slower on phones · shrinks everything' },
  { value: 'target', label: 'Fit a size limit', description: 'Shrinks only as much as needed, e.g. for an upload form' },
];

const LIMIT_PRESETS = [{ bytes: 5 * MB }, { bytes: 2 * MB, description: 'A common upload limit' }, { bytes: 1 * MB }];

export default function CompressPdfPage() {
  const files = useFileList(inspectPdf);
  useIncomingFiles((incoming) => files.replace(incoming.slice(0, 1)));
  const [level, setLevel] = useState<Mode>('light');
  const [limit, setLimit] = useState<SizeLimitChoice>({ preset: String(2 * MB), custom: '' });
  const targetBytes = level === 'target' ? limitBytes(limit) : null;
  const job = useWorkerJob<CompressPdfRequest, CompressResult>(createWorker);
  const items = applyJobError(files.items, job.state);

  const item = items[0];
  const ready = item?.status === 'ready';
  const running = job.state.status === 'running';
  const done = job.state.status === 'done' ? job.state.result : null;
  const result = useMemo(
    () => (done && item ? pdfFile(done.bytes, compressedFilename(item.file.name)) : null),
    [done, item],
  );

  const start = () => {
    if (!item || !confirmLargeJob([item.file])) return;
    job.run({ file: item.file, level, targetBytes: targetBytes ?? undefined, baseUrl: document.baseURI });
  };

  const progressLabel =
    level === 'maximum' && job.state.status === 'running' && job.state.progress < 0.5
      ? 'Downloading compression engine (first time only)'
      : 'Compressing';

  return (
    <ToolLayout
      title="Compress PDF"
      description="Make a PDF smaller. Pick how much quality you're willing to trade for size."
      action={
        !result && (
          <button
            type="button"
            disabled={!ready || running || targetBytes === undefined}
            onClick={start}
            className="min-h-12 w-full rounded-xl bg-blue-600 px-6 text-lg font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            Compress PDF
          </button>
        )
      }
    >
      <DropZone
        accept="application/pdf,.pdf"
        multiple={false}
        label="Choose a PDF"
        hint="One PDF at a time. You can also drop it anywhere on this page."
        onFiles={(selected) => {
          job.reset();
          files.replace(selected.slice(0, 1));
        }}
      />

      {item && (
        <SortableFileGrid
          items={items}
          onRemove={(id) => {
            job.reset();
            files.remove(id);
          }}
        />
      )}

      <OptionGroup
        label="Compression level"
        value={level}
        options={LEVELS}
        onChange={(value) => {
          job.reset();
          setLevel(value);
        }}
      />
      {level === 'target' && (
        <SizeLimitField
          label="Size limit"
          presets={LIMIT_PRESETS}
          value={limit}
          onChange={(value) => {
            job.reset();
            setLimit(value);
          }}
        />
      )}

      {job.state.status === 'running' && <ProgressBar value={job.state.progress} label={progressLabel} />}
      {job.state.status === 'error' && (
        <ErrorBanner
          message={
            job.state.fileIndex !== undefined
              ? 'This PDF could not be used. It is marked in red above.'
              : ERROR_MESSAGES[job.state.code]
          }
          onRetry={job.state.fileIndex === undefined ? start : undefined}
        />
      )}
      {result && done && (
        <ResultPanel
          file={result}
          onReset={() => {
            job.reset();
            files.clear();
          }}
        >
          <CompressSummary result={done} targetBytes={targetBytes ?? null} />
        </ResultPanel>
      )}
    </ToolLayout>
  );
}

function CompressSummary({ result, targetBytes }: { result: CompressResult; targetBytes: number | null }) {
  const savings = (
    <p>
      {formatBytes(result.originalSize)} → {formatBytes(result.compressedSize)}{' '}
      <strong>({percentSaved(result.originalSize, result.compressedSize)}% smaller)</strong>
    </p>
  );
  if (targetBytes === null || result.fits === undefined) {
    return result.usedOriginal ? <p>This PDF is already well optimized.</p> : savings;
  }
  const limit = formatLimit(targetBytes);
  if (result.fits) {
    return result.usedOriginal ? <p>This PDF is already under {limit}, so it was left as it is.</p> : <>{savings}<p>Now under {limit}.</p></>;
  }
  return (
    <>
      {!result.usedOriginal && savings}
      <p className="font-medium text-amber-800 dark:text-amber-300">
        {result.usedOriginal
          ? `This PDF can't be made smaller this way, so it is still over ${limit}.`
          : `This is as small as it gets this way, and it is still over ${limit}.`}{' '}
        Try Maximum compression, or split it into smaller files with Organize PDF.
      </p>
    </>
  );
}
