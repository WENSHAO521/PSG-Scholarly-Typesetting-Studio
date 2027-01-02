import { forPage, type Styled } from '../citation/apply';
import { fontsFor, type Characters } from '../fonts/load';
import { loadLocalFonts, useFonts } from '../fonts/local';
import type { Project } from '../project/model';
import { projectResources } from '../project/model';
import { canPrint, colourSpace } from '../resources/resource';
import { loadResource } from '../storage/db';
import type { Inspection, Pdf, Region, Typeset } from './protocol';
import { BLANK, describe, imageFile, MM, type Placeholders, type Sheet, type SheetOptions } from './sheet';
import { ask, onRestart } from './typesetter';

/** From a project to finished pages and PDF files. Preview and PDF start from the same description, so they cannot drift apart. */

export interface Produced extends Typeset {
  /** How the article was arranged, needed to set it the same way again. */
  options: SheetOptions;
  sheet: string;
  /** The article as its citation style words it. Null without one. */
  styled: Styled | null;
}

const imagesSent = new Set<string>();
onRestart(() => imagesSent.clear());
/** Pictures made for printing inks, found when they were read. */
const inks = new Set<string>();
/** Pictures the engine has already refused. */
const unreadable = new Set<string>();

/**
 * Every character in the sheet, split by weight, because each weight of a Chinese or Korean font is a file of its own,
 * and by language, because parts in another language look for their characters in another order. The article's own is ''.
 */
export function characters(sheet: Sheet): Map<string, Characters> {
  const sets = new Map<string, Record<400 | 700, Set<string>>>();
  const walk = (value: unknown, weight: 400 | 700, capitals = false, locale = '') => {
    if (typeof value === 'string') {
      const set = sets.get(locale) ?? { 400: new Set<string>(), 700: new Set<string>() };
      sets.set(locale, set);
      for (const c of capitals ? value + value.toUpperCase() : value) set[weight].add(c);
    } else if (Array.isArray(value)) for (const v of value) walk(v, weight, capitals, locale);
    else if (value && typeof value === 'object') {
      const own = 'weight' in value ? (value.weight as 400 | 700) : 'bold' in value ? 700 : weight;
      for (const v of Object.values(value)) walk(v, own, capitals || 'capitals' in value, 'locale' in value ? (value.locale as string) : locale);
    }
  };
  walk({ sections: sheet.sections, running: sheet.running, fixed: sheet.fixed, foot: sheet.firstFoot }, 400);
  walk(sheet.watermark, 700);
  return sets;
}

const families = (order: unknown) => [...new Set((order as (string | { name: string })[]).map((f) => (typeof f === 'string' ? f : f.name)))];
const fontsOf = (sheet: Sheet, exact?: boolean) => {
  const { math, ...own } = sheet.fonts as Record<string, unknown>;
  const locales = sheet.locales as Record<string, { fonts: Record<string, unknown> }>;
  return fontsFor([...characters(sheet)].map(([locale, used]) => ({ orders: [...Object.values(locales[locale]?.fonts ?? own), math].map(families), characters: used })), exact);
};

/** The engine reads PNG, JPEG, GIF and WebP. */
async function asPng(bytes: Uint8Array<ArrayBuffer>, type: string): Promise<Uint8Array> {
  const bitmap = await createImageBitmap(new Blob([bytes], { type }));
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
}

