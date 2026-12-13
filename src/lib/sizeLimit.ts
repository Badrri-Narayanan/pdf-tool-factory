/**
 * Size limits use 1 MB = 1,000,000 bytes. Upload forms disagree on whether a megabyte is 1,000,000 or
 * 1,048,576 bytes, and aiming for the smaller one satisfies both.
 */
export const MB = 1_000_000;

/** What the user picked: a preset ('none' or a byte count as text) or 'custom' with typed megabytes. */
export interface SizeLimitChoice {
  preset: string;
  custom: string;
}

/** The limit in bytes; null means no limit, undefined means the custom value isn't a usable number. */
export function limitBytes({ preset, custom }: SizeLimitChoice): number | null | undefined {
  if (preset === 'none') return null;
  if (preset !== 'custom') return Number(preset);
  const megabytes = Number(custom.trim().replace(',', '.'));
  if (!custom.trim() || !Number.isFinite(megabytes) || megabytes < 0.01) return undefined;
  return Math.round(megabytes * MB);
}

/** 2_000_000 → "2 MB", 500_000 → "500 KB", 1_500_000 → "1.5 MB" */
export function formatLimit(bytes: number): string {
  if (bytes < MB) return `${Math.round(bytes / 1000)} KB`;
  return `${Number((bytes / MB).toFixed(2))} MB`;
}
