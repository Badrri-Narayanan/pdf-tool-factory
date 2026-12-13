import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';

/**
 * Two-page form: page 1 has a text field with a tooltip, a multi-line field, a checkbox and a radio group;
 * page 2 has a dropdown, a list and a read-only field.
 */
export async function makeFormPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const form = doc.getForm();
  const [one, two] = [doc.addPage([400, 500]), doc.addPage([400, 500])];

  const name = form.createTextField('applicant.full_name[0]');
  name.acroField.dict.set(PDFName.of('TU'), PDFString.of('Full name'));
  name.addToPage(one, { x: 50, y: 420, width: 300, height: 24, font });
  const notes = form.createTextField('notes');
  notes.enableMultiline();
  notes.setMaxLength(200);
  notes.addToPage(one, { x: 50, y: 300, width: 300, height: 80, font });
  form.createCheckBox('agree_terms').addToPage(one, { x: 50, y: 250, width: 16, height: 16 });
  const plan = form.createRadioGroup('plan');
  plan.addOptionToPage('Basic', one, { x: 50, y: 200, width: 16, height: 16 });
  plan.addOptionToPage('Pro', one, { x: 120, y: 200, width: 16, height: 16 });

  const country = form.createDropdown('country');
  country.addOptions(['France', 'India', 'Kenya']);
  country.addToPage(two, { x: 50, y: 420, width: 200, height: 24, font });
  const topics = form.createOptionList('topics');
  topics.addOptions(['Art', 'Maths', 'Music']);
  topics.enableMultiselect();
  topics.addToPage(two, { x: 50, y: 300, width: 200, height: 80, font });
  const ref = form.createTextField('reference');
  ref.setText('REF-42');
  ref.enableReadOnly();
  ref.addToPage(two, { x: 50, y: 200, width: 200, height: 24, font });
  return doc.save();
}
