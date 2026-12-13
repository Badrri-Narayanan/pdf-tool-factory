import {
  Camera,
  Combine,
  FileImage,
  FileLock,
  FileSignature,
  TextCursorInput,
  ImageDown,
  Images,
  LayoutGrid,
  ListOrdered,
  MapPinOff,
  Minimize2,
  type LucideIcon,
} from 'lucide-react';

/** What a tool takes in: one PDF, several PDFs, images, or nothing (it makes its own). */
export type ToolInput = 'pdf' | 'pdfs' | 'images' | 'none';

export interface Tool {
  path: string;
  title: string;
  description: string;
  icon: LucideIcon;
  input: ToolInput;
  /** Button text when offering this tool as the next step for a result. */
  next?: string;
}

export const TOOLS: Tool[] = [
  { path: '/images-to-pdf', title: 'Images → PDF', description: 'Turn JPG, PNG, WebP, HEIC and more into one PDF.', icon: Images, input: 'images', next: 'Make a PDF' },
  { path: '/scan-to-pdf', title: 'Scan to PDF', description: 'Photograph paper documents and get a clean PDF.', icon: Camera, input: 'none' },
  { path: '/merge-pdf', title: 'Merge PDFs', description: 'Combine several PDFs into one, in the order you choose.', icon: Combine, input: 'pdfs', next: 'Merge' },
  { path: '/compress-pdf', title: 'Compress PDF', description: 'Shrink a PDF with the quality trade-off you pick.', icon: Minimize2, input: 'pdf', next: 'Compress' },
  { path: '/organize-pdf', title: 'Organize PDF', description: 'Reorder, rotate, delete, extract or split pages.', icon: LayoutGrid, input: 'pdf', next: 'Organize pages' },
  { path: '/stamp-pdf', title: 'Page numbers & watermark', description: 'Number pages, add a watermark, header or footer.', icon: ListOrdered, input: 'pdf', next: 'Add page numbers' },
  { path: '/sign-pdf', title: 'Sign a PDF', description: 'Draw or type a signature and place it on the page.', icon: FileSignature, input: 'pdf', next: 'Sign' },
  { path: '/fill-pdf-form', title: 'Fill in a PDF form', description: 'Type into the form fields of a PDF and save it.', icon: TextCursorInput, input: 'pdf', next: 'Fill in form' },
  { path: '/protect-pdf', title: 'Password-protect or unlock', description: 'Lock a PDF with a password, or remove one you know.', icon: FileLock, input: 'pdf', next: 'Add a password' },
  { path: '/pdf-to-images', title: 'PDF → images', description: 'Save PDF pages as PNG or JPG pictures.', icon: FileImage, input: 'pdf', next: 'Save as images' },
  { path: '/convert-images', title: 'Resize & convert images', description: 'Shrink photos, resize them, or turn HEIC into JPG.', icon: ImageDown, input: 'images', next: 'Resize' },
  { path: '/remove-location', title: 'Remove photo location', description: 'Strip GPS and hidden details before sharing.', icon: MapPinOff, input: 'images', next: 'Remove location' },
];

const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
const isImage = (file: File) => file.type.startsWith('image/');

/** Tools that can take these files next, apart from the one at `currentPath`. */
export function nextTools(files: File[], currentPath: string): Tool[] {
  if (files.length === 0) return [];
  const accepts = (tool: Tool) => {
    if (tool.path === currentPath || !tool.next) return false;
    if (files.every(isPdf)) return tool.input === 'pdfs' || (tool.input === 'pdf' && files.length === 1);
    if (files.every(isImage)) return tool.input === 'images';
    return false;
  };
  return TOOLS.filter(accepts);
}
