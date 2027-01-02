import CSL from 'citeproc';
import type { ArticleLanguage, Article, Inline, Mark, Reference } from '../document/model';
import { inlineText } from '../document/model';
import { articleContents } from '../document/numbering';
import type { CiteDetail, Item } from './model';

/**
 * Citations and the reference list as a CSL style words them. citeproc-js does the work; this file hands it the article and
 * turns its answer into the runs of text that the rest of the app knows. The article itself is never changed.
 */
export type Run = { text: string; marks?: Mark[]; href?: string };
export interface FormattedEntry {
  id: string;
  /** `[1]` or `1.`, for styles that number their list. */
  marker: string;
  runs: Run[];
}
export interface Formatted {
  /** By `citationKey`: what stands in the text, or in the note that a note style asks for. */
  citations: Map<string, Run[]>;
  /** The list in the order of the style. */
  entries: FormattedEntry[];
  /** The style cites in footnotes. */
  notes: boolean;
}

type Cite = Extract<Inline, { cite: string[] }>;
const LOCALES: Record<ArticleLanguage, string> = { en: 'en-US', 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW', ko: 'ko-KR' };
export const localeOf = (language: ArticleLanguage) => LOCALES[language];

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00a0' };
const decode = (text: string) => text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (whole, dec?: string, hex?: string, name?: string) => (dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : (ENTITIES[name!] ?? whole)));

/** citeproc writes a small, fixed set of HTML. Anything else in it is text from the references and is shown as it is. */
export function runsOf(html: string): Run[] {
  const runs: Run[] = [];
  const open: { tag: string; mark: Mark | null; href?: string }[] = [];
  for (const part of html.split(/(<\/?(?:i|b|sup|sub|a|span|div)(?:\s[^>]*)?>)/)) {
    const tag = /^<(\/?)(\w+)([^>]*)>$/.exec(part);
    if (tag) {
      const [, close, name, attributes] = tag as unknown as [string, string, string, string];
      if (close) {
        const at = open.findLastIndex((o) => o.tag === name);
        if (at >= 0) open.splice(at, 1);
      } else {
        const href = /href="([^"]*)"/.exec(attributes)?.[1];
        // An upright word inside italics switches the italics off again.
        if (name === 'span' && /font-style:\s*normal/.test(attributes)) open.push({ tag: name, mark: 'italic' }, { tag: name, mark: 'italic' });
        else open.push({ tag: name, mark: name === 'i' ? 'italic' : name === 'b' ? 'bold' : name === 'sup' ? 'sup' : name === 'sub' ? 'sub' : null, ...(href ? { href: decode(href) } : {}) });
      }
      continue;
    }
    const text = decode(part);
    if (!text) continue;
    const marks = [...new Set(open.flatMap((o) => o.mark ?? []))];
    const href = open.findLast((o) => o.href)?.href;
    const last = runs.at(-1);
    if (last && last.href === href && JSON.stringify(last.marks ?? []) === JSON.stringify(marks)) last.text += text;
    else runs.push({ text, ...(marks.length ? { marks } : {}), ...(href && /^(?:https?:|mailto:)/i.test(href) ? { href } : {}) });
  }
  return runs;
}

/** What tells one citation from another. Equal ones at different places can read differently, so the place counts too. */
export const citationKey = (index: number) => `c${index}`;

/** All citations in reading order, those inside notes where the note is referred to. */
export function citationsIn(article: Article): { cite: Cite; note: string | null }[] {
  const notes = new Map(article.notes.map((n) => [n.id, n.content]));
  const seen = new Set<string>();
  const found: { cite: Cite; note: string | null }[] = [];
  const walk = (content: readonly Inline[], note: string | null) => {
    for (const run of content) {
      if ('cite' in run) found.push({ cite: run, note });
      else if ('note' in run && !seen.has(run.note)) {
        seen.add(run.note);
        walk(notes.get(run.note) ?? [], run.note);
      }
    }
  };
  for (const content of articleContents(article)) walk(content, null);
  for (const n of article.notes) if (!seen.has(n.id)) walk(n.content, n.id);
  return found;
}

