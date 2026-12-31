import { affiliations, authorName, headingNumbers, type Article, type ArticleLanguage, type ArticlePart, type Block, type Inline } from '../document/model';
import { familyList } from '../fonts/catalog';
import type { FontId, HeadingStyle, JournalMaster, RunningField } from '../master/model';
import type { Measure } from './measure';
import type { Font, LayoutResult, Line, Page, PageItem } from './model';
import { breakParagraph, type ParagraphOptions, type Run, type TextStyle } from './paragraph';
import { splitGraphemes } from './segment';
import { A4, MM } from './units';

/**
 * Turns an article and a journal master into pages. A pure function of its inputs:
 * 1. every part of the article becomes a flow item (broken lines, a rule or an image);
 * 2. the items are filled into pages;
 * 3. running heads and folios are added.
 */

const INK = '#16181d';
const MUTED = '#5a6068';

interface FlowBase {
  before: number;
  after: number;
  source?: ArticlePart;
}
type FlowItem = FlowBase &
  (
    | { type: 'lines'; lines: Line[]; leading: number; size: number; x: number; color: string; keepWithNext?: boolean; placeholder?: boolean }
    | { type: 'rule'; x: number; width: number; thickness: number; color: string }
    | { type: 'image'; width: number; height: number; resource: string }
  );

/** Built-in wording that depends on the article's language, not the interface's. */
const LABELS: Record<ArticleLanguage, { abstract: string; keywords: string; separator: string; colon: string; corresponding: string; received: string; accepted: string; issue: (volume: string, issue: string, year: string) => string }> = {
  en: { abstract: 'Abstract', keywords: 'Keywords', separator: '; ', colon: ': ', corresponding: 'Corresponding author', received: 'Received', accepted: 'Accepted', issue: (v, i, y) => join([v && `Vol. ${v}`, i && `No. ${i}`], ', ') + (y && ` (${y})`) },
  'zh-Hans': { abstract: '摘要', keywords: '关键词', separator: '；', colon: '：', corresponding: '通讯作者', received: '收稿日期', accepted: '录用日期', issue: (v, i, y) => join([y && `${y} 年`, v && `第 ${v} 卷`, i && `第 ${i} 期`], ' ') },
  'zh-Hant': { abstract: '摘要', keywords: '關鍵詞', separator: '；', colon: '：', corresponding: '通訊作者', received: '收稿日期', accepted: '接受日期', issue: (v, i, y) => join([y && `${y} 年`, v && `第 ${v} 卷`, i && `第 ${i} 期`], ' ') },
  ko: { abstract: '초록', keywords: '주제어', separator: ', ', colon: ': ', corresponding: '교신저자', received: '투고일', accepted: '게재 확정일', issue: (v, i, y) => join([v && `제${v}권`, i && `제${i}호`], ' ') + (y && ` (${y})`) },
};
const join = (parts: readonly string[], separator: string) => parts.filter(Boolean).join(separator);

/** Shown in grey in the preview while the field is empty; never part of the article. */
export interface Placeholders {
  title: string;
  journal: string;
}

export function layoutArticle(article: Article, master: JournalMaster, measure: Measure, placeholders: Placeholders, cache: LineCache = new LineCache()): LayoutResult {
  const context = new Context(article, master, measure, cache);
  const flow = [...masthead(context, placeholders), ...frontMatter(context, placeholders), ...body(context)];
  const result = paginate(flow, context);
  addRunningHeads(result.pages, context);
  return result;
}

/** Broken lines of unchanged body blocks. Typing in one paragraph then costs one paragraph, not the whole article. */
export class LineCache {
  private key = '';
  private blocks = new WeakMap<Block, { variant: string; lines: Line[] }>();

  /** `key` covers everything the whole article shares; `variant` what this block takes from its surroundings. */
  get(block: Block, key: string, variant: string, make: () => Line[]): Line[] {
    if (key !== this.key) {
      this.key = key;
      this.blocks = new WeakMap();
    }
    const cached = this.blocks.get(block);
    if (cached?.variant === variant) return cached.lines;
    const lines = make();
    this.blocks.set(block, { variant, lines });
    return lines;
  }

