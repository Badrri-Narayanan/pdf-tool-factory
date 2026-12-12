const REVOKE_AFTER_MS = 10_000;

export function pdfFile(bytes: Uint8Array, name: string): File {
  return new File([bytes as Uint8Array<ArrayBuffer>], name, { type: 'application/pdf' });
}

const IMAGE_TYPES: Record<string, string> = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp' };

export function imageFile(bytes: Uint8Array, name: string, format: keyof typeof IMAGE_TYPES): File {
  return new File([bytes as Uint8Array<ArrayBuffer>], name, { type: IMAGE_TYPES[format] });
}

export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}

export function canShareFile(file: File): boolean {
  return canShareFiles([file]);
}

export function canShareFiles(files: File[]): boolean {
  return typeof navigator.canShare === 'function' && navigator.canShare({ files });
}

export function shareFile(file: File): Promise<void> {
  return shareFiles([file], file.name);
}

export async function shareFiles(files: File[], title?: string): Promise<void> {
  try {
    await navigator.share({ files, title });
  } catch (err) {
    if ((err as Error).name !== 'AbortError') throw err;
  }
}
