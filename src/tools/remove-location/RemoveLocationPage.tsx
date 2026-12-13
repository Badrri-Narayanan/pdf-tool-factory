import { useMemo } from 'react';
import { DropZone } from '../../components/DropZone';
import { ErrorBanner } from '../../components/ErrorBanner';
import { ProgressBar } from '../../components/ProgressBar';
import { ResultListPanel } from '../../components/ResultListPanel';
import { SortableFileGrid } from '../../components/SortableFileGrid';
import { ToolLayout } from '../../components/ToolLayout';
import { withExtension } from '../../core/convertImage';
import type { CleanedImage } from '../../core/removeLocation';
import { IMAGE_ACCEPT, IMAGE_HINT } from '../../lib/accept';
import { imageFile } from '../../lib/download';
import { ERROR_MESSAGES } from '../../lib/errorMessages';
import { applyJobError } from '../../lib/fileList';
import { uniqueNames } from '../../lib/filenames';
import { inspectImage } from '../../lib/inspect';
import { confirmLargeJob } from '../../lib/sizeGuard';
import { useFileList } from '../../lib/useFileList';
import { useIncomingFiles } from '../../lib/handoff';
import { useWorkerJob } from '../../lib/useWorkerJob';
import type { RemoveLocationRequest } from '../../workers/remove-location.worker';

const createWorker = () =>
  new Worker(new URL('../../workers/remove-location.worker.ts', import.meta.url), { type: 'module' });

function describeResult(result: CleanedImage): string {
  if (result.converted) return 'Converted to JPG · all hidden details removed';
  if (result.hadLocation) return 'Location removed';
  if (result.removed) return 'No location found · other hidden details removed';
  return 'Nothing to remove';
}

export default function RemoveLocationPage() {
  const files = useFileList(inspectImage);
  useIncomingFiles(files.add);
  const job = useWorkerJob<RemoveLocationRequest, CleanedImage[]>(createWorker);
  const items = applyJobError(files.items, job.state);

  const hasErrors = items.some((i) => i.status === 'error');
  const ready = items.length > 0 && items.every((i) => i.status === 'ready');
  const running = job.state.status === 'running';

  const done = job.state.status === 'done' ? job.state.result : null;
  const results = useMemo(() => {
    if (!done) return null;
    const names = uniqueNames(done.map((r, i) => (r.converted ? withExtension(items[i].file.name, 'jpeg') : items[i].file.name)));
    return done.map((r, i) => imageFile(r.bytes, names[i], r.format));
  }, [done, items]);

  const edit = <A extends unknown[]>(fn: (...args: A) => void) => (...args: A) => {
    job.reset();
    fn(...args);
  };

  const start = () => {
    if (!confirmLargeJob(items.map((i) => i.file))) return;
    job.run({ files: items.map((i) => i.file) });
  };

  const located = done?.filter((r) => r.hadLocation).length ?? 0;

  return (
    <ToolLayout
      title="Remove photo location"
      description="Take GPS location, camera details and other hidden information out of photos before you share them."
      action={
        !results && (
          <button
            type="button"
            disabled={!ready || running}
            onClick={start}
            className="min-h-12 w-full rounded-xl bg-blue-600 px-6 text-lg font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            Remove location
          </button>
        )
      }
    >
      <DropZone accept={IMAGE_ACCEPT} multiple label="Choose photos" hint={`${IMAGE_HINT} You can also drop them anywhere on this page.`} onFiles={edit(files.add)} />

      {items.length > 0 && <SortableFileGrid items={items} onRemove={edit(files.remove)} />}
      {hasErrors && <p className="text-sm text-red-600 dark:text-red-400">Remove the files marked in red to continue.</p>}
      <p className="text-sm text-slate-600 dark:text-slate-400">
        JPG, PNG and WebP photos keep their exact quality and stay the right way up. HEIC photos are saved as JPG.
      </p>

      {job.state.status === 'running' && <ProgressBar value={job.state.progress} label="Removing hidden details" />}
      {job.state.status === 'error' && (
        <ErrorBanner
          message={job.state.fileIndex !== undefined ? 'One photo could not be used. It is marked in red above.' : ERROR_MESSAGES[job.state.code]}
          onRetry={job.state.fileIndex === undefined ? start : undefined}
        />
      )}
      {results && done && (
        <ResultListPanel
          files={results}
          zipName="photos-without-location.zip"
          notes={done.map(describeResult)}
          onReset={() => {
            job.reset();
            files.clear();
          }}
        >
          <p>
            {located === 0
              ? 'None of these photos had a location saved in them.'
              : `Removed the location from ${located} of ${done.length} ${done.length === 1 ? 'photo' : 'photos'}.`}
          </p>
        </ResultListPanel>
      )}
    </ToolLayout>
  );
}