  clear() {
    this.key = '';
  }
}

class Context {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly bottom: number;
  readonly labels;
  private readonly fonts = new Map<string, { font: Font; eastAsianFont: Font }>();

  constructor(
    readonly article: Article,
    readonly master: JournalMaster,
    readonly measure: Measure,
    readonly cache: LineCache,
  ) {
    const { margins } = master.style.page;
    this.left = margins.left * MM;
    this.top = margins.top * MM;
    this.width = A4.width - (margins.left + margins.right) * MM;
    this.bottom = A4.height - margins.bottom * MM;
    this.labels = LABELS[article.language];
  }

  get style() {
    return this.master.style;
  }

  text(font: FontId, size: number, options: { weight?: 400 | 700; italic?: boolean; dy?: number } = {}): TextStyle {
    const { weight = 400, italic = false, dy } = options;
    const key = `${font} ${weight} ${italic}`;
    let pair = this.fonts.get(key);
    if (!pair) {
      const { language } = this.article;
      pair = {
        font: { families: familyList(font, language, false), weight, italic },
        // Chinese has no italic; a slanted Han character is a rendering accident, not emphasis.
        eastAsianFont: { families: familyList(font, language, true), weight, italic: false },
      };
      this.fonts.set(key, pair);
    }
    return { ...pair, size, dy };
  }

  lines(runs: readonly Run[], options: Partial<ParagraphOptions> = {}): Line[] {
    const chinese = this.article.language === 'zh-Hans' || this.article.language === 'zh-Hant';
    return breakParagraph(runs.filter((r) => r.text), { width: this.width, align: 'left', chinese, ...options }, this.measure);
  }
}

// ---------------------------------------------------------------- masthead

function masthead(context: Context, placeholders: Placeholders): FlowItem[] {
  const { master, style, article, labels, left, width } = context;
  if (!style.masthead.show) return [];
  const { publication } = article;
  const items: FlowItem[] = [];
  if (master.logo) {
    const scale = Math.min((style.masthead.logoHeight * MM) / master.logo.height, width / master.logo.width);
    items.push({ type: 'image', width: master.logo.width * scale, height: master.logo.height * scale, resource: master.logo.resource, before: 0, after: 6 });
  }
  const title = master.journal.title.trim();
  if (title || !master.logo) {
    items.push({
      type: 'lines',
      lines: context.lines([{ text: title || placeholders.journal, style: context.text(style.fonts.heading, 13, { weight: 700 }) }]),
      leading: 16.5,
      size: 13,
      x: left,
      color: title ? style.accent : MUTED,
      placeholder: !title,
      before: 0,
      after: 1,
    });
  }
  const details = join([labels.issue(publication.volume.trim(), publication.issue.trim(), publication.year.trim()), master.journal.issn.trim() && `ISSN ${master.journal.issn.trim()}`, publication.doi.trim() && doiLabel(publication.doi)], '   ');
  if (details) items.push({ type: 'lines', lines: context.lines([{ text: details, style: context.text(style.fonts.heading, 8) }]), leading: 11, size: 8, x: left, color: MUTED, before: 1, after: 0, source: 'publication' });
  items.push({ type: 'rule', x: left, width, thickness: 0.75, color: style.accent, before: 5, after: 22 });
  return items;
}

const doiLabel = (doi: string) => `DOI ${doi.trim().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, '')}`;

// ------------------------------------------------------------ front matter

