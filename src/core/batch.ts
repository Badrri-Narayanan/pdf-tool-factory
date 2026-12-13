import { ToolError, toToolError } from './errors';

/**
 * Runs `fn` on each item in turn, reporting progress, and tags any failure with the item's index
 * so the page can mark that file. Unexpected decoder errors count as a damaged file.
 */
export async function processEach<Item, Result>(
  items: Item[],
  fn: (item: Item) => Promise<Result>,
  onProgress: (value: number) => void = () => {},
): Promise<Result[]> {
  const results: Result[] = [];
  for (let i = 0; i < items.length; i++) {
    try {
      results.push(await fn(items[i]));
    } catch (err) {
      throw err instanceof ToolError || err instanceof RangeError
        ? toToolError(err, i)
        : new ToolError('CORRUPT_FILE', 'Could not read this image.', i);
    }
    onProgress((i + 1) / items.length);
  }
  return results;
}
