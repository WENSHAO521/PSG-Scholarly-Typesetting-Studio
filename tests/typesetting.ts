import 'fake-indexeddb/auto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vi } from 'vitest';
import { emptyArticle, type Article, type Block } from '../src/document/model';
import type { Adjustments, JournalMaster, LayoutStyle } from '../src/master/model';
import { PRESETS } from '../src/master/presets';
import type { Project } from '../src/project/model';
import { createProject } from '../src/project/model';
import { initSync } from '../src/typeset/engine/typst_engine.js';
import type { Request, TextItem } from '../src/typeset/protocol';
import { startEngine } from '../src/typeset/service';

/** The real engine and the real fonts, without a browser: requests are answered directly, and bundled files are read from disk. */

initSync({ module: readFileSync('src/typeset/engine/typst_engine_bg.wasm') });
export const engine = startEngine();
vi.mock('../src/typeset/typesetter', () => ({
  // As in the browser, an answer arrives later and a failure is a rejected promise.
  ask: (request: Request) => Promise.resolve().then(() => engine(request)),
  onRestart: () => undefined,
}));
vi.stubGlobal('fetch', (url: string) => Promise.resolve(new Response(readFileSync(url.startsWith('file:') ? new URL(url) : `.${url.split('?')[0]}`))));
const { produce, producePdf } = await import('../src/typeset/produce');
export { produce, producePdf };

export type Produced = NonNullable<Awaited<ReturnType<typeof produce>>>;
export const PLACEHOLDERS = { title: 'Title', image: 'No image' };

type Style = { [K in keyof LayoutStyle]?: LayoutStyle[K] extends object ? Partial<LayoutStyle[K]> : LayoutStyle[K] };
export function master(id: (typeof PRESETS)[number]['id'], change: Style = {}): JournalMaster {
  const made = structuredClone(PRESETS.find((p) => p.id === id)!) as JournalMaster;
  for (const [key, value] of Object.entries(change)) Object.assign(made.style, { [key]: typeof value === 'object' ? { ...(made.style[key as 'page'] as object), ...value } : value });
  return made;
}
export function project(article: Article, options: { master?: JournalMaster; adjustments?: Adjustments } = {}): Project {
  return { ...createProject({ name: 'Test', language: article.language, master: options.master ?? master('builtin:classic'), article }), adjustments: options.adjustments ?? {} };
}
export async function set(article: Article, options: Parameters<typeof project>[1] = {}) {
  const made = project(article, options);
  const produced = (await produce(made, PLACEHOLDERS))!;
  return { project: made, produced, pages: produced.inspection.pages, regions: produced.inspection.regions, text: readPages(produced) };
}
export const textOf = (run: number, page: number) => (engine({ type: 'page', run, page }) as { text: TextItem[] }).text;
/** The words of every page, in the order they are drawn. */
export const readPages = (produced: Produced) => produced.inspection.pages.map((_, i) => textOf(produced.run, i));
export const words = (items: readonly TextItem[][]) => items.flat().map((i) => i.text).join(' ');

export const paragraph = (id: string, words: number): Block => ({ id, type: 'paragraph', content: [{ text: Array.from({ length: words }, (_, i) => `word${i}`).join(' ') }] });
export const article = (body: Block[], change: Partial<Article> = {}): Article => ({ ...emptyArticle('en'), title: [{ text: 'A title' }], body, ...change });

/** Poppler reads the file, so the tests do not judge the engine by its own account. */
export function readPdf(data: Uint8Array) {
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-')), 'article.pdf');
  writeFileSync(file, data);
  const text = execFileSync('pdftotext', ['-enc', 'UTF-8', file, '-'], { encoding: 'utf8' });
  const fonts = execFileSync('pdffonts', [file], { encoding: 'utf8' }).trim().split('\n').slice(2).map((line) => {
    // The columns after the name are fixed words: encoding, embedded, subset, Unicode map, object.
    const [, name, embedded, subset, unicode] = /^(\S+)\s.*?\s(yes|no)\s+(yes|no)\s+(yes|no)\s+\d+\s+\d+$/.exec(line)!;
    return { name: name!, embedded: embedded === 'yes', subset: subset === 'yes', unicode: unicode === 'yes' };
  });
  const info = Object.fromEntries(execFileSync('pdfinfo', [file], { encoding: 'utf8' }).trim().split('\n').map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]));
  return { file, text, pages: text.split('\f').slice(0, -1), fonts, info };
}