function frontMatter(context: Context, placeholders: Placeholders): FlowItem[] {
  const { article, style, labels, left, width } = context;
  const { align, size } = style.title;
  const heading = style.fonts.heading;
  const items: FlowItem[] = [];
  const add = (runs: Run[], options: { size: number; leading: number; before: number; after: number; source: ArticlePart; color?: string; placeholder?: boolean; keepWithNext?: boolean; x?: number; layout?: Partial<ParagraphOptions> }) => {
    const { layout, color = INK, x = left, ...rest } = options;
    items.push({ type: 'lines', lines: context.lines(runs, { align, ...layout }), x, color, ...rest });
  };

  const title = article.title.trim();
  add([{ text: title || placeholders.title, style: context.text(heading, size, { weight: 700 }) }], { size, leading: size * 1.28, before: 0, after: 6, source: 'title', placeholder: !title, color: title ? INK : MUTED });
  const subtitle = article.subtitle.trim();
  if (subtitle) add([{ text: subtitle, style: context.text(heading, size * 0.7) }], { size: size * 0.7, leading: size * 0.7 * 1.35, before: 0, after: 6, source: 'title', color: MUTED });

  const { list, indexOf } = affiliations(article.authors);
  const named = article.authors.filter((a) => authorName(a));
  if (named.length) {
    const plain = context.text(style.fonts.body, 11);
    const mark = context.text(style.fonts.body, 7, { dy: -3.8 });
    const separator = article.language === 'zh-Hans' || article.language === 'zh-Hant' ? '，' : ', ';
    const runs = named.flatMap((author, i) => {
      // Numbers are only needed to tell several affiliations apart.
      const marks = [list.length > 1 ? String(indexOf.get(author.id) ?? '') : '', author.corresponding ? '*' : ''].filter(Boolean).join(',');
      return [{ text: authorName(author), style: plain }, { text: marks, style: mark }, { text: i < named.length - 1 ? separator : '', style: plain }];
    });
    add(runs, { size: 11, leading: 16, before: 8, after: 4, source: 'authors' });
  }
  const small = context.text(style.fonts.body, 8.5);
  list.forEach((name, i) => {
    const runs = list.length > 1 ? [{ text: String(i + 1), style: context.text(style.fonts.body, 6, { dy: -2.8 }) }, { text: ` ${name}`, style: small }] : [{ text: name, style: small }];
    add(runs, { size: 8.5, leading: 12, before: i ? 0 : 2, after: 0, source: 'authors', color: MUTED });
  });
  const corresponding = named.filter((a) => a.corresponding && a.email.trim());
  if (corresponding.length) {
    const contacts = corresponding.map((a) => (corresponding.length > 1 ? `${authorName(a)} ${a.email.trim()}` : a.email.trim())).join(labels.separator);
    add([{ text: `* ${labels.corresponding}${labels.colon}${contacts}`, style: small }], { size: 8.5, leading: 12, before: 0, after: 0, source: 'authors', color: MUTED });
  }
  const { received, accepted } = article.publication;
  const dates = join([received.trim() && `${labels.received}${labels.colon}${received.trim()}`, accepted.trim() && `${labels.accepted}${labels.colon}${accepted.trim()}`], '   ');
  if (dates) add([{ text: dates, style: small }], { size: 8.5, leading: 12, before: 4, after: 0, source: 'publication', color: MUTED });

  const paragraphs = article.abstract.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const keywords = article.keywords.map((k) => k.trim()).filter(Boolean);
  if (paragraphs.length || keywords.length) {
    const { size: abstractSize, rules } = style.abstract;
    const inset = style.abstract.inset * MM;
    const leading = abstractSize * Math.min(style.body.leading, 1.6);
    const layout: Partial<ParagraphOptions> = { align: style.body.align, width: width - 2 * inset };
    const x = left + inset;
    const label = context.text(heading, abstractSize, { weight: 700 });
    const text = context.text(style.fonts.body, abstractSize);
    const rule = (before: number, after: number): FlowItem => ({ type: 'rule', x, width: width - 2 * inset, thickness: 0.5, color: style.accent, before, after });
    if (rules) items.push(rule(14, 8));
    const gap = rules ? 8 : 16;
    if (paragraphs.length) {
      add([{ text: labels.abstract, style: label }], { size: abstractSize, leading, before: gap, after: 2, source: 'abstract', color: style.accent, keepWithNext: true, x, layout: { ...layout, align } });
      paragraphs.forEach((p) => add([{ text: p, style: text }], { size: abstractSize, leading, before: 0, after: 3, source: 'abstract', x, layout }));
    }
    if (keywords.length) {
      const runs = [{ text: `${labels.keywords}${labels.colon}`, style: label }, { text: keywords.join(labels.separator), style: text }];
      add(runs, { size: abstractSize, leading, before: paragraphs.length ? 4 : gap, after: 0, source: 'keywords', x, layout: { ...layout, align: 'left' } });
    }
    if (rules) items.push(rule(8, 6));
  }
  items.at(-1)!.after += 12;
  return items;
}

