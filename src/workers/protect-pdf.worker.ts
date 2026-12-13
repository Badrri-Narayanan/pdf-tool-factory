import { isEncrypted, protectPdf, unlockPdf } from '../core/qpdf';
import { exposeJob } from './expose';

export type ProtectPdfRequest =
  | { action: 'inspect'; file: File }
  | { action: 'protect' | 'unlock'; file: File; password: string; /** document.baseURI, to find the qpdf files. */ baseUrl: string };
export type ProtectPdfResult = { action: 'inspect'; encrypted: boolean } | { action: 'protect' | 'unlock'; pdf: Uint8Array };

exposeJob<ProtectPdfRequest, ProtectPdfResult>(async (request, onProgress) => {
  const source = new Uint8Array(await request.file.arrayBuffer());
  if (request.action === 'inspect') return { result: { action: 'inspect', encrypted: await isEncrypted(source) } };
  const run = request.action === 'protect' ? protectPdf : unlockPdf;
  const pdf = await run(source, request.password, request.baseUrl, onProgress);
  return { result: { action: request.action, pdf }, transfer: [pdf.buffer as ArrayBuffer] };
});