async function imagesOf(project: Project) {
  const undrawable = new Map<string, string | null>();
  const images: { path: string; data: Uint8Array }[] = [];
  for (const id of projectResources(project)) {
    if (id === project.origin?.resource || imagesSent.has(id)) continue;
    if (unreadable.has(id)) {
      undrawable.set(id, null);
      continue;
    }
    const resource = await loadResource(id);
    if (resource && colourSpace(resource.bytes) === 'cmyk') inks.add(id);
    if (!resource) undrawable.set(id, null);
    else if (!canPrint(resource.type)) undrawable.set(id, resource.type.replace(/^image\//, '').toUpperCase());
    else {
      const data = resource.type === 'image/bmp' ? await asPng(resource.bytes, resource.type).catch(() => null) : resource.type === 'image/tiff' ? await import('../resources/tiff').then(({ tiffToPng }) => tiffToPng(resource.bytes)).catch(() => null) : resource.bytes;
      if (data) images.push({ path: imageFile(id), data });
      else undrawable.set(id, resource.type === 'image/tiff' ? 'TIFF' : 'BMP');
    }
  }
  return { undrawable, images };
}

/**
 * Fonts are sent as what is missing in the worker, so finding that out, sending it and noting it down must not be mixed
 * between an article and a master that is being previewed.
 */
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const mine = turn.then(work, work);
  turn = mine.catch(() => undefined);
  return mine;
}

/** How often the arrangement of pages may change after seeing the result. */
const MAX_ROUNDS = 6;

/** Null when `still` says the result is no longer wanted. With `pictures` the pages on screen stay what they are, see protocol.ts. */
export async function produce(project: Project, placeholders: Placeholders | null, still: () => boolean = () => true, pictures?: number): Promise<Produced | null> {
  await loadLocalFonts();
  const { project: page, styled } = await forPage(project);
  const { undrawable, images } = await imagesOf(project);
  const options: SheetOptions = { placeholders, watermark: null, undrawable, cmyk: inks, localFonts: useFonts.getState().families };
  const attempt = async (): Promise<Produced | 'again' | null> => {
    if (!still()) return null;
    const sheet = describe(page.article, page.master, page.adjustments, options);
    const { fonts, dropped, done } = await fontsOf(sheet);
    if (!still()) return null;
    const text = JSON.stringify(sheet);
    const idOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
    const fresh = images.filter(({ path }) => !imagesSent.has(idOf(path)) && !undrawable.has(idOf(path)));
    const result = await ask<Typeset>({ type: 'typeset', sheet: text, fonts, images: fresh, dropped, ...(pictures === undefined ? {} : { pictures }) }).catch(async (error: unknown) => {
      // A picture the engine cannot decode must not take the whole article with it.
      const bad = fresh.length ? await ask<string[]>({ type: 'bad-images', paths: fresh.map((i) => i.path) }) : [];
      if (!bad.length) throw error;
      for (const path of bad) {
        const id = idOf(path);
        unreadable.add(id);
        undrawable.set(id, null);
      }
      return null;
    });
    if (!result) return 'again';
    done();
    fresh.forEach(({ path }) => imagesSent.add(idOf(path)));
    return { ...result, options: { ...options }, sheet: text, styled };
  };
  const run = async (): Promise<Produced | null> => {
    for (;;) {
      const made = await inTurn(attempt);
      if (made !== 'again') return made;
    }
  };

  let best = await run();
  for (let round = 1; best && still() && round < MAX_ROUNDS && rearrange(best.inspection, project, options); round += 1) best = await run();
  if (!best || !still()) return null;
  const balance = project.master.style.page.balance ? levelling(best.inspection, project) : null;
  if (balance === null) return best;
  const pages = best.inspection.pages.length;
  const unbalanced = { ...options };
  // The estimate can be a few lines short, because lines and blocks do not divide evenly.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    options.balance = balance - attempt * project.master.style.body.size * project.master.style.body.leading;
    if (options.balance < 24) break;
    const tried = await run();
    if (!tried || !still()) return null;
    if (tried.inspection.pages.length === pages && !spills(tried.inspection, project)) return tried;
  }
  Object.assign(options, { balance: undefined }, unbalanced);
  return run();
}

