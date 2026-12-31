import type { ArticleLanguage } from '../document/model';
import type { FontId } from '../master/model';

/** Every page font is bundled and served from our own origin, so pages set the same on every machine and no font service is contacted. */

type Kind = 'serif' | 'sans';
export const FONTS: Record<FontId, { family: string; kind: Kind }> = {
  'source-serif': { family: 'Source Serif 4', kind: 'serif' },
  'eb-garamond': { family: 'EB Garamond', kind: 'serif' },
  'source-sans': { family: 'Source Sans 3', kind: 'sans' },
};

export type FontGroup = 'latin' | 'sc' | 'tc' | 'kr' | 'math';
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

export const eastAsianFamily = (font: FontId, language: ArticleLanguage) => EAST_ASIAN[EAST_ASIAN_ORDER[language][0]!][FONTS[font].kind];

/** Families in the order glyphs are looked up. East Asian text puts the East Asian font first so quotes and dashes are full width. */
export function familyList(font: FontId, language: ArticleLanguage, eastAsian: boolean): string[] {
  const latin = FONTS[font].family;
  const companions = EAST_ASIAN_ORDER[language].map((region) => EAST_ASIAN[region][FONTS[font].kind]);
  return eastAsian ? [companions[0]!, latin, ...companions.slice(1)] : [latin, ...companions];
}

/** Whole font files, from the Google Fonts repository (SIL Open Font License 1.1, texts beside the files). One variable file holds every weight. */
const file = (name: string) => new URL(`./files/${name}.ttf`, import.meta.url).href;
export const FILES: Record<string, { upright: string; italic?: string }> = {
  'Source Serif 4': { upright: file('SourceSerif4'), italic: file('SourceSerif4-Italic') },
  'EB Garamond': { upright: file('EBGaramond'), italic: file('EBGaramond-Italic') },
  'Source Sans 3': { upright: file('SourceSans3'), italic: file('SourceSans3-Italic') },
  [MATH_FAMILY]: { upright: file('STIXTwoMath') },
};

interface Slices {
  default: { ranges: Record<string, string>; files: Record<string, string> };
}
export const SLICES: Record<string, () => Promise<Slices>> = {
  'Noto Serif SC': () => import('./slices/noto-serif-sc'),
  'Noto Serif TC': () => import('./slices/noto-serif-tc'),
  'Noto Serif KR': () => import('./slices/noto-serif-kr'),
  'Noto Sans SC': () => import('./slices/noto-sans-sc'),
  'Noto Sans TC': () => import('./slices/noto-sans-tc'),
  'Noto Sans KR': () => import('./slices/noto-sans-kr'),
};

// ---------------------------------------------- for the old preview, until it is gone

const GROUP_OF = new Map<string, FontGroup>([
  [MATH_FAMILY, 'math'],
  ...Object.values(FONTS).map((f) => [f.family, 'latin'] as const),
  ...(Object.keys(EAST_ASIAN) as (keyof typeof EAST_ASIAN)[]).flatMap((region) => Object.values(EAST_ASIAN[region]).map((family) => [family, region] as const)),
]);
export const fontGroupOf = (family: string) => GROUP_OF.get(family)!;

export const loadFontCss: Record<FontGroup, () => Promise<unknown>> = {
  latin: () => import('./latin.css'),
  sc: () => import('./sc.css'),
  tc: () => import('./tc.css'),
  kr: () => import('./kr.css'),
  math: () => import('./math.css'),
};
