// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ARTICLE_LANGUAGES } from '../src/document/model';
import { familyList, fontGroupOf } from '../src/fonts/catalog';
import { covers, mergeRanges, parseUnicodeRange } from '../src/fonts/load';
import { FONT_IDS } from '../src/master/model';

/** Family names declared by each bundled style sheet, following its @import lines. */
const declared = new Map(
  readdirSync('src/fonts')
    .filter((f) => f.endsWith('.css'))
    .map((f) => {
      const css = [...readFileSync(`src/fonts/${f}`, 'utf8').matchAll(/'(@fontsource\/[^']+)'/g)].map(([, path]) => readFileSync(`node_modules/${path}`, 'utf8')).join('\n');
      return [f.replace('.css', ''), css];
    }),
);

describe('bundled fonts', () => {
  it('declares every family the catalogue can ask for, in the group that is loaded for it', () => {
    for (const font of FONT_IDS) for (const language of ARTICLE_LANGUAGES) for (const eastAsian of [true, false]) for (const family of familyList(font, language, eastAsian)) expect(declared.get(fontGroupOf(family))).toContain(`font-family: '${family}'`);
  });

  it('reads unicode-range descriptors', () => {
    expect(parseUnicodeRange('U+0-7F, U+4E2D, U+4??')).toEqual([[0, 0x7f], [0x4e2d, 0x4e2d], [0x400, 0x4ff]]);
    const ranges = mergeRanges([[0x4e00, 0x4e10], [0x20, 0x7e], [0x30, 0x31]]);
    expect([0x1f, 0x20, 0x7e, 0x7f, 0x4e05, 0x4e11].map((c) => covers(ranges, c))).toEqual([false, true, true, false, true, false]);
  });

  it('covers the scripts each language needs', () => {
    const ranges = (family: string) => mergeRanges([...declared.get(fontGroupOf(family))!.matchAll(/font-family: '([^']+)';[^}]*?font-weight: 400;[^}]*?unicode-range: ([^;}]+)/g)].filter(([, name]) => name === family).flatMap(([, , range]) => parseUnicodeRange(range!)));
    const samples = { en: 'Aé—“”', 'zh-Hans': '学术排版，。“”', 'zh-Hant': '學術排版，。「」', ko: '학술조판한글' } as const;
    for (const language of ARTICLE_LANGUAGES) {
      for (const font of FONT_IDS) {
        const primary = ranges(familyList(font, language, language !== 'en')[0]!);
        for (const char of samples[language]) expect(covers(primary, char.codePointAt(0)!), `${char} in ${language} ${font}`).toBe(true);
      }
    }
  });
});
