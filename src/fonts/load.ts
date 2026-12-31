import type { ArticleLanguage } from '../document/model';
import type { FontId } from '../master/model';
import { cssFont } from '../layout/measure';
import type { Font, LayoutResult } from '../layout/model';
import { familyList, fontGroupOf, loadFontCss, type FontGroup } from './catalog';

/**
 * Bundled fonts are cut into hundreds of slices by Unicode range. This module finds the slices a layout uses
 * and loads exactly those, so line breaks are measured with the real font and never with a fallback.
 */

type Ranges = readonly (readonly [number, number])[];

/** Coverage of a family from the ranges its slices declare. */
const coverage = new Map<string, Ranges>();
const loadedGroups = new Set<FontGroup>();
/** Characters known to be loaded, per CSS font of a single family. */
const ready = new Map<string, Set<string>>();

function readCoverage() {
  const ranges = new Map<string, [number, number][]>();
  document.fonts.forEach((face) => {
    if (face.weight !== '400' && face.weight !== 'normal') return;
    const family = face.family.replace(/^["']|["']$/g, '');
    let list = ranges.get(family);
    if (!list) ranges.set(family, (list = []));
    list.push(...parseUnicodeRange(face.unicodeRange));
  });
  for (const [family, list] of ranges) coverage.set(family, mergeRanges(list));
}

export function parseUnicodeRange(value: string): [number, number][] {
  return value.split(',').flatMap((part): [number, number][] => {
    const match = /^\s*U\+([0-9a-f]+)(\?*)(?:-([0-9a-f]+))?\s*$/i.exec(part);
    if (!match) return [];
    const [, start = '', wildcards = '', end] = match;
    const from = parseInt(start + '0'.repeat(wildcards.length), 16);
    return [[from, end ? parseInt(end, 16) : parseInt(start + 'f'.repeat(wildcards.length), 16)]];
  });
}

/** Slices of one family may declare the same character twice; `covers` needs ranges sorted and apart. */
export function mergeRanges(ranges: readonly [number, number][]): [number, number][] {
  const merged: [number, number][] = [];
  for (const [from, to] of ranges.toSorted((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to);
    else merged.push([from, to]);
  }
  return merged;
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

async function loadGroup(group: FontGroup) {
  if (loadedGroups.has(group)) return;
  await loadFontCss[group]();
  loadedGroups.add(group);
  readCoverage();
}

export interface FontReport {
  /** Something new was loaded: earlier measurements are out of date. */
  changed: boolean;
  /** Characters none of the bundled fonts contains. */
  missing: string[];
  /** Font files that could not be fetched. */
  failed: boolean;
}

/** Loads the first fonts a language needs before anything is measured. */
export async function prepareFonts(fonts: readonly FontId[], language: ArticleLanguage): Promise<void> {
  const families = fonts.flatMap((font) => [...familyList(font, language, false).slice(0, 2)]);
  await Promise.all([...new Set(families.map(fontGroupOf))].map(loadGroup));
}

export async function ensureFonts(layout: LayoutResult): Promise<FontReport> {
  const wanted = new Map<Font, Set<string>>();
  for (const page of layout.pages) {
    for (const item of page.items) {
      if (item.type !== 'text') continue;
      for (const fragment of item.line.fragments) {
        let chars = wanted.get(fragment.font);
        if (!chars) wanted.set(fragment.font, (chars = new Set()));
        for (const char of fragment.text) chars.add(char);
      }
    }
  }
  let changed = false;
  let failed = false;
  const missing = new Set<string>();
  const jobs: Promise<unknown>[] = [];
  for (const [font, chars] of wanted) {
    let rest = [...chars];
    for (const family of font.families) {
      if (!rest.length) break;
      const group = fontGroupOf(family);
      if (!loadedGroups.has(group)) {
        await loadGroup(group);
        changed = true;
      }
      const ranges = coverage.get(family) ?? [];
      const here = rest.filter((char) => covers(ranges, char.codePointAt(0)!));
      rest = rest.filter((char) => !here.includes(char));
      const css = cssFont({ ...font, families: [family] }, '16px');
      let done = ready.get(css);
      if (!done) ready.set(css, (done = new Set()));
      const fresh = here.filter((char) => !done.has(char));
      if (!fresh.length) continue;
      changed = true;
      jobs.push(
        document.fonts.load(css, fresh.join('')).then(
          () => fresh.forEach((char) => done.add(char)),
          () => (failed = true),
        ),
      );
    }
    rest.filter((char) => char.trim()).forEach((char) => missing.add(char));
  }
  await Promise.all(jobs);
  return { changed, missing: [...missing], failed };
}
