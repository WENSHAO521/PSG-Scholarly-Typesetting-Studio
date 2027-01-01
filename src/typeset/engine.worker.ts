import init, { describeFonts, Engine } from './engine/typst_engine.js';
import wasm from './engine/typst_engine_bg.wasm?url';
import { joinSlices } from '../fonts/sfnt';
import type { FontData, Inspection, Pdf, Problem, Reply, Request, TextItem, Typeset } from './protocol';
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

function putFonts(engine: Engine, fonts: readonly FontData[]) {
  for (const font of fonts) if (!engine.putFont(font.name, 'data' in font ? font.data : joinSlices(font.slices, font))) throw new TypesetError(`font ${font.name} cannot be read`);
}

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
      putFonts(engine, request.fonts);
      for (const { path, data } of request.images) engine.putFile(path, data);
      const warnings = compile(engine, request.sheet);
      run += 1;
      return { run, warnings, inspection: JSON.parse(engine.inspect()) as Inspection } satisfies Typeset;
    }
    case 'page': {
      const svg = request.run === run ? engine.pageSvg(request.page) : undefined;
      return svg === undefined ? null : { svg, text: JSON.parse(engine.pageText(request.page)) as TextItem[] };
    }
    case 'bad-images': {
      // Sets each picture alone. The main source goes back in afterwards, whatever happened.
      const bad = request.paths.filter((path) => {
        engine.putFile('/main.typ', encode(`#image(${JSON.stringify(path)}, width: 10pt)`));
        return (JSON.parse(engine.compile()) as { errors: Problem[] }).errors.length > 0;
      });
      engine.putFile('/main.typ', encode(template));
      current = '';
      return bad;
    }
    case 'pdf': {
      const shown = current;
      putFonts(engine, request.fonts);
      const own = request.sheet !== shown || request.fonts.length > 0;
      try {
        if (own) compile(engine, request.sheet);
        return { data: engine.pdf(JSON.stringify(request.options)) as Uint8Array<ArrayBuffer>, inspection: JSON.parse(engine.inspect()) as Inspection } satisfies Pdf;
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
