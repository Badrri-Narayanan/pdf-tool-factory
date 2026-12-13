import { fillForm, readForm, type FieldValues, type FormField } from '../core/pdfForm';
import { exposeJob } from './expose';

export type PdfFormRequest = { action: 'read'; file: File } | { action: 'fill'; file: File; values: FieldValues; flatten: boolean };
export type PdfFormResult = { action: 'read'; fields: FormField[] } | { action: 'fill'; pdf: Uint8Array };

exposeJob<PdfFormRequest, PdfFormResult>(async (request, onProgress) => {
  const source = new Uint8Array(await request.file.arrayBuffer());
  if (request.action === 'read') return { result: { action: 'read', fields: await readForm(source) } };
  const pdf = await fillForm(source, request.values, { flatten: request.flatten }, onProgress);
  return { result: { action: 'fill', pdf }, transfer: [pdf.buffer as ArrayBuffer] };
});
