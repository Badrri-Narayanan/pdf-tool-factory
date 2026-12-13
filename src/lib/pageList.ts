import type { Rotation } from '../core/image/render';
import type { PageSpec } from '../core/pagePdfs';

export interface PageItem {
  id: string;
  /** 0-based page index in the source PDF. */
  index: number;
  rotation: Rotation;
  selected: boolean;
}

export function initialPages(pageCount: number): PageItem[] {
  return Array.from({ length: pageCount }, (_, index) => ({ id: `page-${index}`, index, rotation: 0, selected: false }));
}

const turn = (rotation: Rotation): Rotation => ((rotation + 90) % 360) as Rotation;

export function rotatePages(pages: PageItem[], ids: ReadonlySet<string>): PageItem[] {
  return pages.map((p) => (ids.has(p.id) ? { ...p, rotation: turn(p.rotation) } : p));
}

export function removePages(pages: PageItem[], ids: ReadonlySet<string>): PageItem[] {
  return pages.filter((p) => !ids.has(p.id));
}

export function toggleSelected(pages: PageItem[], id: string): PageItem[] {
  return pages.map((p) => (p.id === id ? { ...p, selected: !p.selected } : p));
}

export function selectAll(pages: PageItem[], selected: boolean): PageItem[] {
  return pages.map((p) => (p.selected === selected ? p : { ...p, selected }));
}

export function selectedIds(pages: PageItem[]): Set<string> {
  return new Set(pages.filter((p) => p.selected).map((p) => p.id));
}

export function toSpecs(pages: PageItem[]): PageSpec[] {
  return pages.map(({ index, rotation }) => ({ index, rotation }));
}

/** "report.pdf" + "pages" → "report-pages.pdf" */
export function derivedFilename(original: string, suffix: string): string {
  const base = original.replace(/\.pdf$/i, '') || 'document';
  return `${base}-${suffix}.pdf`;
}

/** "report.pdf" + "parts" → "report-parts.zip" */
export function derivedZipName(original: string, suffix: string): string {
  return derivedFilename(original, suffix).replace(/\.pdf$/, '.zip');
}
