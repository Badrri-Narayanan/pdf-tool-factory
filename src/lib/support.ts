let webp: boolean | undefined;

/** Safari can't encode WebP; its canvas quietly returns PNG instead. */
export function canEncodeWebp(): boolean {
  if (webp === undefined) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    webp = canvas.toDataURL('image/webp').startsWith('data:image/webp');
  }
  return webp;
}
