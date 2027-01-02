import { describeFonts, Engine } from './engine/typst_engine.js';
import { joinSlices } from '../fonts/sfnt';
import type { FontData, Inspection, Pdf, Problem, Request, TextItem, Typeset } from './protocol';
import template from './template.typ?raw';

/** What the typesetting engine does for each request. The worker runs this in the browser, and the tests run it directly. */

const encode = (text: string) => new TextEncoder().encode(text);
let run = 0;
/** What the last document was made from, so a PDF of the same article needs no second run. */
let current = '';

/** Call once, after the engine's module is loaded. Returns the function that answers requests. */
export function startEngine(): (request: Request) => unknown {
  const engine = new Engine();
  engine.putFile('/main.typ', encode(template));
  return (request) => answer(engine, request);
}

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
  // Fonts are listed for every script, and only those in use are loaded.
  return warnings.filter((w) => !w.message.startsWith('unknown font family'));
}

/** The preview goes on reading the document it was showing. */
function back(engine: Engine, shown: string) {
  if (shown) compile(engine, shown);
}

function answer(engine: Engine, request: Request): unknown {
  switch (request.type) {
    case 'typeset': {
      for (const name of request.dropped) engine.dropFont(name);
      putFonts(engine, request.fonts);
      for (const { path, data } of request.images) engine.putFile(path, data);
      if (request.pictures !== undefined) {
        const shown = current;
        try {
          const warnings = compile(engine, request.sheet);
          const inspection = JSON.parse(engine.inspect()) as Inspection;
          return { run: 0, warnings, inspection, pictures: inspection.pages.slice(0, request.pictures).map((_, i) => engine.pageSvg(i)!) } satisfies Typeset;
        } finally {
          back(engine, shown);
        }
      }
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
      back(engine, current);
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
        if (own) back(engine, shown);
      }
    }
    case 'fonts':
      return JSON.parse(describeFonts(request.data)) as unknown;
  }
}
