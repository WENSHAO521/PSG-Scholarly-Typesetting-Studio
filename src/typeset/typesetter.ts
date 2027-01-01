import type { Reply, Request } from './protocol';

/** The typesetting worker, started when first needed and started afresh if it breaks down. */

type Answer = { resolve: (value: never) => void; reject: (error: Error) => void };
let worker: Worker | null = null;
let next = 0;
const waiting = new Map<number, Answer>();
/** Called when a new worker has to be told about fonts and images again. */
const restarted = new Set<() => void>();
export const onRestart = (listener: () => void) => restarted.add(listener);

function start(): Worker {
  const started = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
  started.onmessage = ({ data }: MessageEvent<Reply>) => {
    const answer = waiting.get(data.id);
    waiting.delete(data.id);
    if ('error' in data) {
      const error = new Error(data.error);
      answer?.reject(error);
      if (data.broken) stop(error);
    } else answer?.resolve(data.value as never);
  };
  started.onerror = (event) => {
    event.preventDefault();
    stop(new Error(event.message || 'The typesetting engine stopped'));
  };
  return started;
}

function stop(error: Error) {
  worker?.terminate();
  worker = null;
  for (const { reject } of waiting.values()) reject(error);
  waiting.clear();
  restarted.forEach((listener) => listener());
}

export function ask<T>(request: Request): Promise<T> {
  worker ??= start();
  const id = (next += 1);
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker!.postMessage({ id, request });
  });
}
