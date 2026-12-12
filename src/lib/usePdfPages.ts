import { useEffect, useState } from 'react';
import { messageFor } from './errorMessages';
import { openPdf, renderPageThumb } from './inspect';

const PAGE_THUMB_EDGE = 200;

interface Loaded {
  file: File;
  pageCount?: number;
  error?: string;
  /** Thumbnail URL per 0-based source page; undefined until rendered or if it can't be drawn. */
  thumbs: (string | undefined)[];
  /** How many pages have been tried so far. */
  rendered: number;
}

export type PdfPages =
  | { status: 'idle' | 'checking' }
  | { status: 'ready'; pageCount: number; thumbs: (string | undefined)[]; rendered: number }
  | { status: 'error'; error: string };

/**
 * Opens a PDF and renders a small thumbnail of every page, one page at a time so
 * big documents don't hold every page in memory at once. Thumbnails stream in as they finish.
 */
export function usePdfPages(file: File | null): PdfPages {
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    const urls: string[] = [];
    void (async () => {
      let close: (() => Promise<void>) | undefined;
      try {
        const opened = await openPdf(file);
        close = opened.close;
        const pageCount = opened.doc.numPages;
        if (!cancelled) setLoaded({ file, pageCount, thumbs: [], rendered: 0 });
        for (let n = 1; n <= pageCount && !cancelled; n++) {
          const url = await renderPageThumb(opened.doc, n, PAGE_THUMB_EDGE);
          if (cancelled) {
            if (url) URL.revokeObjectURL(url);
            break;
          }
          if (url) urls.push(url);
          setLoaded((prev) => {
            if (prev?.file !== file) return prev;
            const thumbs = [...prev.thumbs];
            thumbs[n - 1] = url;
            return { ...prev, thumbs, rendered: n };
          });
        }
      } catch (err) {
        if (!cancelled) setLoaded({ file, error: messageFor(err), thumbs: [], rendered: 0 });
      } finally {
        await close?.();
      }
    })();
    return () => {
      cancelled = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [file]);

  if (!file) return { status: 'idle' };
  if (loaded?.file !== file) return { status: 'checking' };
  if (loaded.error !== undefined) return { status: 'error', error: loaded.error };
  return { status: 'ready', pageCount: loaded.pageCount!, thumbs: loaded.thumbs, rendered: loaded.rendered };
}