/** An entry that only has its wording takes part with what the wording shows, so that it is cited and sorted like the others. */
function wordingItem(reference: Reference): Item {
  const text = inlineText(reference.content).trim();
  const author = /^[^,.，。(（\d]+/.exec(text)?.[0].trim();
  const year = /(?:1[5-9]|20)\d\d/.exec(text)?.[0];
  return { type: 'document', title: text || '??', ...(author ? { author: [{ literal: author }] } : {}), ...(year ? { issued: { 'date-parts': [[Number(year)]] } } : {}) };
}

export interface Style {
  xml: string;
  /** By CSL language code. */
  locales: ReadonlyMap<string, string>;
  /** Joins two authors within a sentence, where the style has & in brackets. */
  and?: string;
}

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function format(article: Article, style: Style): Formatted {
  const { references } = article;
  const items = new Map(references.map((r) => [r.id, { id: r.id, ...(r.item ?? wordingItem(r)) }]));
  const fallback = style.locales.get('en-US')!;
  const engine = new CSL.Engine({ retrieveLocale: (language) => style.locales.get(language) ?? fallback, retrieveItem: (id) => items.get(id) }, style.xml, localeOf(article.language));
  engine.setOutputFormat('html');
  engine.opt.development_extensions.wrap_url_and_doi = true;
  const inNotes = engine.opt.xclass === 'note';

  const found = citationsIn(article);
  let note = 0;
  let last: string | null = null;
  const wanted = found.flatMap(({ cite, note: inside }, index) => {
    if (inside === null || inside !== last) note += 1;
    last = inside;
    const known = cite.cite.filter((id) => items.has(id));
    if (!known.length) return [];
    return [{
      citationID: citationKey(index),
      citationItems: known.map((id) => {
        const { label, locator, prefix, suffix }: CiteDetail = cite.details?.[id] ?? {};
        return { id, ...(locator ? { locator, label: label ?? 'page' } : {}), ...(prefix ? { prefix: `${escape(prefix)} ` } : {}), ...(suffix ? { suffix: /^[\s,.;:)，。；：）]/.test(suffix) ? escape(suffix) : ` ${escape(suffix)}` } : {}), ...(cite.mode === 'year-only' ? { 'suppress-author': true } : {}) };
      }),
      properties: { noteIndex: inNotes ? note : 0, ...(cite.mode === 'in-text' ? { mode: 'composite' as const } : {}) },
    }];
  });
  const cited = new Set(wanted.flatMap((c) => c.citationItems.map((i) => i.id)));
  const texts = engine.rebuildProcessorState(wanted, 'html', references.filter((r) => !cited.has(r.id)).map((r) => r.id));
  const inSentence = new Set(wanted.filter((c) => c.properties.mode).map((c) => c.citationID));
  const citations = new Map(
    texts.map(([id, , text]) => {
      const runs = runsOf(text);
      // APA joins names with & in brackets and with a word in the sentence. CSL 1.0 styles cannot say so.
      if (style.and && inSentence.has(id) && runs[0]) runs[0].text = runs[0].text.replace(/^[^(]*/, (names) => names.replace(' & ', ` ${style.and} `));
      return [id, runs];
    }),
  );

  const made = engine.makeBibliography();
  const byId = new Map(references.map((r) => [r.id, r]));
  const entries: FormattedEntry[] = [];
  if (made) {
    made[1].forEach((html, i) => {
      for (const id of made[0].entry_ids[i] ?? []) {
        const marker = /<div class="csl-left-margin">([\s\S]*?)<\/div>/.exec(html);
        const rest = marker ? html.replace(marker[0], '') : html;
        const reference = byId.get(id)!;
        const own = !reference.item;
        entries.push({
          id,
          marker: marker ? inlineText(runsOf(marker[1]!)).trim() : '',
          // Wording that an author typed is never rewritten.
          runs: own ? [] : trim(runsOf(rest)),
        });
      }
    });
  }
  return { citations, entries, notes: inNotes };
}

function trim(runs: Run[]): Run[] {
  const out = runs.map((r) => ({ ...r, text: r.text.replace(/\s+/g, (s) => (s.includes('\u00a0') ? s : ' ')) }));
  if (out[0]) out[0].text = out[0].text.trimStart();
  const end = out.at(-1);
  if (end) end.text = end.text.trimEnd();
  return out.filter((r) => r.text);
}
