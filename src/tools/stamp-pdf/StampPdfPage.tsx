import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { DropZone } from '../../components/DropZone';
import { ErrorBanner } from '../../components/ErrorBanner';
import { OptionGroup } from '../../components/OptionGroup';
import { ProgressBar } from '../../components/ProgressBar';
import { ResultPanel } from '../../components/ResultPanel';
import { TextField } from '../../components/TextField';
import { ToolLayout } from '../../components/ToolLayout';
import { ToggleSection } from '../../components/ToggleSection';
import { hasStamp, type NumberFormat, type NumberPosition, type StampOptions, type WatermarkSize } from '../../core/stampPdf';
import { isWinAnsi } from '../../core/winAnsi';
import { pdfFile } from '../../lib/download';
import { ERROR_MESSAGES } from '../../lib/errorMessages';
import { useIncomingFile } from '../../lib/handoff';
import { derivedFilename } from '../../lib/pageList';
import { confirmLargeJob } from '../../lib/sizeGuard';
import { useOpenedPdf } from '../../lib/useOpenedPdf';
import { useWorkerJob } from '../../lib/useWorkerJob';
import type { StampPdfRequest } from '../../workers/stamp-pdf.worker';

const createWorker = () => new Worker(new URL('../../workers/stamp-pdf.worker.ts', import.meta.url), { type: 'module' });

type Strength = 'light' | 'medium' | 'strong';
const OPACITY: Record<Strength, number> = { light: 0.2, medium: 0.35, strong: 0.55 };

const POSITION_OPTIONS: { value: NumberPosition; label: string }[] = [
  { value: 'bottom-center', label: 'Bottom centre' },
  { value: 'bottom-right', label: 'Bottom right' },
  { value: 'top-right', label: 'Top right' },
];
const FORMAT_OPTIONS: { value: NumberFormat; label: string }[] = [
  { value: 'number', label: '1' },
  { value: 'page-number', label: 'Page 1' },
  { value: 'page-of-total', label: 'Page 1 of 9' },
];
const SIZE_OPTIONS: { value: WatermarkSize; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' },
];
const STRENGTH_OPTIONS: { value: Strength; label: string; description?: string }[] = [
  { value: 'light', label: 'Light', description: 'Text stays easy to read' },
  { value: 'medium', label: 'Medium' },
  { value: 'strong', label: 'Strong', description: 'Hard to miss' },
];

const fontError = (text: string) => (isWinAnsi(text) ? undefined : ERROR_MESSAGES.UNSUPPORTED_TEXT);