// -------------------------------------------------------------------- body

function body(context: Context): FlowItem[] {
  const { article, style, left, width } = context;
  const numbers = style.headings.numbering === 'decimal' ? headingNumbers(article.body) : new Map<string, string>();
  const { size, leading, paragraphGap, indent, align } = style.body;
  const cacheKey = JSON.stringify([article.language, style.fonts, style.body, style.headings, width]);
  return article.body.flatMap((block, i): FlowItem[] => {
    if (!block.content.some((run) => run.text.trim())) return [];
    const source = { block: block.id };
    if (block.type === 'heading') {
      const look: HeadingStyle = style.headings[`h${block.level}`];
      const number = numbers.get(block.id);
      const base = { weight: look.weight, italic: look.italic };
      const runs = [...(number ? [{ text: `${number}\u2002`, style: context.text(style.fonts.heading, look.size, { weight: look.weight }) }] : []), ...inlineRuns(context, block.content, style.fonts.heading, look.size, base)];
      const lines = context.cache.get(block, cacheKey, number ?? '', () => context.lines(runs, { align: look.align }));
      return [{ type: 'lines', lines, leading: look.size * 1.35, size: look.size, x: left, color: block.level === 1 ? style.accent : INK, keepWithNext: true, before: look.before, after: look.after, source }];
    }
    const quote = block.type === 'quote';
    const inset = quote ? size * 2 : 0;
    const textSize = quote ? size * 0.95 : size;
    const previous = article.body[i - 1];
    const indented = !quote && (previous?.type === 'paragraph' || style.body.indentAfterHeading);
    const lines = context.cache.get(block, cacheKey, String(indented), () => context.lines(inlineRuns(context, block.content, style.fonts.body, textSize), { align, width: width - 2 * inset, indent: indented ? indent * size : 0 }));
    const gap = quote ? Math.max(paragraphGap, size * 0.6) : paragraphGap;
    return [{ type: 'lines', lines, leading: textSize * leading, size: textSize, x: left + inset, color: INK, before: gap, after: gap, source }];
  });
}

function inlineRuns(context: Context, content: readonly Inline[], font: FontId, size: number, base: { weight?: 400 | 700; italic?: boolean } = {}): Run[] {
  return content.map(({ text, marks = [] }) => {
    const raised = marks.includes('sup') ? -0.34 : marks.includes('sub') ? 0.16 : 0;
    return {
      text,
      style: context.text(font, raised ? size * 0.66 : size, {
        weight: marks.includes('bold') ? 700 : base.weight,
        // Emphasis inside an italic heading goes upright.
        italic: marks.includes('italic') ? !base.italic : base.italic,
        dy: raised * size,
      }),
    };
  });
}

// -------------------------------------------------------------- pagination

