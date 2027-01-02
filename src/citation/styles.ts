import type { ArticleLanguage } from '../document/model';
import type { Style } from './engine';
import { MAX_STYLE_SIZE, STYLES, type StyleId, type StyleKind } from './list';
import { localeOf } from './model';

export * from './list';
const files = import.meta.glob<string>('./csl/*.{csl,xml}', { query: '?raw', import: 'default' });
const loaded = new Map<string, Promise<string>>();
function load(name: string): Promise<string> {
  let file = loaded.get(name);
  if (!file) {
    file = files[`./csl/${name}`]!();
    // A failed download is tried again the next time.
    file.catch(() => loaded.delete(name));
    loaded.set(name, file);
  }
  return file;
}

const LANGUAGES = ['en-US', 'en-GB', 'zh-CN', 'zh-TW', 'ko-KR'];
/** A style with the languages it can ask for: its own, that of the article, and English. */
export async function loadStyle(style: StyleId | { xml: string }, language: ArticleLanguage): Promise<Style> {
  const xml = typeof style === 'string' ? await load(`${STYLES.find((s) => s.id === style)!.file}.csl`) : style.xml;
  const own = /<style[^>]*\sdefault-locale="([^"]+)"/.exec(xml)?.[1];
  const wanted = [...new Set(['en-US', localeOf(language), ...(own ? [own] : [])])].filter((l) => LANGUAGES.includes(l));
  const locales = new Map(await Promise.all(wanted.map(async (l) => [l, await load(`locales-${l}.xml`)] as const)));
  return { xml, locales, ...(style === 'apa' ? { and: 'and' } : {}) };
}

export class StyleFileError extends Error {
  constructor(readonly reason: 'not-csl' | 'dependent' | 'too-large' | 'unusable') {
    super(`This citation style cannot be used: ${reason}`);
  }
}
/** Looks at a CSL file before it is kept. Styles that only point to another one hold no rules of their own. */
export function readStyle(xml: string): { title: string; kind: StyleKind } {
  if (xml.length > MAX_STYLE_SIZE) throw new StyleFileError('too-large');
  if (/<!(?:DOCTYPE|ENTITY)/i.test(xml) || !/<style\b[^>]*xmlns="http:\/\/purl\.org\/net\/xbiblio\/csl"/.test(xml)) throw new StyleFileError('not-csl');
  if (/<link\b[^>]*rel="independent-parent"/.test(xml) || !/<citation\b/.test(xml)) throw new StyleFileError('dependent');
  const title = /<title>([^<]+)<\/title>/.exec(xml)?.[1]?.trim() || 'CSL';
  const form = /citation-format="([\w-]+)"/.exec(xml)?.[1];
  const kind = /<style\b[^>]*\sclass="note"/.test(xml) ? 'note' : form === 'numeric' ? 'numeric' : 'author-date';
  return { title, kind };
}
