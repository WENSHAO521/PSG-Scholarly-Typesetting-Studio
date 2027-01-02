import type { Article, Inline, Reference } from '../document/model';
import { inlineText } from '../document/model';
import { shortReference } from '../document/numbering';
import { citationsIn } from './cites';
import type { DateField, ItemDate, ItemType, Name, NameField, TextField } from './model';

/** What people do with references: type names and dates, sort, merge, and find where a work is cited. */

export const nameText = (name: Name) =>
  'literal' in name ? name.literal : [[name['dropping-particle'], name['non-dropping-particle'], name.family].filter(Boolean).join(' '), name.given, name.suffix].filter(Boolean).join(', ');

/** One name on each line, `Family, Given`; a line without a comma is an organisation or a name that is not divided. Names that were not touched keep their parts. */
export function readNames(text: string, before: readonly Name[] = []): Name[] {
  const known = new Map(before.map((n) => [nameText(n), n]));
  return text.split('\n').flatMap((raw): Name[] => {
    const line = raw.trim();
    if (!line) return [];
    const same = known.get(line);
    if (same) return [same];
    const [family, given, suffix] = line.split(/[,，]/).map((p) => p.trim());
    return family && given ? [{ family, given, ...(suffix ? { suffix } : {}) }] : [{ literal: family || line }];
  });
}

const two = (n: number) => String(n).padStart(2, '0');
export function dateText(date: ItemDate | undefined): string {
  if (!date) return '';
  if ('literal' in date) return date.literal;
  return date['date-parts'].map((parts) => parts.map((n, i) => (i ? two(n) : String(n))).join('-')).join('/');
}
/** `2024`, `2024-03`, `2024-03-15`, and two of them with a slash between. Anything else stays as it was typed. */
export function readDate(text: string): ItemDate | undefined {
  const line = text.trim();
  if (!line) return undefined;
  const parts = line.split('/').map((one) => /^(-?\d{1,4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(one.trim())?.slice(1).filter((n) => n !== undefined).map(Number));
  const good = parts.length <= 2 && parts.every((p) => p && (p[1] === undefined || (p[1] >= 1 && p[1] <= 12)) && (p[2] === undefined || (p[2] >= 1 && p[2] <= 31)));
  return good ? { 'date-parts': parts as number[][] } : { literal: line };
}

type Field = TextField | NameField | DateField;
const IDS: Field[] = ['DOI', 'URL'];
/** What is asked for each kind of work, in the order of a title page. Other fields that a source filled stay and are listed after these. */
export const FIELDS: Record<ItemType, Field[]> = {
  'article-journal': ['author', 'issued', 'title', 'container-title', 'volume', 'issue', 'page', 'number', ...IDS, 'PMID'],
  'article-magazine': ['author', 'issued', 'title', 'container-title', 'volume', 'issue', 'page', ...IDS, 'accessed'],
  'article-newspaper': ['author', 'issued', 'title', 'container-title', 'section', 'page', 'publisher-place', ...IDS, 'accessed'],
  article: ['author', 'issued', 'title', 'genre', 'publisher', 'number', ...IDS],
  book: ['author', 'editor', 'translator', 'issued', 'title', 'edition', 'volume', 'collection-title', 'publisher', 'publisher-place', 'ISBN', ...IDS],
  chapter: ['author', 'issued', 'title', 'editor', 'container-title', 'edition', 'volume', 'page', 'publisher', 'publisher-place', 'ISBN', ...IDS],
  thesis: ['author', 'issued', 'title', 'genre', 'publisher', 'publisher-place', 'archive', ...IDS],
  'paper-conference': ['author', 'issued', 'title', 'container-title', 'event-title', 'event-place', 'event-date', 'editor', 'page', 'publisher', 'publisher-place', ...IDS],
  report: ['author', 'issued', 'title', 'genre', 'number', 'publisher', 'publisher-place', ...IDS],
  dataset: ['author', 'issued', 'title', 'version', 'publisher', ...IDS, 'accessed'],
  software: ['author', 'issued', 'title', 'version', 'publisher', ...IDS, 'accessed'],
  webpage: ['author', 'issued', 'title', 'container-title', 'publisher', 'URL', 'accessed'],
  'review-book': ['author', 'issued', 'title', 'container-title', 'volume', 'issue', 'page', 'note', ...IDS],
  legal_case: ['title', 'issued', 'authority', 'number', 'container-title', 'volume', 'page', 'URL'],
  legislation: ['title', 'issued', 'authority', 'number', 'container-title', 'volume', 'page', 'URL'],
  document: ['author', 'issued', 'title', 'publisher', 'publisher-place', 'note', ...IDS],
};

type Cite = Extract<Inline, { cite: string[] }>;
/** Changes every citation of an article in place. */
export function changeCites(article: Article, change: (cite: Cite) => Cite): void {
  const walk = (value: unknown): void => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) value.forEach(walk);
    else if ('cite' in value) Object.assign(value, change(value as Cite));
    else Object.values(value).forEach(walk);
  };
  const { references: _, ...rest } = article;
  walk(rest);
}

/** Makes two entries one: what cited `gone` cites `kept`. */
export function mergeReferences(article: Article, kept: string, gone: string): void {
  changeCites(article, (run) => {
    if (!run.cite.includes(gone)) return run;
    const { [gone]: detail, ...details } = run.details ?? {};
    if (detail && !details[kept]) details[kept] = detail;
    return { ...run, cite: [...new Set(run.cite.map((id) => (id === gone ? kept : id)))], ...(Object.keys(details).length ? { details } : {}) };
  });
  article.references = article.references.filter((r) => r.id !== gone);
}

export type Order = 'cited' | 'author';
export function sortReferences(article: Article, order: Order): Reference[] {
  if (order === 'cited') {
    const first = [...new Set(citationsIn(article).flatMap(({ cite }) => cite.cite))];
    const place = (r: Reference) => { const at = first.indexOf(r.id); return at < 0 ? first.length : at; };
    return article.references.map((r, i) => ({ r, i })).sort((a, b) => place(a.r) - place(b.r) || a.i - b.i).map((x) => x.r);
  }
  const key = (r: Reference) => {
    const first = r.item?.author?.[0] ?? r.item?.editor?.[0];
    return r.item ? `${first ? nameText(first) : (r.item.title ?? '')} ${dateText(r.item.issued)}` : shortReference(r);
  };
  const collator = new Intl.Collator(article.language, { numeric: true });
  return [...article.references].sort((a, b) => collator.compare(key(a), key(b)));
}

/** How often each work is cited. */
export function citedTimes(article: Article): Map<string, number> {
  const times = new Map<string, number>();
  for (const { cite } of citationsIn(article)) for (const id of cite.cite) times.set(id, (times.get(id) ?? 0) + 1);
  return times;
}

/** What an entry shows in a list of works to choose from. */
export function entryText({ item, content }: Reference): string {
  const typed = inlineText(content).trim();
  if (typed || !item) return typed;
  return [item.author?.map(nameText).join('; '), dateText(item.issued), item.title, item['container-title']].filter(Boolean).join('. ');
}
