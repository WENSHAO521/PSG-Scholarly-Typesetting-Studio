import type { FontData, FontFace } from '../typeset/protocol';
import { ask, onRestart } from '../typeset/typesetter';
import { FILES, SLICES } from './catalog';

/**
 * Finds the font files an article needs and hands them to the typesetting worker. Latin fonts are whole files.
 * Chinese and Korean ones are cut into about a hundred slices by Unicode range, of which only those in use are fetched.
 */

type Ranges = readonly (readonly [number, number])[];

export function parseUnicodeRange(value: string): [number, number][] {
  return value.split(',').flatMap((part): [number, number][] => {
    const match = /^\s*U\+([0-9a-f]+)(\?*)(?:-([0-9a-f]+))?\s*$/i.exec(part);
    if (!match) return [];
    const [, start = '', wildcards = '', end] = match;
    const from = parseInt(start + '0'.repeat(wildcards.length), 16);
    return [[from, end ? parseInt(end, 16) : parseInt(start + 'f'.repeat(wildcards.length), 16)]];
  });
}

export function covers(ranges: Ranges, codePoint: number): boolean {
  let low = 0;
  let high = ranges.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const [from, to] = ranges[middle]!;
    if (codePoint < from) high = middle - 1;
    else if (codePoint > to) low = middle + 1;
    else return true;
  }
  return false;
}

const files = new Map<string, Promise<Uint8Array>>();
function fetchFile(url: string): Promise<Uint8Array> {
  let file = files.get(url);
  if (!file) {
    file = fetch(url).then(async (response) => {
      if (!response.ok) throw new Error(`font file ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    });
    // A later layout may try again.
    file.catch(() => files.delete(url));
    files.set(url, file);
  }
  return file;
}

const coverage = new Map<string, Promise<Ranges>>();
/** Slices the worker has, by family and weight. */
const sent = new Map<string, Set<string>>();
onRestart(() => sent.clear());

export type Characters = Record<400 | 700, ReadonlySet<string>>;

/** What to send so that every character has its font. `order` lists families in the order they are tried. */
export async function fontsFor(orders: readonly (readonly string[])[], characters: Characters): Promise<{ fonts: FontData[]; done: () => void }> {
  const wanted = new Map<string, Set<string>>();
  const whole: string[] = [];
  for (const order of orders) {
    for (const weight of [400, 700] as const) {
      let rest = [...characters[weight]];
      for (const family of order) {
        const file = FILES[family];
        if (file) {
          if (!whole.includes(family)) whole.push(family);
          if (!coverage.has(family)) coverage.set(family, fetchFile(file.upright).then((data) => ask<FontFace[]>({ type: 'fonts', data })).then((faces) => faces[0]!.coverage));
          const ranges = await coverage.get(family)!.catch((error: unknown) => {
            coverage.delete(family);
            throw error;
          });
          rest = rest.filter((c) => !covers(ranges, c.codePointAt(0)!));
          continue;
        }
        if (!rest.length) break;
        const slices = await loadSlices(family);
        const found = new Set<string>();
        for (const { key, ranges } of slices.list) {
          const here = rest.filter((c) => covers(ranges, c.codePointAt(0)!));
          if (!here.length) continue;
          here.forEach((c) => found.add(c));
          const name = `${family}-${weight}`;
          wanted.set(name, (wanted.get(name) ?? new Set()).add(key));
        }
        rest = rest.filter((c) => !found.has(c));
      }
    }
  }
  const fonts: FontData[] = [];
  const marks: (() => void)[] = [];
  for (const family of whole) {
    if (sent.has(family)) continue;
    const { upright, italic } = FILES[family]!;
    for (const url of [upright, italic]) if (url) fonts.push({ name: url, data: await fetchFile(url) });
    marks.push(() => sent.set(family, new Set()));
  }
  for (const [name, keys] of wanted) {
    const known = sent.get(name) ?? new Set();
    if ([...keys].every((k) => known.has(k))) continue;
    const at = name.lastIndexOf('-');
    const [family, weight] = [name.slice(0, at), name.slice(at + 1)];
    const { list, url } = await loadSlices(family);
    const all = new Set([...known, ...keys]);
    // In the order of the family, not of loading, so the same article always gives the same font.
    const data = await Promise.all(list.filter(({ key }) => all.has(key)).map(({ key }) => fetchFile(url(key, weight))));
    fonts.push({ name, slices: data, family, weight: Number(weight) });
    marks.push(() => sent.set(name, all));
  }
  return { fonts, done: () => marks.forEach((mark) => mark()) };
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
    families.set(family, loaded);
  }
  return loaded;
}
