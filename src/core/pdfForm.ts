import {
  PDFCheckBox,
  PDFDropdown,
  PDFHexString,
  PDFName,
  PDFOptionList,
  PDFRadioGroup,
  PDFString,
  PDFTextField,
  type PDFDocument,
  type PDFField,
} from 'pdf-lib';
import { ToolError, toToolError } from './errors';
import { loadPdf } from './pdf';
import { isWinAnsi } from './winAnsi';

interface FieldBase {
  name: string;
  /** What to show the user: the field's tooltip if it has one, otherwise a tidied name. */
  label: string;
  /** 1-based page of the field's first widget, if known. */
  page?: number;
  readOnly: boolean;
}

export type FormField = FieldBase &
  (
    | { kind: 'text'; value: string; multiline: boolean; maxLength?: number }
    | { kind: 'checkbox'; checked: boolean }
    | { kind: 'radio'; options: string[]; value: string | null }
    | { kind: 'dropdown'; options: string[]; value: string | null; editable: boolean }
    | { kind: 'list'; options: string[]; values: string[]; multiple: boolean }
  );

export type FieldValue = string | boolean | string[] | null;
export type FieldValues = Record<string, FieldValue>;

/** Lists the fields a person can fill in. Buttons and signature fields are left out. */
export async function readForm(source: Uint8Array): Promise<FormField[]> {
  const doc = await loadPdf(source, 0);
  try {
    const pageIndex = new Map(doc.getPages().map((page, i) => [page.ref.toString(), i + 1]));
    return doc
      .getForm()
      .getFields()
      .map((field) => describe(field, doc, pageIndex))
      .filter((field): field is FormField => field !== null);
  } catch (err) {
    throw toToolError(err, 0);
  }
}

function describe(field: PDFField, doc: PDFDocument, pageIndex: Map<string, number>): FormField | null {
  const base: FieldBase = { name: field.getName(), label: labelFor(field), page: pageOf(field, doc, pageIndex), readOnly: field.isReadOnly() };
  if (field instanceof PDFTextField) {
    return { ...base, kind: 'text', value: field.getText() ?? '', multiline: field.isMultiline(), maxLength: field.getMaxLength() };
  }
  if (field instanceof PDFCheckBox) return { ...base, kind: 'checkbox', checked: field.isChecked() };
  if (field instanceof PDFRadioGroup) return { ...base, kind: 'radio', options: field.getOptions(), value: field.getSelected() ?? null };
  if (field instanceof PDFDropdown) {
    return { ...base, kind: 'dropdown', options: field.getOptions(), value: field.getSelected()[0] ?? null, editable: field.isEditable() };
  }
  if (field instanceof PDFOptionList) {
    return { ...base, kind: 'list', options: field.getOptions(), values: field.getSelected(), multiple: field.isMultiselect() };
  }
  return null;
}

/** "topmostSubform[0].Page1[0].first_name[0]" → "first name", unless the field has a tooltip (/TU). */
export function labelFor(field: PDFField): string {
  const tooltip = field.acroField.dict.lookup(PDFName.of('TU'));
  if (tooltip instanceof PDFString || tooltip instanceof PDFHexString) {
    const text = tooltip.decodeText().trim();
    if (text) return text;
  }
  return tidyName(field.getName());
}

export function tidyName(name: string): string {
  const last = name.split('.').pop() ?? name;
  return last.replace(/\[\d+\]$/, '').replace(/[_-]+/g, ' ').trim() || name;
}

function pageOf(field: PDFField, doc: PDFDocument, pageIndex: Map<string, number>): number | undefined {
  const widget = field.acroField.getWidgets()[0];
  const ref = widget?.P();
  if (ref) return pageIndex.get(ref.toString());
  // Some files leave out the widget's page link, so look for the widget in each page's annotations.
  if (!widget) return undefined;
  const pages = doc.getPages();
  for (let i = 0; i < pages.length; i++) {
    const annots = pages[i].node.Annots();
    if (annots && annots.asArray().some((a) => doc.context.lookup(a) === widget.dict)) return i + 1;
  }
  return undefined;
}

/**
 * Fills in the given fields (by name) and returns the new PDF. Fields not listed keep their values.
 * With `flatten`, answers become part of the page and can no longer be edited.
 */
export async function fillForm(
  source: Uint8Array,
  values: FieldValues,
  options: { flatten: boolean },
  onProgress: (value: number) => void = () => {},
): Promise<Uint8Array> {
  const texts = Object.values(values).flatMap((v) => (typeof v === 'string' ? [v] : Array.isArray(v) ? v : []));
  if (!texts.every((t) => isWinAnsi(t.replace(/\n/g, ' ')))) {
    throw new ToolError('UNSUPPORTED_TEXT', 'An answer has characters the standard fonts cannot write.');
  }
  const doc = await loadPdf(source, 0);
  try {
    const form = doc.getForm();
    const entries = Object.entries(values);
    entries.forEach(([name, value], i) => {
      setValue(form.getField(name), value);
      onProgress(((i + 1) / Math.max(1, entries.length)) * 0.7);
    });
    if (options.flatten) form.flatten();
    const bytes = await doc.save({ useObjectStreams: true });
    onProgress(1);
    return bytes;
  } catch (err) {
    throw toToolError(err, 0);
  }
}

function setValue(field: PDFField, value: FieldValue) {
  if (field instanceof PDFTextField) {
    field.setText(typeof value === 'string' && value !== '' ? value : undefined);
  } else if (field instanceof PDFCheckBox) {
    if (value === true) field.check();
    else field.uncheck();
  } else if (field instanceof PDFRadioGroup) {
    if (typeof value === 'string') field.select(value);
    else field.clear();
  } else if (field instanceof PDFDropdown) {
    if (typeof value === 'string' && value !== '') field.select(value);
    else field.clear();
  } else if (field instanceof PDFOptionList) {
    const chosen = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
    if (chosen.length) field.select(chosen);
    else field.clear();
  }
}
