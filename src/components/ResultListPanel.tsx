import { useState, type ReactNode } from 'react';
import { Download, FileArchive, Share2 } from 'lucide-react';
import { canShareFiles, downloadFile, shareFiles } from '../lib/download';
import { formatBytes } from '../lib/format';
import { zipFiles } from '../lib/zip';
import { ContinueWith } from './ContinueWith';

interface Props {
  files: File[];
  /** File name for "Download all as ZIP", shown when there are two or more files. */
  zipName: string;
  /** Optional line shown under each file's name, matched by index. */
  notes?: ReactNode[];
  /** Summary shown above the list. */
  children?: ReactNode;
  onReset(): void;
}

/** Like ResultPanel, for jobs that produce several files. */
export function ResultListPanel({ files, zipName, notes, children, onReset }: Props) {
  const [zipping, setZipping] = useState(false);
  const [zipFailed, setZipFailed] = useState(false);

  const downloadZip = async () => {
    setZipping(true);
    setZipFailed(false);
    try {
      downloadFile(await zipFiles(files, zipName));
    } catch {
      setZipFailed(true);
    } finally {
      setZipping(false);
    }
  };

  return (
    <section aria-label="Result" className="space-y-4 rounded-2xl border border-emerald-300 bg-emerald-50 p-5 dark:border-emerald-800 dark:bg-emerald-950">
      <p className="font-semibold">{files.length === 1 ? 'Your file is ready' : `Your ${files.length} files are ready`}</p>
      {children}
      <ul className="divide-y divide-emerald-200 dark:divide-emerald-900">
        {files.map((file, i) => (
          <li key={i} className="flex items-center gap-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium" title={file.name}>{file.name}</span>
              <span className="block text-xs text-slate-600 dark:text-slate-400">
                {formatBytes(file.size)}
                {notes?.[i] && <> · {notes[i]}</>}
              </span>
            </span>
            <button
              type="button"
              aria-label={`Download ${file.name}`}
              onClick={() => downloadFile(file)}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 font-medium text-white hover:bg-blue-700"
            >
              <Download aria-hidden className="size-4" /> Download
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        {files.length > 1 && (
          <button
            type="button"
            disabled={zipping}
            onClick={() => void downloadZip()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-5 font-medium text-white hover:bg-blue-700 disabled:cursor-wait disabled:opacity-60"
          >
            <FileArchive aria-hidden className="size-4" /> {zipping ? 'Making ZIP…' : 'Download all as ZIP'}
          </button>
        )}
        {canShareFiles(files) && (
          <button
            type="button"
            onClick={() => void shareFiles(files).catch(() => {})}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 font-medium dark:border-slate-700 dark:bg-slate-900"
          >
            <Share2 aria-hidden className="size-4" /> {files.length === 1 ? 'Share' : 'Share all'}
          </button>
        )}
        <button type="button" onClick={onReset} className="min-h-11 px-3 font-medium text-slate-600 underline dark:text-slate-400">
          Start over
        </button>
      </div>
      {zipFailed && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          The ZIP could not be made. Download the files one by one instead.
        </p>
      )}
      <ContinueWith files={files} />
    </section>
  );
}
