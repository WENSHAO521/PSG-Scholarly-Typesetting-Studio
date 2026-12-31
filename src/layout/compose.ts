import { authorName, isEmpty, samePart, splitAppendices, type Article, type ArticlePart } from '../document/model';
import type { JournalMaster, RunningField } from '../master/model';
import { flowBlocks } from './blocks';
import { Context, LineCache, MUTED, type FlowLines } from './context';
import { bodyLook, doiLabel, endnotes, frontMatter, masthead, noteLines, plainTitle, references, statements, type Placeholders } from './front';
import type { Measure } from './measure';
import type { LayoutResult, Line, Page, PageItem } from './model';
import { paginate } from './paginate';
import type { TextStyle } from './paragraph';
import { splitGraphemes } from './segment';
import { A4, MM } from './units';

export { LineCache } from './context';
export { linesToTake } from './paginate';
export type { Placeholders } from './front';

/**
 * Turns an article and a journal master into pages. A pure function of its inputs:
 * 1. every part of the article becomes a flow item (broken lines, a rule or a block that stays in one piece);
 * 2. the items are filled into pages, with footnotes at their feet;
 * 3. running heads and folios are added.
 */
export function layoutArticle(article: Article, master: JournalMaster, measure: Measure, placeholders: Placeholders, cache: LineCache = new LineCache()): LayoutResult {
  const context = new Context(article, master, measure, cache);
  const { main, appendices } = splitAppendices(article.body);
  const look = bodyLook(context, placeholders);
  const flow = [
    ...masthead(context, placeholders),
    ...frontMatter(context, placeholders),
    ...flowBlocks(context, main, look),
    ...statements(context, placeholders),
    ...endnotes(context),
    ...references(context),
    ...flowBlocks(context, appendices, look),
  ];
  const endnoteIds = new Set(article.notes.filter((n) => n.kind === 'endnote').map((n) => n.id));
  const footnotes = new Map<string, FlowLines | null>();
  const result = paginate(flow, context, (id) => {
    if (endnoteIds.has(id)) return null;
    let lines = footnotes.get(id);
    if (lines === undefined) footnotes.set(id, (lines = noteLines(context, id)));
    return lines;
  });
  addRunningHeads(result.pages, context);
  return result;
}

// ----------------------------------------------------------- running heads

function addRunningHeads(pages: readonly Page[], context: Context) {
  const { style, article, left, width, top, bottom } = context;
  const text = context.text(style.fonts.heading, 8);
  const headY = Math.max(16, top - 7 * MM);
  const footY = Math.min(A4.height - 12, bottom + 9 * MM);
  pages.forEach((page, index) => {
    const value = (field: RunningField) => runningText(field, page, context);
    const set = (content: string, maxWidth: number, place: 'left' | 'center' | 'right', y: number, source?: ArticlePart) => {
      if (!content) return 0;
      const line = fitLine(content, text, maxWidth, context);
      const x = place === 'left' ? left : place === 'right' ? left + width - line.width : left + (width - line.width) / 2;
      page.items.push({ type: 'text', x, y, line, color: MUTED, source });
      return line.width;
    };
    // The first page carries the masthead instead of a running head.
    if (index > 0 || !style.masthead.show) {
      const right = value(style.header.right);
      const leftText = value(style.header.left);
      const half = (width - 18) / 2;
      const rightWidth = Math.min(measureText(right, text, context), Math.max(half, width - 18 - measureText(leftText, text, context)));
      set(right, rightWidth, 'right', headY, !isEmpty(article.title) && style.header.right === 'title' ? 'title' : undefined);
      set(leftText, right ? width - 18 - rightWidth : width, 'left', headY);
      if (style.header.rule && (right || leftText)) page.items.push({ type: 'rule', x: left, y: headY + 4, width, thickness: 0.4, color: MUTED });
    }
    const third = width / 3 - 8;
    set(value(style.footer.left), third, 'left', footY);
    set(value(style.footer.center), third, 'center', footY);
    set(value(style.footer.right), third, 'right', footY);
  });
}

function runningText(field: RunningField, page: Page, context: Context): string {
  const { article, master, words } = context;
  const { publication } = article;
  switch (field) {
    case 'none':
      return '';
    case 'journal':
      return master.journal.title.trim();
    case 'issue':
      return words.issue(publication.volume.trim(), publication.issue.trim(), publication.year.trim());
    case 'title':
      return plainTitle(context);
    case 'authors':
      return runningAuthors(article);
    case 'page':
      return String(page.number);
    case 'doi':
      return publication.doi.trim() && doiLabel(publication.doi);
  }
}

function runningAuthors({ authors, language }: Article): string {
  const names = authors.map((a) => (language === 'en' && !/[\p{Script=Han}\p{Script=Hangul}]/u.test(a.familyName) ? a.familyName.trim() || a.givenName.trim() : authorName(a))).filter(Boolean);
  if (names.length <= 2) return names.join(language === 'en' ? ' and ' : language === 'ko' ? ', ' : '、');
  return language === 'en' ? `${names[0]} et al.` : language === 'ko' ? `${names[0]} 외` : `${names[0]} 等`;
}

/** Width on one line. */
const measureText = (text: string, style: TextStyle, context: Context) => (text ? (context.lines([{ text, style }], { width: Number.MAX_SAFE_INTEGER })[0]?.width ?? 0) : 0);

function fitLine(text: string, style: TextStyle, maxWidth: number, context: Context): Line {
  const whole = (value: string) => context.lines([{ text: value, style }], { width: Number.MAX_SAFE_INTEGER })[0] ?? { fragments: [], width: 0 };
  const line = whole(text);
  if (line.width <= maxWidth + 0.01) return line;
  const chars = splitGraphemes(text);
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (whole(`${chars.slice(0, middle).join('').trimEnd()}…`).width <= maxWidth) low = middle;
    else high = middle - 1;
  }
  return whole(`${chars.slice(0, low).join('').trimEnd()}…`);
}

/** Items an article part contributed, for tests and for finding where to scroll. */
export const itemsFrom = (page: Page, part: ArticlePart): PageItem[] =>
  page.items.filter((i) => i.source && (samePart(i.source, part)));
