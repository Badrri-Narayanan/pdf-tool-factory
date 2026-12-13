import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, PenLine } from 'lucide-react';
import { DropZone } from '../../components/DropZone';
import { ErrorBanner } from '../../components/ErrorBanner';
import { ProgressBar } from '../../components/ProgressBar';
import { ResultPanel } from '../../components/ResultPanel';
import { ToolLayout } from '../../components/ToolLayout';
import { pdfFile } from '../../lib/download';
import { ERROR_MESSAGES } from '../../lib/errorMessages';
import { derivedFilename } from '../../lib/pageList';
import { centredPlacement, clampPlacement, type PlacedSignature } from '../../lib/placements';
import type { Signature } from '../../lib/signature';
import { confirmLargeJob } from '../../lib/sizeGuard';
import { useOpenedPdf } from '../../lib/useOpenedPdf';
import { useIncomingFile } from '../../lib/handoff';
import { useWorkerJob } from '../../lib/useWorkerJob';
import type { SignPdfRequest } from '../../workers/sign-pdf.worker';
import { PagePlacer } from './PagePlacer';
import { SignatureCreator } from './SignatureCreator';

const createWorker = () => new Worker(new URL('../../workers/sign-pdf.worker.ts', import.meta.url), { type: 'module' });

const navButton =
  'flex size-11 items-center justify-center rounded-lg border border-slate-300 bg-white hover:border-blue-400 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900';

export default function SignPdfPage() {
  const [file, setFile] = useState<File | null>(null);
  const pdf = useOpenedPdf(file);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageRatios, setPageRatios] = useState<Record<number, number>>({});
  const [signature, setSignature] = useState<Signature | null>(null);
  const [placements, setPlacements] = useState<PlacedSignature[]>([]);
  // Bumped for every chosen file, so the page preview starts fresh even when the same file is chosen again.
  const [fileVersion, setFileVersion] = useState(0);
  const nextId = useRef(1);
  const job = useWorkerJob<SignPdfRequest, Uint8Array>(createWorker);

  const signatureUrl = useMemo(() => (signature ? URL.createObjectURL(new Blob([signature.png as Uint8Array<ArrayBuffer>], { type: 'image/png' })) : undefined), [signature]);
  useEffect(
    () => () => {
      if (signatureUrl) URL.revokeObjectURL(signatureUrl);
    },
    [signatureUrl],
  );

  const doc = pdf.status === 'ready' ? pdf.doc : null;
  const pageCount = doc?.numPages ?? 0;
  const aspect = signature ? signature.height / signature.width : 0.4;
  const onThisPage = placements.filter((p) => p.page === pageIndex);
  const ratio = pageRatios[pageIndex];
  const running = job.state.status === 'running';
  const result = useMemo(
    () => (job.state.status === 'done' && file ? pdfFile(job.state.result, derivedFilename(file.name, 'signed')) : null),
    [job.state, file],
  );

  const edit = (fn: (current: PlacedSignature[]) => PlacedSignature[]) => {
    job.reset();
    setPlacements(fn);
  };

  const { reset: resetJob } = job;
  const changeSignature = useCallback(
    (next: Signature | null) => {
      resetJob();
      setSignature(next);
    },
    [resetJob],
  );

  const onPageShape = useCallback((r: number) => setPageRatios((prev) => (prev[pageIndex] === r ? prev : { ...prev, [pageIndex]: r })), [pageIndex]);

  const addPlacement = () => {
    if (!ratio) return;
    const id = `signature-${nextId.current++}`;
    edit((current) => [...current, centredPlacement(id, pageIndex, ratio, aspect)]);
  };

  const start = () => {
    if (!file || !signature || !confirmLargeJob([file])) return;
    // The signature may have changed shape since it was placed, so fit every box to its page again.
    const fitted = placements.map((p) => clampPlacement(p, aspect));
    job.run({ file, signaturePng: signature.png, placements: fitted.map(({ page, x, y, width }) => ({ page, x, y, width })) });
  };

  const chooseFile = (chosen: File | null) => {
    job.reset();
    setFile(chosen);
    setFileVersion((v) => v + 1);
    setPageIndex(0);
    setPageRatios({});
    setPlacements([]);
  };
  useIncomingFile(chooseFile);

  const count = placements.length;
  const pagesSigned = new Set(placements.map((p) => p.page)).size;

  return (
    <ToolLayout
      title="Sign a PDF"
      description="Draw or type your signature and place it anywhere on the pages."
      action={
        doc &&
        !result && (
          <button
            type="button"
            disabled={!signature || count === 0 || running}
            onClick={start}
            className="min-h-12 w-full rounded-xl bg-blue-600 px-6 text-lg font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {!signature ? 'Create your signature first' : count === 0 ? 'Place your signature first' : 'Sign PDF'}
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

      {pdf.status === 'checking' && (
        <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
          <Loader2 aria-hidden className="size-4 animate-spin" /> Opening {file?.name}…
        </p>
      )}
      {pdf.status === 'error' && <ErrorBanner message={pdf.error} />}

      {doc && !result && (
        <>
          <section aria-labelledby="sign-step-1" className="space-y-3">
            <h2 id="sign-step-1" className="text-lg font-semibold">1. Create your signature</h2>
            <SignatureCreator onChange={changeSignature} />
          </section>

          <section aria-labelledby="sign-step-2" className="space-y-3">
            <h2 id="sign-step-2" className="text-lg font-semibold">2. Place it on the page</h2>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" aria-label="Previous page" disabled={pageIndex === 0} onClick={() => setPageIndex((i) => i - 1)} className={navButton}>
                <ChevronLeft aria-hidden className="size-5" />
              </button>
              <p className="min-w-28 text-center text-sm font-medium" aria-live="polite">
                Page {pageIndex + 1} of {pageCount}
              </p>
              <button type="button" aria-label="Next page" disabled={pageIndex >= pageCount - 1} onClick={() => setPageIndex((i) => i + 1)} className={navButton}>
                <ChevronRight aria-hidden className="size-5" />
              </button>
              <button
                type="button"
                disabled={!signature || !ratio}
                onClick={addPlacement}
                className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-lg border border-blue-600 bg-white px-4 text-sm font-semibold text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-900 dark:text-blue-300"
              >
                <PenLine aria-hidden className="size-4" /> Add signature to this page
              </button>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {count === 0
                ? 'Add your signature, then drag it into place. Drag the blue corner to resize it.'
                : `${count} ${count === 1 ? 'signature' : 'signatures'} on ${pagesSigned} ${pagesSigned === 1 ? 'page' : 'pages'}.`}
            </p>
            <PagePlacer
              key={fileVersion}
              doc={doc}
              pageIndex={pageIndex}
              placements={onThisPage}
              signatureUrl={signatureUrl}
              aspect={aspect}
              onPageShape={onPageShape}
              onChange={(next) => edit((current) => current.map((p) => (p.id === next.id ? next : p)))}
              onRemove={(id) => edit((current) => current.filter((p) => p.id !== id))}
            />
          </section>
        </>
      )}

      {job.state.status === 'running' && <ProgressBar value={job.state.progress} label="Signing" />}
      {job.state.status === 'error' && <ErrorBanner message={ERROR_MESSAGES[job.state.code]} onRetry={start} />}
      {result && (
        <ResultPanel file={result} onReset={() => chooseFile(null)}>
          <p className="text-sm">
            Signed in {count} {count === 1 ? 'place' : 'places'}. The signature is part of the page now, so check it before you send the file.
          </p>
        </ResultPanel>
      )}
    </ToolLayout>
  );
}
