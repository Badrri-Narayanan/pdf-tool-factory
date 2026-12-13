import { useEffect, useMemo, useState } from 'react';
import { Loader2, LockKeyhole, LockKeyholeOpen } from 'lucide-react';
import { DropZone } from '../../components/DropZone';
import { ErrorBanner } from '../../components/ErrorBanner';
import { ProgressBar } from '../../components/ProgressBar';
import { ResultPanel } from '../../components/ResultPanel';
import { TextField } from '../../components/TextField';
import { ToolLayout } from '../../components/ToolLayout';
import { pdfFile } from '../../lib/download';
import { ERROR_MESSAGES } from '../../lib/errorMessages';
import { useIncomingFile } from '../../lib/handoff';
import { derivedFilename } from '../../lib/pageList';
import { confirmLargeJob } from '../../lib/sizeGuard';
import { useWorkerJob } from '../../lib/useWorkerJob';
import type { ProtectPdfRequest, ProtectPdfResult } from '../../workers/protect-pdf.worker';

const createWorker = () => new Worker(new URL('../../workers/protect-pdf.worker.ts', import.meta.url), { type: 'module' });

const SHORT_PASSWORD = 8;
const ENGINE_MESSAGE = "The password engine couldn't be loaded. Check your connection and try again; after the first use it works offline.";

export default function ProtectPdfPage() {
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const inspector = useWorkerJob<ProtectPdfRequest, ProtectPdfResult>(createWorker);
  const job = useWorkerJob<ProtectPdfRequest, ProtectPdfResult>(createWorker);
  const { run: inspect, reset: resetInspect } = inspector;

  useEffect(() => {
    if (file) inspect({ action: 'inspect', file });
    else resetInspect();
  }, [file, inspect, resetInspect]);

  const chooseFile = (chosen: File | null) => {
    job.reset();
    setPassword('');
    setConfirm('');
    setFile(chosen);
  };
  useIncomingFile(chooseFile);

  const encrypted = inspector.state.status === 'done' && inspector.state.result.action === 'inspect' ? inspector.state.result.encrypted : null;
  const mode = encrypted === null ? null : encrypted ? 'unlock' : 'protect';
  const mismatch = mode === 'protect' && confirm !== '' && confirm !== password;
  const valid = mode === 'unlock' || (password !== '' && password === confirm);
  const running = job.state.status === 'running';

  const result = useMemo(() => {
    if (job.state.status !== 'done' || job.state.result.action === 'inspect' || !file) return null;
    const { action, pdf } = job.state.result;
    return { action, file: pdfFile(pdf, derivedFilename(file.name, action === 'protect' ? 'protected' : 'unlocked')) };
  }, [job.state, file]);

  const typed = (set: (value: string) => void) => (value: string) => {
    if (job.state.status !== 'running') job.reset();
    set(value);
  };

  const run = () => {
    if (!file || !mode || !valid || !confirmLargeJob([file])) return;
    job.run({ action: mode, file, password, baseUrl: document.baseURI });
  };

  const errorMessage =
    job.state.status === 'error' ? (job.state.code === 'ENGINE_LOAD_FAILED' ? ENGINE_MESSAGE : ERROR_MESSAGES[job.state.code]) : null;

  return (
    <ToolLayout
      title="Password-protect or unlock a PDF"
      description="Lock a PDF so it needs a password to open, or remove a password you know."
      action={
        mode &&
        !result && (
          <button
            type="button"
            disabled={!valid || running}
            onClick={run}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 text-lg font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {mode === 'protect' ? <LockKeyhole aria-hidden className="size-5" /> : <LockKeyholeOpen aria-hidden className="size-5" />}
            {mode === 'protect' ? 'Protect PDF' : 'Unlock PDF'}
          </button>
        )
      }
    >
      <DropZone
        accept="application/pdf,.pdf"
        multiple={false}
        label={file ? 'Choose a different PDF' : 'Choose a PDF'}
        hint="One PDF at a time. You can also drop it anywhere on this page."
        onFiles={(chosen) => chooseFile(chosen[0] ?? null)}
      />

      {inspector.state.status === 'running' && (
        <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
          <Loader2 aria-hidden className="size-4 animate-spin" /> Checking {file?.name}…
        </p>
      )}
      {inspector.state.status === 'error' && <ErrorBanner message={ERROR_MESSAGES[inspector.state.code]} />}

      {mode && !result && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run();
          }}
        >
          <p className="text-sm">
            <span className="font-medium">{file?.name}</span>{' '}
            <span className="text-slate-600 dark:text-slate-400">
              {mode === 'protect' ? '· not password-protected' : '· password-protected or restricted'}
            </span>
          </p>

          {mode === 'protect' ? (
            <>
              <TextField
                label="New password"
                type={show ? 'text' : 'password'}
                value={password}
                onChange={typed(setPassword)}
                autoComplete="new-password"
                hint={password && password.length < SHORT_PASSWORD ? 'Short passwords are easy to guess. Longer is safer.' : undefined}
              />
              <TextField
                label="Type it again"
                type={show ? 'text' : 'password'}
                value={confirm}
                onChange={typed(setConfirm)}
                autoComplete="new-password"
                error={mismatch ? "The passwords don't match." : undefined}
              />
              <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950">
                Keep the password somewhere safe. It isn't stored anywhere, so a forgotten password can't be recovered.
              </p>
            </>
          ) : (
            <TextField
              label="Password"
              type={show ? 'text' : 'password'}
              value={password}
              onChange={typed(setPassword)}
              autoComplete="off"
              hint="Leave it empty if the PDF opens without a password but blocks printing or copying."
            />
          )}

          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="size-5 accent-blue-600" />
            Show password
          </label>
          {/* Lets Enter submit the form on desktop; the visible button lives in the action bar. */}
          <button type="submit" hidden />
        </form>
      )}

      {job.state.status === 'running' && <ProgressBar value={job.state.progress} label={mode === 'protect' ? 'Protecting' : 'Unlocking'} />}
      {errorMessage && <ErrorBanner message={errorMessage} onRetry={job.state.status === 'error' && job.state.code === 'WRONG_PASSWORD' ? undefined : run} />}
      {result && (
        <ResultPanel file={result.file} continueWith={result.action === 'unlock'} onReset={() => chooseFile(null)}>
          <p className="text-sm">
            {result.action === 'protect'
              ? 'The PDF now asks for the password when opened. It is encrypted with AES-256.'
              : 'The password and any printing or copying limits are removed.'}
          </p>
        </ResultPanel>
      )}
    </ToolLayout>
  );
}