/** Looks for parts that do not fit where they were put. Returns whether the article has to be set again. */
function rearrange(inspection: Inspection, project: Project, options: SheetOptions): boolean {
  const { pages, regions } = inspection;
  const { page } = project.master.style;
  if (page.columns === 1) return false;
  const height = pages[0]!.height;
  const bottom = height - page.margins.bottom * MM;
  let changed = false;
  const { authors, front: look } = project.master.style;
  // Only what the master really puts above the columns.
  const front = new Set(['title', 'abstract', 'keywords', ...(authors.place !== 'end' ? ['authors'] : []), ...(look.rights === 'foot' || look.dates === 'end' ? [] : ['publication'])]);
  if (!options.frontAlone && regions.some((r) => (front.has(r.id) || r.id.startsWith('translations~')) && r.page === 0 && r.y + r.height > bottom - 0.12 * height)) {
    options.frontAlone = true;
    changed = true;
  }
  if (page.columns === 3 && look.over === 'two' && !options.frontAlone) {
    if (!options.corner || (options.corner !== 'none' && !isClear(inspection, project, front))) {
      const [before, ...others] = options.corner ? options.corner.others : cornersFor(inspection, project);
      options.corner = before ? { before, others } : 'none';
      changed = true;
    }
  }
  const tables = new Set(project.article.body.filter((b) => b.type === 'table' && project.adjustments[b.id]?.span).map((b) => `block:${b.id}`));
  const long = regions.filter((r) => tables.has(r.id) && r.y + r.height > bottom + 2).map((r) => r.id.slice(6));
  if (long.length) {
    options.longTables = new Set([...(options.longTables ?? []), ...long]);
    changed = true;
  }
  return changed;
}

/** Where the columns begin, in points from the left edge of an odd page. */
function columnsOf({ master }: Project): number[] {
  const { columns, margins, gutter, width } = master.style.page;
  const column = (width - margins.left - margins.right - gutter * (columns - 1)) / columns;
  return Array.from({ length: columns }, (_, i) => (margins.left + i * (column + gutter)) * MM);
}

/**
 * Front matter over the first two of three columns needs the head of the second one kept free. The room is claimed between two
 * blocks from where on it no longer fits into the first column: the last that begins there, or the first of the second column.
 */
function cornersFor({ regions }: Inspection, project: Project): string[] {
  const { page } = project.master.style;
  const [, second, third] = columnsOf(project) as [number, number, number];
  const body = regions.filter((r) => r.page === 0 && r.id.startsWith('block:') && r.x < third - 6);
  const inFirst = body.filter((r) => r.x < second - 6);
  if (!inFirst.length) return [];
  const need = Math.min(...inFirst.map((r) => r.y)) - (page.firstTop ?? page.margins.top) * MM;
  const end = Math.max(...inFirst.map((r) => r.y + r.height));
  const last = inFirst.filter((r) => end - r.y < need).sort((a, b) => b.y - a.y)[0];
  const started = new Set(inFirst.map((r) => r.id));
  const next = body.filter((r) => r.x > second - 6 && !started.has(r.id)).sort((a, b) => a.y - b.y)[0];
  return [last, next].flatMap((r) => (r ? [r.id] : []));
}

/** Whether the text of the second column begins below the front matter that reaches over it. */
function isClear({ regions }: Inspection, project: Project, front: ReadonlySet<string>): boolean {
  const [, second, third] = columnsOf(project) as [number, number, number];
  const first = regions.filter((r) => r.page === 0);
  const end = Math.max(0, ...first.filter((r) => front.has(r.id)).map((r) => r.y + r.height));
  return first.filter((r) => isText(r) && !front.has(r.id) && r.x > second - 3 && r.x < third - 3).every((r) => r.y > end - 1);
}

const isText = (r: Region) => !r.id.startsWith('~');

/** Columns of text on the last page: where they start, and where each of them ends. */
function lastColumns({ pages, regions }: Inspection, project: Project) {
  const { columns, margins, gutter } = project.master.style.page;
  const last = pages.length - 1;
  const { width, height } = pages[last]!;
  const column = (width - (margins.left + margins.right) * MM - gutter * MM * (columns - 1)) / columns;
  const on = regions.filter((r) => r.page === last && isText(r));
  const inColumn = on.filter((r) => r.width <= column + 3);
  const top = Math.max(margins.top * MM, ...on.filter((r) => r.width > column + 3).map((r) => r.y + r.height));
  const ends = Array.from({ length: columns }, (_, i) => {
    const x = margins.left * MM + i * (column + gutter * MM);
    return Math.max(top, ...inColumn.filter((r) => r.x > x - 6 && r.x < x + column).map((r) => r.y + r.height));
  });
  return { on, inColumn, top, ends, bottom: height - margins.bottom * MM };
}

