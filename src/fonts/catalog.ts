import type { ArticleLanguage } from '../document/model';
import type { BuiltInFont, FontId } from '../master/model';

/** Every page font is bundled and served from our own origin, so pages set the same on every machine and no font service is contacted. */

type Kind = 'serif' | 'sans';
export const FONTS: Record<BuiltInFont, { family: string; kind: Kind }> = {
  'source-serif': { family: 'Source Serif 4', kind: 'serif' },
  'eb-garamond': { family: 'EB Garamond', kind: 'serif' },
  'source-sans': { family: 'Source Sans 3', kind: 'sans' },
  termes: { family: 'TeX Gyre Termes', kind: 'serif' },
  pagella: { family: 'TeX Gyre Pagella', kind: 'serif' },
  charis: { family: 'Charis SIL', kind: 'serif' },
  heros: { family: 'TeX Gyre Heros', kind: 'sans' },
  'heros-condensed': { family: 'PSG Condensed Heros', kind: 'sans' },
};

/** Formulas, whatever the text font: it has the mathematical alphabets and operators. */
export const MATH_FAMILY = 'STIX Two Math';
const EAST_ASIAN = {
  sc: { serif: 'Noto Serif SC', sans: 'Noto Sans SC' },
  tc: { serif: 'Noto Serif TC', sans: 'Noto Sans TC' },
  kr: { serif: 'Noto Serif KR', sans: 'Noto Sans KR' },
} as const;

/** Han glyph shapes differ by region, so the article language decides which East Asian font comes first. */
const EAST_ASIAN_ORDER: Record<ArticleLanguage, (keyof typeof EAST_ASIAN)[]> = {
  en: ['sc', 'tc', 'kr'],
  'zh-Hans': ['sc', 'tc', 'kr'],
  'zh-Hant': ['tc', 'sc', 'kr'],
  ko: ['kr', 'tc', 'sc'],
};

/** What the page setter has to know about a font the user added. */
export interface LocalFont {
  family: string;
  sans: boolean;
  /** It has Chinese or Korean characters of its own, which then go before the bundled ones. */
  eastAsian: boolean;
}
export const isLocal = (font: FontId): font is `local:${string}` => font.startsWith('local:');
export const localFamily = (font: FontId) => font.slice('local:'.length);

/** The font itself; for a font that is missing on this computer, the one that stands in for it. */
function resolve(font: FontId, local: ReadonlyMap<string, LocalFont>): { family: string; kind: Kind; eastAsian: boolean } {
  if (!isLocal(font)) return { ...FONTS[font as BuiltInFont], eastAsian: false };
  const own = local.get(localFamily(font));
  return own ? { family: own.family, kind: own.sans ? 'sans' : 'serif', eastAsian: own.eastAsian } : { ...FONTS['source-serif'], eastAsian: false };
}

export const eastAsianFamily = (font: FontId, language: ArticleLanguage, local: ReadonlyMap<string, LocalFont>) => {
  const { family, kind, eastAsian } = resolve(font, local);
  return eastAsian ? family : EAST_ASIAN[EAST_ASIAN_ORDER[language][0]!][kind];
};

export type FontOrder = (string | { name: string; covers: 'latin-in-cjk' })[];
/** Families in the order characters are looked up. In Chinese the Latin font sets Latin letters and figures only, so quotation marks and dashes are full width. */
export function fontOrder(font: FontId, language: ArticleLanguage, local: ReadonlyMap<string, LocalFont>): FontOrder {
  const { family, kind, eastAsian } = resolve(font, local);
  const companions = [...EAST_ASIAN_ORDER[language].map((region) => EAST_ASIAN[region][kind]), MATH_FAMILY, ...SCRIPTS.map((s) => s.family)];
  const chinese = language === 'zh-Hans' || language === 'zh-Hant';
  return chinese && !eastAsian ? [{ name: family, covers: 'latin-in-cjk' }, ...companions, family] : [family, ...companions];
}

