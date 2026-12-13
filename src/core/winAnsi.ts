/** Characters beyond Latin-1 that the standard PDF fonts (WinAnsi encoding) can still write. */
const EXTRA = new Set([...'€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ']);

/** True if the built-in Helvetica font can write every character of `text`. */
export function isWinAnsi(text: string): boolean {
  for (const char of text) {
    const code = char.codePointAt(0)!;
    const latin1 = (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff);
    if (!latin1 && !EXTRA.has(char)) return false;
  }
  return true;
}
