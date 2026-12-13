import { describe, expect, it } from 'vitest';
import { uniqueNames } from './filenames';

describe('uniqueNames', () => {
  it('numbers repeats, ignoring case, and leaves unique names alone', () => {
    expect(uniqueNames(['a.jpg', 'b.jpg', 'A.jpg', 'a.jpg', 'noext', 'noext'])).toEqual(['a.jpg', 'b.jpg', 'A (2).jpg', 'a (3).jpg', 'noext', 'noext (2)']);
  });

  it('does not clash with a name that already looks numbered', () => {
    expect(uniqueNames(['a (2).jpg', 'a.jpg', 'a.jpg'])).toEqual(['a (2).jpg', 'a.jpg', 'a (3).jpg']);
  });
});
