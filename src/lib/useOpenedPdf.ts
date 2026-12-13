import { useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { messageFor } from './errorMessages';
import { openPdf } from './inspect';

export type OpenedPdfState =
  | { status: 'idle' | 'checking' }
  | { status: 'ready'; doc: PDFDocumentProxy }
  | { status: 'error'; error: string };

/** Keeps a PDF open with pdf.js while `file` is set, so pages can be drawn on demand. */
export function useOpenedPdf(file: File | null): OpenedPdfState {
  const [opened, setOpened] = useState<{ file: File; doc?: PDFDocumentProxy; error?: string } | null>(null);

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    let close: (() => Promise<void>) | undefined;
    openPdf(file).then(
      (result) => {
        close = result.close;
        if (cancelled) void close();
        else setOpened({ file, doc: result.doc });
      },
      (err: unknown) => {
        if (!cancelled) setOpened({ file, error: messageFor(err) });
      },
    );
    return () => {
      cancelled = true;
      void close?.();
    };
  }, [file]);

  if (!file) return { status: 'idle' };
  if (opened?.file !== file) return { status: 'checking' };
  if (opened.error !== undefined) return { status: 'error', error: opened.error };
  return { status: 'ready', doc: opened.doc! };
}
