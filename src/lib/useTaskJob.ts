import { useCallback, useEffect, useRef, useState } from 'react';
import { toToolError } from '../core/errors';
import type { JobState } from './useWorkerJob';

export type Task<Result> = (onProgress: (value: number) => void, signal: AbortSignal) => Promise<Result>;

/**
 * Like useWorkerJob, for work that has to run on the page (for example drawing with pdf.js and a canvas).
 * Starting a new task, resetting or unmounting aborts the one in progress and ignores its result.
 */
export function useTaskJob<Result>() {
  const [state, setState] = useState<JobState<Result>>({ status: 'idle' });
  const controllerRef = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  const run = useCallback(
    (task: Task<Result>) => {
      stop();
      const controller = new AbortController();
      controllerRef.current = controller;
      const { signal } = controller;
      setState({ status: 'running', progress: 0 });
      task((value) => {
        if (!signal.aborted) setState({ status: 'running', progress: value });
      }, signal).then(
        (result) => {
          if (signal.aborted) return;
          controllerRef.current = null;
          setState({ status: 'done', result });
        },
        (err: unknown) => {
          if (signal.aborted) return;
          controllerRef.current = null;
          const error = toToolError(err);
          setState({ status: 'error', code: error.code, message: error.message });
        },
      );
    },
    [stop],
  );

  const reset = useCallback(() => {
    stop();
    setState({ status: 'idle' });
  }, [stop]);

  return { state, run, reset };
}
