import init from './engine/typst_engine.js';
import wasm from './engine/typst_engine_bg.wasm?url';
import type { Reply, Request } from './protocol';
import { startEngine } from './service';

/** Runs the typesetting engine away from the interface. Requests are answered one after another, in order. */

const ready = init({ module_or_path: wasm }).then(startEngine);

let queue: Promise<unknown> = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<{ id: number; request: Request }>) => {
  queue = queue.then(async () => {
    let reply: Reply;
    try {
      reply = { id: data.id, value: (await ready)(data.request) };
    } catch (error) {
      reply = { id: data.id, error: error instanceof Error ? error.message : String(error), broken: error instanceof WebAssembly.RuntimeError || error instanceof RangeError };
    }
    const bytes = 'value' in reply && (reply.value as { data?: Uint8Array } | null)?.data;
    self.postMessage(reply, { transfer: bytes instanceof Uint8Array ? [bytes.buffer] : [] });
  });
};
