import init, { describeFonts, Engine } from './engine/typst_engine.js';
import wasm from './engine/typst_engine_bg.wasm?url';
import { joinSlices } from '../fonts/sfnt';
import type { Inspection, Problem, Reply, Request, Typeset } from './protocol';
import template from './template.typ?raw';

/** Runs the typesetting engine away from the interface. Requests are answered one after another, in order. */

const encode = (text: string) => new TextEncoder().encode(text);
let run = 0;
/** What the last document was made from, so a PDF of the same article needs no second run. */
let current = '';

const ready = init({ module_or_path: wasm }).then(() => {
  const engine = new Engine();
  engine.putFile('/main.typ', encode(template));
  return engine;
});

class TypesetError extends Error {}

function compile(engine: Engine, sheet: string): Problem[] {
  engine.putFile('/article.json', encode(sheet));
  current = '';
  const { errors, warnings } = JSON.parse(engine.compile()) as { errors: Problem[]; warnings: Problem[] };
  if (errors.length) throw new TypesetError(errors.map((e) => e.message).join('\n'));
  current = sheet;
  return warnings;
}

async function answer(request: Request): Promise<unknown> {
  const engine = await ready;
  switch (request.type) {
    case 'typeset': {
      for (const name of request.dropped) engine.dropFont(name);
      for (const font of request.fonts) if (!engine.putFont(font.name, 'data' in font ? font.data : joinSlices(font.slices, font))) throw new TypesetError(`font ${font.name} cannot be read`);
      for (const { path, data } of request.images) engine.putFile(path, data);
      const warnings = compile(engine, request.sheet);
      run += 1;
      return { run, warnings, inspection: JSON.parse(engine.inspect()) as Inspection } satisfies Typeset;
    }
    case 'svg':
      return request.run === run ? (engine.pageSvg(request.page) ?? null) : null;
    case 'pdf': {
      const shown = current;
      const own = request.sheet !== null && request.sheet !== shown;
      try {
        if (own) compile(engine, request.sheet!);
        const inspection = JSON.parse(engine.inspect()) as Inspection;
        return { data: engine.pdf(JSON.stringify(request.options)), digests: inspection.pages.map((p) => p.digest) };
      } finally {
        // The preview goes on reading the document it was showing.
        if (own && shown) compile(engine, shown);
      }
    }
    case 'fonts':
      return JSON.parse(describeFonts(request.data)) as unknown;
  }
}

let queue: Promise<unknown> = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<{ id: number; request: Request }>) => {
  queue = queue.then(async () => {
    let reply: Reply;
    try {
      reply = { id: data.id, value: await answer(data.request) };
    } catch (error) {
      reply = { id: data.id, error: error instanceof Error ? error.message : String(error) };
    }
    const bytes = 'value' in reply && (reply.value as { data?: Uint8Array } | null)?.data;
    self.postMessage(reply, { transfer: bytes instanceof Uint8Array ? [bytes.buffer] : [] });
  });
};
