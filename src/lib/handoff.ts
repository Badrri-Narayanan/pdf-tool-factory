import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Passes a result from one tool to the next ("Continue with…").
 * Files are held in memory only, never written to storage, and are taken by the first tool that asks.
 */
let pending: { path: string; files: File[] } | null = null;

export function handOff(path: string, files: File[]): void {
  pending = { path, files };
}

/** Takes files sent to `path`, if any. Each hand-off can be taken once. */
export function takeHandOff(path: string): File[] | null {
  if (!pending || pending.path !== path) return null;
  const { files } = pending;
  pending = null;
  return files;
}

/** Calls `onFiles` once, after mounting, with any files another tool sent to this page. */
export function useIncomingFiles(onFiles: (files: File[]) => void): void {
  const { pathname } = useLocation();
  const handler = useRef(onFiles);
  useEffect(() => {
    handler.current = onFiles;
  });
  useEffect(() => {
    const files = takeHandOff(pathname);
    if (files?.length) handler.current(files);
  }, [pathname]);
}

/** Like useIncomingFiles, for tools that work on one file. */
export function useIncomingFile(onFile: (file: File) => void): void {
  useIncomingFiles((files) => onFile(files[0]));
}
