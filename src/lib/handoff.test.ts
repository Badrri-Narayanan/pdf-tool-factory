import { describe, expect, it } from 'vitest';
import { handOff, takeHandOff } from './handoff';

const file = new File(['x'], 'a.pdf', { type: 'application/pdf' });

describe('handOff', () => {
  it('gives the files to the page they were sent to, once', () => {
    handOff('/compress-pdf', [file]);
    expect(takeHandOff('/sign-pdf')).toBeNull();
    expect(takeHandOff('/compress-pdf')).toEqual([file]);
    expect(takeHandOff('/compress-pdf')).toBeNull();
  });

  it('keeps only the latest hand-off', () => {
    handOff('/a', [file]);
    handOff('/b', [file]);
    expect(takeHandOff('/a')).toBeNull();
    expect(takeHandOff('/b')).toEqual([file]);
  });
});
