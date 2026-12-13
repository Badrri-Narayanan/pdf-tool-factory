import { describe, expect, it, vi } from 'vitest';
import { processEach } from './batch';
import { ToolError } from './errors';

describe('processEach', () => {
  it('returns results in order and reports progress per item', async () => {
    const onProgress = vi.fn();
    expect(await processEach([1, 2, 3, 4], async (n) => n * 2, onProgress)).toEqual([2, 4, 6, 8]);
    expect(onProgress.mock.calls.map(([v]) => v)).toEqual([0.25, 0.5, 0.75, 1]);
  });

  it('tags a ToolError with the failing item index', async () => {
    const fn = async (n: number) => {
      if (n === 3) throw new ToolError('UNSUPPORTED_FORMAT', 'nope');
      return n;
    };
    await expect(processEach([1, 2, 3], fn)).rejects.toMatchObject({ code: 'UNSUPPORTED_FORMAT', fileIndex: 2 });
  });

  it('treats unexpected errors as a damaged file and running out of memory as such', async () => {
    await expect(processEach([1], async () => { throw new DOMException('decode failed'); })).rejects.toMatchObject({ code: 'CORRUPT_FILE', fileIndex: 0 });
    await expect(processEach([1], async () => { throw new RangeError('Array buffer allocation failed'); })).rejects.toMatchObject({ code: 'OUT_OF_MEMORY', fileIndex: 0 });
  });
});
