import type { FontData, FontFace } from '../typeset/protocol';
import { ask, onRestart } from '../typeset/typesetter';
import { FILES, SCRIPTS, SLICES } from './catalog';
import { useFonts } from './local';
import { covers, parseUnicodeRange, type Ranges } from './ranges';

/**
 * Finds the font files an article needs and hands them to the typesetting worker. Latin fonts are whole files.
 * Chinese and Korean ones are cut into about a hundred slices by Unicode range, of which only those in use are fetched.
 */

const files = new Map<string, Promise<Uint8Array>>();
function fetchFile(url: string): Promise<Uint8Array> {
  let file = files.get(url);
  if (!file) {
    file = fetch(url).then(
      async (response) => {
        if (!response.ok) throw new FontsFailed(`${response.status}`);
        return new Uint8Array(await response.arrayBuffer());
      },
      () => {
        throw new FontsFailed('no connection');
      },
    );
    // A later run may try again.
    file.catch(() => files.delete(url));
    files.set(url, file);
  }
  return file;
}
/** A bundled font file could not be fetched, usually because the connection is gone. */
export class FontsFailed extends Error {}

const coverage = new Map<string, Promise<Ranges>>();
function coverageOf(family: string): Promise<Ranges> {
  let known = coverage.get(family);
  if (!known) {
    known = fetchFile(FILES[family]!.upright).then((data) => ask<FontFace[]>({ type: 'fonts', data })).then((faces) => faces[0]!.coverage);
    known.catch(() => coverage.delete(family));
    coverage.set(family, known);
  }
  return known;
}

/** What the worker has: whole fonts by name, and of sliced fonts the slices, by family and weight. */
const sent = new Map<string, Set<string>>();
onRestart(() => sent.clear());

/**
 * Characters that were missing on a page although a slice claimed them: the published ranges name some that the fonts lack.
 * Every further font is tried for these.
 */
const doubted = new Set<number>();
/** Returns whether another try can find more. */
export function doubt(missing: readonly string[]): boolean {
  const before = doubted.size;
  for (const text of missing) for (const c of text) if (c.trim()) doubted.add(c.codePointAt(0)!);
  return doubted.size > before;
}

export type Characters = Record<400 | 700, ReadonlySet<string>>;

/**
 * What to send so that every character has its font. `orders` list families in the order they are tried.
 * With `exact` the joined fonts hold this article's slices and no others, so a PDF does not depend on what was open before.
 */
export async function fontsFor(orders: readonly (readonly string[])[], characters: Characters, exact = false): Promise<{ fonts: FontData[]; dropped: string[]; done: () => void }> {
  const sliced = new Map<string, Set<string>>();
  const whole = new Map<string, () => Promise<{ name: string; data: Uint8Array }[]>>();
  const local = useFonts.getState().families;
  for (const order of orders) {
    for (const weight of [400, 700] as const) {
      let rest = [...characters[weight]].map((c) => c.codePointAt(0)!);
      // Fonts for other scripts look at everything the whole fonts lack, whatever a slice claims.
      const claimed = new Set<number>();
      const without = (ranges: Ranges) => (rest = rest.filter((c) => !covers(ranges, c)));
      for (const family of order) {
        const own = local.get(family);
        const script = SCRIPTS.find((s) => s.family === family);
        if (own) {
          for (const { id, bytes } of own.files) whole.set(`local ${id}`, () => Promise.resolve([{ name: `local ${id}`, data: bytes }]));
          without(own.faces.reduce((best, f) => (f.coverage.length > best.length ? f.coverage : best), own.faces[0]!.coverage));
        } else if (FILES[family]) {
          const { upright, italic } = FILES[family];
          whole.set(family, () => Promise.all([upright, ...(italic ? [italic] : [])].map(async (url) => ({ name: url.slice(url.lastIndexOf('/') + 1), data: await fetchFile(url) }))));
          without(await coverageOf(family));
        } else if (script) {
          if (!rest.some((c) => covers(script.ranges, c))) continue;
          whole.set(family, async () => [{ name: family, data: await fetchFile(script.file) }]);
          without(script.ranges);
        } else {
          const found = new Set<number>();
          const wanted = rest.filter((c) => !claimed.has(c));
          if (!wanted.length) continue;
          for (const { key, ranges } of (await loadSlices(family)).list) {
            const here = wanted.filter((c) => covers(ranges, c));
            if (!here.length) continue;
            here.forEach((c) => found.add(c));
            const name = `${family}-${weight}`;
            sliced.set(name, (sliced.get(name) ?? new Set()).add(key));
          }
          for (const c of found) if (!doubted.has(c)) claimed.add(c);
        }
      }
    }
  }
  const fonts: FontData[] = [];
  const marks: (() => void)[] = [];
  for (const [key, load] of whole) {
    if (sent.has(key)) continue;
    fonts.push(...(await load()));
    marks.push(() => sent.set(key, new Set()));
  }
  for (const [name, keys] of sliced) {
    const known = sent.get(name) ?? new Set();
    if (exact ? keys.size === known.size && [...keys].every((k) => known.has(k)) : [...keys].every((k) => known.has(k))) continue;
    const at = name.lastIndexOf('-');
    const [family, weight] = [name.slice(0, at), name.slice(at + 1)];
    const { list, url } = await loadSlices(family);
    const all = exact ? keys : new Set([...known, ...keys]);
    // In the order of the family, not of loading, so the same article always gives the same font.
    const data = await Promise.all(list.filter(({ key }) => all.has(key)).map(({ key }) => fetchFile(url(key, weight))));
    fonts.push({ name, slices: data, family, weight: Number(weight) });
    marks.push(() => sent.set(name, all));
  }
  const dropped = [...sent.keys()].filter((key) => key.startsWith('local ') && ![...local.values()].some((f) => f.files.some(({ id }) => key === `local ${id}`)));
  marks.push(() => dropped.forEach((key) => sent.delete(key)));
  return { fonts, dropped, done: () => marks.forEach((mark) => mark()) };
}

const families = new Map<string, Promise<{ list: { key: string; ranges: Ranges }[]; url: (key: string, weight: string) => string }>>();
function loadSlices(family: string) {
  let loaded = families.get(family);
  if (!loaded) {
    loaded = SLICES[family]!().then(({ default: { ranges, files: urls } }) => {
      const byName = new Map(Object.entries(urls).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1), url]));
      const slug = family.toLowerCase().replaceAll(' ', '-');
      return {
        list: Object.entries(ranges).map(([key, value]) => ({ key: key.replace(/[[\]]/g, ''), ranges: parseUnicodeRange(value).sort((a, b) => a[0] - b[0]) })),
        url: (key, weight) => byName.get(`${slug}-${key}-${weight}-normal.woff`)!,
      };
    });
    loaded.catch(() => families.delete(family));
    families.set(family, loaded);
  }
  return loaded;
}
