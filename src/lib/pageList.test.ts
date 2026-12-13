import { describe, expect, it } from 'vitest';
import { moveItem } from './fileList';
import { derivedFilename, derivedZipName, initialPages, removePages, rotatePages, selectAll, selectedIds, toSpecs, toggleSelected } from './pageList';

describe('page list', () => {
  it('starts with every page in order, unrotated and unselected', () => {
    expect(toSpecs(initialPages(3))).toEqual([
      { index: 0, rotation: 0 },
      { index: 1, rotation: 0 },
      { index: 2, rotation: 0 },
    ]);
    expect(selectedIds(initialPages(3)).size).toBe(0);
  });

  it('rotates only the given pages, clockwise and wrapping at 360', () => {
    let pages = initialPages(2);
    for (let i = 0; i < 5; i++) pages = rotatePages(pages, new Set(['page-1']));
    expect(pages.map((p) => p.rotation)).toEqual([0, 90]);
  });

  it('removes pages and keeps the rest in order', () => {
    const pages = removePages(initialPages(4), new Set(['page-0', 'page-2']));
    expect(pages.map((p) => p.index)).toEqual([1, 3]);
  });

  it('toggles and bulk-sets selection', () => {
    let pages = toggleSelected(initialPages(3), 'page-1');
    expect([...selectedIds(pages)]).toEqual(['page-1']);
    pages = selectAll(pages, true);
    expect(selectedIds(pages).size).toBe(3);
    expect(selectedIds(selectAll(pages, false)).size).toBe(0);
  });

  it('keeps the dragged order in the specs sent to the worker', () => {
    const pages = moveItem(initialPages(3), 'page-2', 'page-0');
    expect(toSpecs(pages).map((s) => s.index)).toEqual([2, 0, 1]);
  });

  it('derives output file names from the original', () => {
    expect(derivedFilename('Report.PDF', 'part-2')).toBe('Report-part-2.pdf');
    expect(derivedFilename('scan', 'edited')).toBe('scan-edited.pdf');
    expect(derivedZipName('Report.PDF', 'parts')).toBe('Report-parts.zip');
    expect(derivedFilename('.pdf', 'edited')).toBe('document-edited.pdf');
  });
});
