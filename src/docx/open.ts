import { ManuscriptError } from './manuscript';
import type { readDocx } from './read';
import type { Reply } from './worker';

const TIME_LIMIT = 60_000;

/** Reads a Word file in a worker, and gives up when that takes unreasonably long. */
export function openDocx(bytes: Uint8Array, signal?: AbortSignal): ReturnType<typeof readDocx> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const finish = (act: () => void) => {
      clearTimeout(timer);
      worker.terminate();
      act();
    };
    const timer = setTimeout(() => finish(() => reject(new ManuscriptError('timeout', `${TIME_LIMIT} ms`))), TIME_LIMIT);
    signal?.addEventListener('abort', () => finish(() => reject(signal.reason)));
    worker.onmessage = ({ data }: MessageEvent<Reply>) => finish(() => ('problem' in data ? reject(new ManuscriptError(data.problem, data.detail)) : resolve(data)));
    // Out of memory, or the worker itself could not be loaded.
    worker.onerror = (event) => finish(() => reject(new ManuscriptError('damaged', event.message)));
    worker.postMessage(bytes);
  });
}
