import { describe, expect, it } from 'vitest';
import { formatLimit, limitBytes } from './sizeLimit';

describe('size limits', () => {
  it('reads presets and typed megabytes', () => {
    expect(limitBytes({ preset: 'none', custom: '' })).toBeNull();
    expect(limitBytes({ preset: '2000000', custom: '9' })).toBe(2_000_000);
    expect(limitBytes({ preset: 'custom', custom: '0.5' })).toBe(500_000);
    expect(limitBytes({ preset: 'custom', custom: ' 1,5 ' })).toBe(1_500_000);
  });

  it('rejects custom values that are empty, not numbers or too small', () => {
    for (const custom of ['', '  ', 'abc', '0', '-2', '0.001', 'Infinity']) {
      expect(limitBytes({ preset: 'custom', custom })).toBeUndefined();
    }
  });

  it('formats limits the way people write them', () => {
    expect(formatLimit(2_000_000)).toBe('2 MB');
    expect(formatLimit(1_500_000)).toBe('1.5 MB');
    expect(formatLimit(500_000)).toBe('500 KB');
    expect(formatLimit(1_234_567)).toBe('1.23 MB');
  });
});
