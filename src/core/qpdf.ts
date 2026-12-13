import { PDFDocument } from 'pdf-lib';
import { downloadWithProgress } from './engine';
import { ToolError } from './errors';

interface QpdfModule {
  FS: {
    writeFile(path: string, data: Uint8Array): void;
    readFile(path: string): Uint8Array;
  };
  callMain(args: string[]): number;
}

type CreateQpdf = (options: Record<string, unknown>) => Promise<QpdfModule>;

const ENGINE_DIR = 'vendor/qpdf/';
const DOWNLOAD_SHARE = 0.6;
/** qpdf's exit code when it finished with warnings; the output file is still written. */
const EXIT_WARNINGS = 3;

/** Runs qpdf once on `input` (as /in.pdf) and returns /out.pdf. `args` must name both files. */
async function runQpdf(input: Uint8Array, args: string[], baseUrl: string, onProgress: (value: number) => void): Promise<Uint8Array> {
  const engineRoot = new URL(ENGINE_DIR, baseUrl);
  const wasmUrl = new URL('qpdf.wasm', engineRoot).href;
  const errors: string[] = [];

  let qpdf: QpdfModule;
  try {
    await downloadWithProgress(wasmUrl, (value) => onProgress(value * DOWNLOAD_SHARE));
    const { default: createQpdf } = (await import(/* @vite-ignore */ new URL('qpdf.mjs', engineRoot).href)) as { default: CreateQpdf };
    // This build ignores the print/printErr options and binds console.log/console.warn when it starts,
    // so swap them in only while it starts: its messages then reach `errors` instead of the console.
    const { log, warn } = console;
    console.log = () => {};
    console.warn = (...parts: unknown[]) => errors.push(parts.join(' '));
    try {
      qpdf = await createQpdf({ noInitialRun: true, locateFile: () => wasmUrl });
    } finally {
      Object.assign(console, { log, warn });
    }
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new ToolError('ENGINE_LOAD_FAILED', `Could not load the password engine: ${reason}`);
  }
  onProgress(0.7);

  qpdf.FS.writeFile('/in.pdf', input);
  let exitCode: number;
  try {
    exitCode = qpdf.callMain(args);
  } catch (err) {
    // Emscripten reports exit() as a thrown ExitStatus with the code in `status`.
    exitCode = typeof (err as { status?: unknown }).status === 'number' ? (err as { status: number }).status : 2;
  }
  const message = errors.join('\n');
  if (/invalid password/i.test(message)) throw new ToolError('WRONG_PASSWORD', 'The password is not correct.');
  if (exitCode !== 0 && exitCode !== EXIT_WARNINGS) throw new ToolError('CORRUPT_FILE', `qpdf could not process this PDF (${message || `exit code ${exitCode}`}).`);
  const output = qpdf.FS.readFile('/out.pdf');
  onProgress(1);
  return output;
}

/** Locks a PDF with AES-256: the password is needed to open it. */
export function protectPdf(pdf: Uint8Array, password: string, baseUrl: string, onProgress: (value: number) => void = () => {}): Promise<Uint8Array> {
  if (!password) throw new Error('A password is required.');
  return runQpdf(pdf, ['--encrypt', password, password, '256', '--', '/in.pdf', '/out.pdf'], baseUrl, onProgress);
}

/** Removes a PDF's password and restrictions. `password` may be empty for files that only restrict printing or copying. */
export function unlockPdf(pdf: Uint8Array, password: string, baseUrl: string, onProgress: (value: number) => void = () => {}): Promise<Uint8Array> {
  return runQpdf(pdf, [`--password=${password}`, '--decrypt', '/in.pdf', '/out.pdf'], baseUrl, onProgress);
}

/** True if the PDF is encrypted (it may still open without a password if it only restricts printing or copying). */
export async function isEncrypted(pdf: Uint8Array): Promise<boolean> {
  try {
    return (await PDFDocument.load(pdf, { ignoreEncryption: true, updateMetadata: false })).isEncrypted;
  } catch {
    throw new ToolError('CORRUPT_FILE', 'This file is not a valid PDF.');
  }
}