/** Room to leave at the foot of the last page so its columns end level. Null when there is nothing to gain. */
function levelling(inspection: Inspection, project: Project): number | null {
  const { page } = project.master.style;
  const last = inspection.pages.length - 1;
  if (page.columns === 1 || page.facing || (page.backColumns === 'one' && project.article.references.length)) return null;
  const { on, inColumn, top, ends, bottom } = lastColumns(inspection, project);
  if (last === 0 && page.columns === 3 && project.master.style.front.over === 'two') return null;
  // The foot of the first page is taken by the licence.
  const { front, authors } = project.master.style;
  if (last === 0 && (front.rights === 'foot' || (authors.details !== 'under' && authors.place !== 'end'))) return null;
  // Footnotes and things over several columns already shape the page.
  if (!inColumn.length || on.some((r) => r.id.startsWith('note:')) || (last > 0 && inColumn.length !== on.length)) return null;
  const used = ends.reduce((sum, end) => sum + end - top, 0);
  const level = top + used / page.columns;
  return Math.max(...ends) - level < project.master.style.body.size * 3 ? null : bottom - level - project.master.style.body.size * 1.5;
}

/** Whether levelling the columns pushed something below the room left for them. */
const spills = (inspection: Inspection, project: Project) => {
  const { ends, bottom } = lastColumns(inspection, project);
  return ends.some((end) => end > bottom + 1);
};

// -------------------------------------------------------------------- PDF

export interface PdfRequest {
  /** Across every page, for proofs. */
  watermark: string | null;
  pages: [number, number][];
  standards: string[];
}

/** The pages on screen as a PDF file. The same state of a project always gives the same file. */
export const producePdf = (project: Project, shown: Produced, request: PdfRequest): Promise<Pdf & { matches: boolean }> => inTurn(() => exportPdf(project, shown, request));
async function exportPdf(project: Project, shown: Produced, request: PdfRequest): Promise<Pdf & { matches: boolean }> {
  const { project: page } = await forPage(project);
  const sheet = describe(page.article, page.master, page.adjustments, { ...shown.options, placeholders: shown.options.placeholders && BLANK, watermark: request.watermark });
  const { fonts, done } = await fontsOf(sheet, true);
  const made = new Date(project.updatedAt);
  const pdf = await ask<Pdf>({
    type: 'pdf',
    sheet: JSON.stringify(sheet),
    fonts,
    options: {
      standards: request.standards,
      pages: request.pages,
      ident: project.id,
      creator: `PSG Scholarly Typesetting Studio ${__APP_VERSION__}`,
      timestamp: [made.getUTCFullYear(), made.getUTCMonth() + 1, made.getUTCDate(), made.getUTCHours(), made.getUTCMinutes(), made.getUTCSeconds()],
    },
  });
  done();
  // Where the screen shows a placeholder, the file has a blank of the same size, and the rest still has to stand in the same place.
  const blanks = JSON.stringify({ ...sheet, watermark: null }) !== shown.sheet;
  return { ...pdf, matches: samePages(shown.inspection, pdf.inspection, blanks) };
}

function samePages(a: Inspection, b: Inspection, blanks: boolean): boolean {
  const places = ({ regions }: Inspection, page: number) => regions.filter((r) => r.page === page && !r.id.startsWith('~')).map((r) => `${r.id} ${r.x.toFixed(1)} ${r.y.toFixed(1)}`).join();
  return a.pages.length === b.pages.length && a.pages.every((page, i) => page.digest === b.pages[i]!.digest || (blanks && places(a, i) === places(b, i)));
}