function paginate(flow: readonly FlowItem[], context: Context): LayoutResult {
  const { article, top, bottom } = context;
  const pages: Page[] = [];
  const pageOfBlock = new Map<string, number>();
  let page!: Page;
  let y = 0;
  let pendingGap = 0;
  let empty = true;
  const newPage = () => {
    page = { number: article.publication.firstPage + pages.length, items: [] };
    pages.push(page);
    y = top;
    pendingGap = 0;
    empty = true;
  };
  newPage();

  flow.forEach((item, index) => {
    if (!empty && y + spaceBefore(item) + needed(flow, index) > bottom + 0.01) newPage();
    y += spaceBefore(item);
    if (item.type !== 'lines') {
      if (item.type === 'rule') page.items.push({ type: 'rule', x: item.x, y, width: item.width, thickness: item.thickness, color: item.color, source: item.source });
      else page.items.push({ type: 'image', x: context.left, y, width: item.width, height: item.height, resource: item.resource, source: item.source });
      y += item.type === 'rule' ? item.thickness : item.height;
    } else {
      for (let done = 0; done < item.lines.length; ) {
        const room = Math.max(empty ? 1 : 0, Math.floor((bottom - y + 0.01) / item.leading));
        const take = linesToTake(item.lines.length - done, room, done === 0, empty);
        if (take === 0) {
          newPage();
          continue;
        }
        if (done === 0 && typeof item.source === 'object') pageOfBlock.set(item.source.block, pages.length - 1);
        for (const line of item.lines.slice(done, done + take)) {
          page.items.push({ type: 'text', x: item.x, y: y + baseline(item), line, color: item.color, placeholder: item.placeholder, source: item.source });
          y += item.leading;
        }
        done += take;
        empty = false;
        if (done < item.lines.length) newPage();
      }
    }
    empty = false;
    pendingGap = item.after;
  });
  return { size: A4, pages, pageOfBlock };

  function spaceBefore(item: FlowItem) {
    return empty ? 0 : Math.max(pendingGap, item.before);
  }
}

/** Centres the text in its line spacing, taking ascent and descent as 0.8 and 0.2 of the size. */
const baseline = (item: { leading: number; size: number }) => (item.leading - item.size) / 2 + item.size * 0.8;

/** How many of the remaining lines go on this page without leaving a widow or an orphan. */
export function linesToTake(remaining: number, room: number, atStart: boolean, emptyPage: boolean): number {
  if (room >= remaining) return remaining;
  let take = room;
  if (remaining - take === 1) take -= 1;
  if (atStart && take < 2 && !emptyPage) take = 0;
  return emptyPage ? Math.max(take, 1) : Math.max(take, 0);
}

/** Height that must fit for an item to start here: headings take the first lines of what follows with them. */
function needed(flow: readonly FlowItem[], index: number): number {
  const item = flow[index]!;
  if (item.type === 'rule') return item.thickness;
  if (item.type === 'image') return item.height;
  // Two or three lines cannot be divided without a widow or an orphan (see linesToTake).
  if (!item.keepWithNext) return (item.lines.length > 3 ? 2 : item.lines.length) * item.leading;
  const height = item.lines.length * item.leading;
  const next = flow[index + 1];
  return next ? height + Math.max(item.after, next.before) + needed(flow, index + 1) : height;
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
      set(right, rightWidth, 'right', headY, article.title.trim() && style.header.right === 'title' ? 'title' : undefined);
      set(leftText, right ? width - 18 - rightWidth : width, 'left', headY);
      if (style.header.rule && (right || leftText)) page.items.push({ type: 'rule', x: left, y: headY + 4, width, thickness: 0.4, color: MUTED });
    }
    const third = width / 3 - 8;
    set(value(style.footer.left), third, 'left', footY);
    set(value(style.footer.center), third, 'center', footY);
    set(value(style.footer.right), third, 'right', footY);
  });
}

function runningText(field: RunningField, page: Page, { article, master, labels }: Context): string {
  const { publication } = article;
  switch (field) {
    case 'none':
      return '';
    case 'journal':
      return master.journal.title.trim();
    case 'issue':
      return labels.issue(publication.volume.trim(), publication.issue.trim(), publication.year.trim());
    case 'title':
      return article.runningTitle.trim() || article.title.trim();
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
  page.items.filter((i) => i.source && (typeof part === 'object' ? typeof i.source === 'object' && i.source.block === part.block : i.source === part));
