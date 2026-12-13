/** Downloads a file and reports progress, so the engine's own fetch then hits the browser or service-worker cache. */
export async function downloadWithProgress(url: string, onProgress: (value: number) => void): Promise<void> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`HTTP ${response.status} for ${url}`);
  const total = Number(response.headers.get('Content-Length')) || 0;
  const reader = response.body.getReader();
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.length;
    if (total) onProgress(Math.min(1, received / total));
  }
  onProgress(1);
}