/**
 * Whole font files; the licences stand beside them. Those from the Google Fonts repository hold every weight in one variable file.
 * TeX Gyre (GUST Font License) and Charis SIL (SIL Open Font License) have a file for each face.
 */
const file = (name: string) => new URL(`./files/${name}.ttf`, import.meta.url).href;
const otf = (name: string) => new URL(`./files/${name}.otf`, import.meta.url).href;
const four = (name: string, at: (name: string) => string) => ({ upright: at(name), others: [at(`${name}-Italic`), at(`${name}-Bold`), at(`${name}-BoldItalic`)] });
export const FILES: Record<string, { upright: string; others?: string[] }> = {
  'Source Serif 4': { upright: file('SourceSerif4'), others: [file('SourceSerif4-Italic')] },
  'EB Garamond': { upright: file('EBGaramond'), others: [file('EBGaramond-Italic')] },
  'Source Sans 3': { upright: file('SourceSans3'), others: [file('SourceSans3-Italic')] },
  'TeX Gyre Termes': four('TeXGyreTermes', otf),
  'TeX Gyre Pagella': four('TeXGyrePagella', otf),
  'TeX Gyre Heros': four('TeXGyreHeros', otf),
  'PSG Condensed Heros': four('PSGCondensedHeros', otf),
  'Charis SIL': four('CharisSIL', file),
  [MATH_FAMILY]: { upright: file('STIXTwoMath') },
};
/** Fonts for other scripts, fetched only when an article has such characters. The ranges are the script's own blocks. */
export const SCRIPTS: readonly { family: string; file: string; ranges: readonly (readonly [number, number])[] }[] = [
  { family: 'Noto Naskh Arabic', file: file('NotoNaskhArabic'), ranges: [[0x600, 0x6ff], [0x750, 0x77f], [0x870, 0x8ff], [0xfb50, 0xfdff], [0xfe70, 0xfefc]] },
  { family: 'Noto Serif Hebrew', file: file('NotoSerifHebrew'), ranges: [[0x591, 0x5f4], [0xfb1d, 0xfb4f]] },
  { family: 'Noto Serif Devanagari', file: file('NotoSerifDevanagari'), ranges: [[0x900, 0x97f], [0x1cd0, 0x1cf9], [0xa830, 0xa839], [0xa8e0, 0xa8ff]] },
  { family: 'Noto Serif Thai', file: file('NotoSerifThai'), ranges: [[0xe01, 0xe5b]] },
  { family: 'Noto Sans Symbols 2', file: file('NotoSansSymbols2'), ranges: [[0x2300, 0x2bff], [0x1f000, 0x1faff]] },
];

interface Slices {
  /**
   * `holes` are characters that the published ranges name although the font lacks them. In the Traditional Chinese fonts these
   * are some 1,900 simplified characters; unknown, they would come from whatever font happens to be loaded.
   * tests/fonts.test.ts compares them with the font files.
   */
  default: { ranges: Record<string, string>; holes: string; files: Record<string, string> };
}
export const SLICES: Record<string, () => Promise<Slices>> = {
  'Noto Serif SC': () => import('./slices/noto-serif-sc'),
  'Noto Serif TC': () => import('./slices/noto-serif-tc'),
  'Noto Serif KR': () => import('./slices/noto-serif-kr'),
  'Noto Sans SC': () => import('./slices/noto-sans-sc'),
  'Noto Sans TC': () => import('./slices/noto-sans-tc'),
  'Noto Sans KR': () => import('./slices/noto-sans-kr'),
};

// ------------------------------------------------- fonts of the interface

/** The interface draws its own text with the browser, from the slices Fontsource describes in CSS. */
export type FontGroup = 'latin' | 'sc' | 'tc' | 'kr';
export const loadFontCss: Record<FontGroup, () => Promise<unknown>> = {
  latin: () => import('./latin.css'),
  sc: () => import('./sc.css'),
  tc: () => import('./tc.css'),
  kr: () => import('./kr.css'),
};
