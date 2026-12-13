import { useEffect, useId, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { DropZone } from '../../components/DropZone';
import { ErrorBanner } from '../../components/ErrorBanner';
import { ProgressBar } from '../../components/ProgressBar';
import { ResultPanel } from '../../components/ResultPanel';
import { ToolLayout } from '../../components/ToolLayout';
import type { FieldValue, FieldValues, FormField } from '../../core/pdfForm';
import { isWinAnsi } from '../../core/winAnsi';
import { pdfFile } from '../../lib/download';
import { ERROR_MESSAGES } from '../../lib/errorMessages';
import { useIncomingFile } from '../../lib/handoff';
import { derivedFilename } from '../../lib/pageList';
import { confirmLargeJob } from '../../lib/sizeGuard';
import { useWorkerJob } from '../../lib/useWorkerJob';
import type { PdfFormRequest, PdfFormResult } from '../../workers/pdf-form.worker';

const createWorker = () => new Worker(new URL('../../workers/pdf-form.worker.ts', import.meta.url), { type: 'module' });

const inputClass =
  'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 disabled:cursor-not-allowed disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:disabled:bg-slate-800';

const originalValue = (field: FormField): FieldValue => {
  switch (field.kind) {
    case 'checkbox':
      return field.checked;
    case 'list':
      return field.values;
    default:
      return field.value;
  }
};

const textOf = (value: FieldValue) => (typeof value === 'string' ? [value] : Array.isArray(value) ? value : []);

export default function FillPdfFormPage() {
  const [file, setFile] = useState<File | null>(null);
  const [edits, setEdits] = useState<FieldValues>({});
  const [flatten, setFlatten] = useState(false);
  const reader = useWorkerJob<PdfFormRequest, PdfFormResult>(createWorker);
  const filler = useWorkerJob<PdfFormRequest, PdfFormResult>(createWorker);
  const { run: read, reset: resetRead } = reader;
  const { reset: resetFill } = filler;

  useEffect(() => {
    if (file) read({ action: 'read', file });
    else resetRead();
  }, [file, read, resetRead]);

  const chooseFile = (chosen: File | null) => {
    resetFill();
    setEdits({});
    setFile(chosen);
  };
  useIncomingFile(chooseFile);

  const fields = reader.state.status === 'done' && reader.state.result.action === 'read' ? reader.state.result.fields : null;
  const valueOf = (field: FormField) => (field.name in edits ? edits[field.name] : originalValue(field));
  const change = (name: string, value: FieldValue) => {
    resetFill();
    setEdits((current) => ({ ...current, [name]: value }));
  };

  const unwritable = Object.values(edits).some((v) => !textOf(v).every((t) => isWinAnsi(t.replace(/\n/g, ' '))));
  const changed = Object.keys(edits).length > 0;
  const running = filler.state.status === 'running';
  const result = useMemo(
    () =>
      filler.state.status === 'done' && filler.state.result.action === 'fill' && file
        ? pdfFile(filler.state.result.pdf, derivedFilename(file.name, 'filled'))
        : null,
    [filler.state, file],
  );

  const save = () => {
    if (!file || !confirmLargeJob([file])) return;
    filler.run({ action: 'fill', file, values: edits, flatten });
  };

  const groups = useMemo(() => {
    const byPage = new Map<number | undefined, FormField[]>();
    for (const field of fields ?? []) byPage.set(field.page, [...(byPage.get(field.page) ?? []), field]);
    return [...byPage.entries()].sort(([a], [b]) => (a ?? Infinity) - (b ?? Infinity));
  }, [fields]);

  return (
    <ToolLayout
      title="Fill in a PDF form"
      description="Type your answers into a PDF form, tick its boxes, and save a filled copy."
      action={
        fields &&
        fields.length > 0 &&
        !result && (
          <button
            type="button"
            disabled={!changed || unwritable || running}
            onClick={save}
            className="min-h-12 w-full rounded-xl bg-blue-600 px-6 text-lg font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {changed ? 'Save filled PDF' : 'Fill in a field first'}
          </button>
        )
      }
    >
      <DropZone
        accept="application/pdf,.pdf"
        multiple={false}
        label={file ? 'Choose a different PDF' : 'Choose a PDF'}
        hint="A PDF with form fields. You can also drop it anywhere on this page."
        onFiles={(chosen) => chooseFile(chosen[0] ?? null)}
      />

      {reader.state.status === 'running' && (
        <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
          <Loader2 aria-hidden className="size-4 animate-spin" /> Reading the form in {file?.name}…
        </p>
      )}
      {reader.state.status === 'error' && <ErrorBanner message={ERROR_MESSAGES[reader.state.code]} />}

      {fields && fields.length === 0 && (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-800 dark:bg-amber-950">
          This PDF has no form fields to fill in. Forms printed and scanned, or made without fillable boxes, can't be typed into. To sign it, use Sign a PDF.
        </p>
      )}

      {fields && fields.length > 0 && !result && (
        <div className="space-y-6">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {fields.length} {fields.length === 1 ? 'field' : 'fields'} in <span className="font-medium text-slate-900 dark:text-slate-100">{file?.name}</span>. Labels come
            from the form itself, so some may be terse.
          </p>
          {groups.map(([page, pageFields]) => (
            <section key={page ?? 'other'} className="space-y-4 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
              <h2 className="font-semibold">{page ? `Page ${page}` : 'Other fields'}</h2>
              {pageFields.map((field) => (
                <FieldInput key={field.name} field={field} value={valueOf(field)} onChange={(v) => change(field.name, v)} />
              ))}
            </section>
          ))}
          {unwritable && <p className="text-sm text-red-600 dark:text-red-400">{ERROR_MESSAGES.UNSUPPORTED_TEXT}</p>}
          <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
            <input type="checkbox" checked={flatten} onChange={(e) => setFlatten(e.target.checked)} className="mt-0.5 size-5 accent-blue-600" />
            <span>
              <span className="block font-semibold">Lock the answers</span>
              <span className="block text-slate-600 dark:text-slate-400">The answers become part of the page and can't be changed later. Leave this off to keep editing.</span>
            </span>
          </label>
        </div>
      )}

      {filler.state.status === 'running' && <ProgressBar value={filler.state.progress} label="Saving" />}
      {filler.state.status === 'error' && <ErrorBanner message={ERROR_MESSAGES[filler.state.code]} onRetry={save} />}
      {result && <ResultPanel file={result} onReset={() => chooseFile(null)} />}
    </ToolLayout>
  );
}

function FieldInput({ field, value, onChange }: { field: FormField; value: FieldValue; onChange(value: FieldValue): void }) {
  const id = useId();
  const readOnlyNote = field.readOnly && <span className="ml-2 text-xs font-normal text-slate-500">(can't be changed)</span>;
  const label = (
    <label htmlFor={id} className="block text-sm font-semibold">
      {field.label}
      {readOnlyNote}
    </label>
  );

  switch (field.kind) {
    case 'text': {
      const text = typeof value === 'string' ? value : '';
      const props = { id, value: text, disabled: field.readOnly, maxLength: field.maxLength, onChange: (e: { target: { value: string } }) => onChange(e.target.value) };
      return (
        <div className="space-y-1">
          {label}
          {field.multiline ? <textarea rows={4} {...props} className={`${inputClass} py-2`} /> : <input type="text" {...props} className={inputClass} />}
        </div>
      );
    }
    case 'checkbox':
      return (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
          <input type="checkbox" checked={value === true} disabled={field.readOnly} onChange={(e) => onChange(e.target.checked)} className="size-5 accent-blue-600" />
          {field.label}
          {readOnlyNote}
        </label>
      );
    case 'radio':
      return (
        <fieldset className="space-y-1">
          <legend className="text-sm font-semibold">
            {field.label}
            {readOnlyNote}
          </legend>
          <div className="flex flex-wrap gap-x-5">
            {field.options.map((option) => (
              <label key={option} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                <input type="radio" name={id} checked={value === option} disabled={field.readOnly} onChange={() => onChange(option)} className="size-5 accent-blue-600" />
                {option}
              </label>
            ))}
          </div>
        </fieldset>
      );
    case 'dropdown':
      return (
        <div className="space-y-1">
          {label}
          {field.editable ? (
            <>
              <input id={id} list={`${id}-options`} value={typeof value === 'string' ? value : ''} disabled={field.readOnly} onChange={(e) => onChange(e.target.value)} className={inputClass} />
              <datalist id={`${id}-options`}>
                {field.options.map((o) => (
                  <option key={o} value={o} />
                ))}
              </datalist>
            </>
          ) : (
            <select id={id} value={typeof value === 'string' ? value : ''} disabled={field.readOnly} onChange={(e) => onChange(e.target.value || null)} className={inputClass}>
              <option value="">Choose…</option>
              {field.options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          )}
        </div>
      );
    case 'list': {
      const chosen = Array.isArray(value) ? value : [];
      return (
        <fieldset className="space-y-1">
          <legend className="text-sm font-semibold">
            {field.label}
            {readOnlyNote}
          </legend>
          <div className="flex flex-wrap gap-x-5">
            {field.options.map((option) => (
              <label key={option} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                <input
                  type={field.multiple ? 'checkbox' : 'radio'}
                  name={id}
                  checked={chosen.includes(option)}
                  disabled={field.readOnly}
                  onChange={(e) =>
                    onChange(field.multiple ? (e.target.checked ? [...chosen, option] : chosen.filter((c) => c !== option)) : [option])
                  }
                  className="size-5 accent-blue-600"
                />
                {option}
              </label>
            ))}
          </div>
        </fieldset>
      );
    }
  }
}
