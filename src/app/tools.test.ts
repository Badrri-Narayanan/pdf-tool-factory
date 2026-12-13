import { describe, expect, it } from 'vitest';
import { nextTools } from './tools';

const pdf = (name = 'a.pdf') => new File(['x'], name, { type: 'application/pdf' });
const jpg = new File(['x'], 'a.jpg', { type: 'image/jpeg' });

describe('nextTools', () => {
  it('offers every PDF tool for one PDF, except the current one', () => {
    const paths = nextTools([pdf()], '/sign-pdf').map((t) => t.path);
    expect(paths).toContain('/compress-pdf');
    expect(paths).toContain('/protect-pdf');
    expect(paths).not.toContain('/sign-pdf');
    expect(paths).not.toContain('/images-to-pdf');
  });

  it('offers only multi-file tools for several PDFs', () => {
    expect(nextTools([pdf('a.pdf'), pdf('b.pdf')], '/organize-pdf').map((t) => t.path)).toEqual(['/merge-pdf']);
  });

  it('offers image tools for images, and nothing for a mix', () => {
    expect(nextTools([jpg], '/convert-images').map((t) => t.path)).toEqual(['/images-to-pdf', '/remove-location']);
    expect(nextTools([jpg, pdf()], '/x')).toEqual([]);
  });
});