export default function StampPdfPage() {
  const [file, setFile] = useState<File | null>(null);
  const pdf = useOpenedPdf(file);
  const job = useWorkerJob<StampPdfRequest, Uint8Array>(createWorker);

  const [numbersOn, setNumbersOn] = useState(true);
  const [position, setPosition] = useState<NumberPosition>('bottom-center');
  const [format, setFormat] = useState<NumberFormat>('page-of-total');
  const [startAt, setStartAt] = useState('1');
  const [skipFirstPage, setSkipFirstPage] = useState(false);
  const [watermarkOn, setWatermarkOn] = useState(false);
  const [watermark, setWatermark] = useState('CONFIDENTIAL');
  const [size, setSize] = useState<WatermarkSize>('medium');
  const [strength, setStrength] = useState<Strength>('medium');
  const [header, setHeader] = useState('');
  const [footer, setFooter] = useState('');

  const chooseFile = (chosen: File | null) => {
    job.reset();
    setFile(chosen);
  };
  useIncomingFile(chooseFile);

  /** Wraps a setter so any change clears the last result. */
  const edit =
    <T,>(set: (value: T) => void) =>
    (value: NoInfer<T>) => {
      job.reset();
      set(value);
    };

  const start = Number.parseInt(startAt, 10);
  const startValid = Number.isInteger(start) && start >= 0 && start <= 99999;
  const options: StampOptions = {
    watermark: watermarkOn && watermark.trim() ? { text: watermark, size, opacity: OPACITY[strength] } : null,
    pageNumbers: numbersOn ? { position, format, startAt: startValid ? start : 1, skipFirstPage } : null,
    header,
    footer,
  };
  const textErrors = [watermarkOn ? watermark : '', header, footer].map(fontError);
  const valid = hasStamp(options) && (!numbersOn || startValid) && textErrors.every((e) => !e);

  const doc = pdf.status === 'ready' ? pdf.doc : null;
  const running = job.state.status === 'running';
  const result = useMemo(
    () => (job.state.status === 'done' && file ? pdfFile(job.state.result, derivedFilename(file.name, 'stamped')) : null),
    [job.state, file],
  );

  const run = () => {
    if (!file || !valid || !confirmLargeJob([file])) return;
    job.run({ file, options });
  };

  return (
    <ToolLayout
      title="Page numbers & watermark"
      description="Number the pages, stamp a watermark such as DRAFT, or add a header and footer to every page."
      action={
        doc &&
        !result && (
          <button
            type="button"
            disabled={!valid || running}
            onClick={run}
            className="min-h-12 w-full rounded-xl bg-blue-600 px-6 text-lg font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {hasStamp(options) ? `Add to ${doc.numPages} ${doc.numPages === 1 ? 'page' : 'pages'}` : 'Choose something to add'}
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
        <div className="space-y-4">
          <p className="text-sm">
            <span className="font-medium">{file?.name}</span>{' '}
            <span className="text-slate-600 dark:text-slate-400">
              · {doc.numPages} {doc.numPages === 1 ? 'page' : 'pages'}
            </span>
          </p>

          <ToggleSection title="Page numbers" description="Count the pages, at the top or bottom." checked={numbersOn} onChange={edit(setNumbersOn)}>
            <OptionGroup label="Where" value={position} options={POSITION_OPTIONS} onChange={edit(setPosition)} />
            <OptionGroup label="Style" value={format} options={FORMAT_OPTIONS} onChange={edit(setFormat)} />
            <div className="flex flex-wrap items-end gap-4">
              <TextField
                label="First number"
                value={startAt}
                onChange={edit(setStartAt)}
                inputMode="numeric"
                maxLength={5}
                error={startValid ? undefined : 'Enter a whole number, for example 1.'}
                className="w-40"
              />
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={skipFirstPage} onChange={(e) => edit(setSkipFirstPage)(e.target.checked)} className="size-5 accent-blue-600" />
                Don't number the first page (a cover)
              </label>
            </div>
          </ToggleSection>

          <ToggleSection title="Watermark" description="Faint text across the middle of every page." checked={watermarkOn} onChange={edit(setWatermarkOn)}>
            <TextField label="Watermark text" value={watermark} onChange={edit(setWatermark)} maxLength={40} error={textErrors[0]} />
            <OptionGroup label="Size" value={size} options={SIZE_OPTIONS} onChange={edit(setSize)} />
            <OptionGroup label="Strength" value={strength} options={STRENGTH_OPTIONS} onChange={edit(setStrength)} />
          </ToggleSection>

          <section className="space-y-4 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
            <div>
              <h2 className="font-semibold">Header and footer</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Optional. Type <code>{'{page}'}</code> or <code>{'{total}'}</code> to insert the page number or page count.
              </p>
            </div>
            <TextField label="Header (top centre)" value={header} onChange={edit(setHeader)} maxLength={120} placeholder="For example: Project Falcon proposal" error={textErrors[1]} />
            <TextField label="Footer (bottom left)" value={footer} onChange={edit(setFooter)} maxLength={120} placeholder="For example: Confidential" error={textErrors[2]} />
          </section>
        </div>
      )}

      {job.state.status === 'running' && <ProgressBar value={job.state.progress} label="Adding to pages" />}
      {job.state.status === 'error' && <ErrorBanner message={ERROR_MESSAGES[job.state.code]} onRetry={run} />}
      {result && <ResultPanel file={result} onReset={() => chooseFile(null)} />}
    </ToolLayout>
  );
}
