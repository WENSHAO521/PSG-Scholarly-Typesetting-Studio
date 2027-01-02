import type { Article, ArticleLanguage, Publication } from '../document/model';
import type { Journal } from '../master/journal';

/** How a journal writes its identifiers, dates and issues. What an article says is never changed, only how it is printed. */

export const bareDoi = (doi: string) => doi.trim().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, '');

export function identifier(value: string, scheme: Journal['identifier']['scheme']): { text: string; href: string } | null {
  if (scheme === 'none') return null;
  if (scheme === 'doi') {
    const doi = bareDoi(value);
    return doi ? { text: `DOI ${doi}`, href: `https://doi.org/${encodeURI(doi)}` } : null;
  }
  if (scheme === 'handle') {
    const handle = value.trim().replace(/^(?:https?:\/\/hdl\.handle\.net\/|hdl:\s*)/i, '');
    return handle ? { text: `Handle ${handle}`, href: `https://hdl.handle.net/${encodeURI(handle)}` } : null;
  }
  const ark = value.trim().replace(/^https?:\/\/[^/]+\/(?=ark:)/i, '');
  return ark ? { text: ark, href: `https://n2t.net/${encodeURI(ark)}` } : null;
}

/** The article without the statements its journal does not print, for everything that numbers, sets or looks for parts on the pages. */
export const printedArticle = (article: Article, journal: Journal): Article =>
  article.statements.some((s) => journal.statements[s.kind]?.show === false) ? { ...article, statements: article.statements.filter((s) => journal.statements[s.kind]?.show !== false) } : article;

/** The journal's own wording when every part it asks for is known, and otherwise the usual one. */
export function issueWording(pattern: string, { volume, issue, year }: Publication, usual: (volume: string, issue: string, year: string) => string): string {
  const values: Record<string, string> = { volume: volume.trim(), issue: issue.trim(), year: year.trim() };
  const names = [...pattern.matchAll(/\{(volume|issue|year)\}/g)].map((m) => m[1]!);
  if (!names.length || names.some((name) => !values[name])) return usual(values.volume!, values.issue!, values.year!);
  return pattern.replace(/\{(volume|issue|year)\}/g, (_, name: string) => values[name]!).trim();
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** Year, month and day, where the wording leaves no doubt. 03/04/2026 does, so it stays as it was typed. */
export function readDate(text: string): [number, number, number] | null {
  const value = text.trim();
  const numbers = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(value) ?? /^(\d{4})\s*[年년]\s*(\d{1,2})\s*[月월]\s*(\d{1,2})\s*[日일]$/.exec(value);
  const named = /^(\d{1,2})\s+([a-z]+)\.?,?\s+(\d{4})$/i.exec(value);
  const american = /^([a-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/i.exec(value);
  const month = (name: string) => (name.length < 3 ? 0 : MONTHS.findIndex((m) => m.startsWith(name.toLowerCase())) + 1);
  const date: [number, number, number] | null = numbers ? [Number(numbers[1]), Number(numbers[2]), Number(numbers[3])] : named ? [Number(named[3]), month(named[2]!), Number(named[1])] : american ? [Number(american[3]), month(american[1]!), Number(american[2])] : null;
  if (!date) return null;
  const real = new Date(Date.UTC(date[0], date[1] - 1, date[2]));
  return real.getUTCMonth() === date[1] - 1 && real.getUTCDate() === date[2] ? date : null;
}

export function formatDate(text: string, format: Journal['dates']['format'], language: ArticleLanguage): string {
  const date = format === 'as-entered' ? null : readDate(text);
  if (!date) return text.trim();
  const [year, month, day] = date;
  if (format === 'iso') return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (language === 'en') return `${day} ${MONTHS[month - 1]![0]!.toUpperCase()}${MONTHS[month - 1]!.slice(1)} ${year}`;
  return language === 'ko' ? `${year}년 ${month}월 ${day}일` : `${year} 年 ${month} 月 ${day} 日`;
}
