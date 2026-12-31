import { authorName, hasText, inlineText, isEmpty, numberAffiliations, type ArticlePart, type Block, type Inline, type Statement } from '../document/model';
import { LICENSE_TEXT, statementHeading, WORDING } from '../document/wording';
import { flowBlocks, type FlowLook } from './blocks';
import { INK, MUTED, sourceOf, type Context, type FlowItem, type FlowLines, type FlowRule } from './context';
import type { ParagraphOptions, Run } from './paragraph';
import { MM } from './units';

/** Everything around the body: masthead, title, authors, abstract, and the statements, notes and references that follow it. */

/** Shown in grey in the preview while something is missing; never part of the article. */
export interface Placeholders {
  title: string;
  journal: string;
  image: string;
}

const join = (parts: readonly string[], separator: string) => parts.filter(Boolean).join(separator);

export function masthead(context: Context, placeholders: Placeholders): FlowItem[] {
  const { master, style, article, words, left, width } = context;
  if (!style.masthead.show) return [];
  const { publication } = article;
  const items: FlowItem[] = [];
  if (master.logo) {
    const { resource } = master.logo;
    const scale = Math.min((style.masthead.logoHeight * MM) / master.logo.height, width / master.logo.width);
    const height = master.logo.height * scale;
    items.push({ type: 'block', height, before: 0, after: 6, draw: (y) => [{ type: 'image', x: left, y, width: master.logo!.width * scale, height, resource }] });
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
  const { issn, eissn } = master.journal;
  const details = join(
    [words.issue(publication.volume.trim(), publication.issue.trim(), publication.year.trim()), publication.articleNumber.trim(), issn.trim() && `ISSN ${issn.trim()}`, eissn.trim() && `eISSN ${eissn.trim()}`, publication.doi.trim() && doiLabel(publication.doi)],
    '   ',
  );
  if (details) items.push({ type: 'lines', lines: context.lines([{ text: details, style: context.text(style.fonts.heading, 8) }]), leading: 11, size: 8, x: left, color: MUTED, before: 1, after: 0, source: 'publication' });
  items.push({ type: 'rule', x: left, width, thickness: 0.75, color: style.accent, before: 5, after: 22 });
  return items;
}

export const doiLabel = (doi: string) => `DOI ${doi.trim().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, '')}`;

export function frontMatter(context: Context, placeholders: Placeholders): FlowItem[] {
  const { article, style, words, left } = context;
  const { align, size } = style.title;
  const { heading, body } = style.fonts;
  const items: FlowItem[] = [];
  type Options = { size: number; leading: number; before: number; after: number; source: ArticlePart; color?: string; placeholder?: boolean; keepWithNext?: boolean; x?: number; layout?: Partial<ParagraphOptions> };
  const add = (runs: Run[], { layout, color = INK, x = left, ...rest }: Options) => items.push({ type: 'lines', lines: context.lines(runs, { align, ...layout }), x, color, ...rest });
  const small = context.text(body, 8.5);
  const note = (text: string, source: ArticlePart, before = 0) => add([{ text, style: small }], { size: 8.5, leading: 12, before, after: 0, source, color: MUTED });

  if (style.title.showType) add([{ text: words.types[article.type], style: context.text(heading, 9, { weight: 700 }) }], { size: 9, leading: 12, before: 0, after: 5, source: 'title', color: style.accent });
  const hasTitle = !isEmpty(article.title);
  add(hasTitle ? context.runs(article.title, heading, size, { weight: 700 }) : [{ text: placeholders.title, style: context.text(heading, size, { weight: 700 }) }], { size, leading: size * 1.28, before: 0, after: 6, source: 'title', placeholder: !hasTitle, color: hasTitle ? INK : MUTED });
  if (!isEmpty(article.subtitle)) add(context.runs(article.subtitle, heading, size * 0.7), { size: size * 0.7, leading: size * 0.7 * 1.35, before: 0, after: 6, source: 'title', color: MUTED });
  if (article.reviewedWork.trim()) note(`${words.reviewedWork}${words.colon}${article.reviewedWork.trim()}`, 'title', 2);

  const { list, numberOf } = numberAffiliations(article);
  const named = article.authors.filter((a) => authorName(a));
  if (named.length) {
    const plain = context.text(body, 11);
    const mark = context.text(body, 7, { dy: -3.8 });
    const separator = article.language === 'ko' ? ', ' : words.listComma;
    const runs = named.flatMap((author, i) => {
      // Numbers are only needed to tell several affiliations apart.
      const marks = [...(list.length > 1 ? author.affiliations.flatMap((id) => numberOf.get(id) ?? []).sort((a, b) => a - b).map(String) : []), ...(author.corresponding ? ['*'] : [])].join(',');
      return [{ text: authorName(author), style: plain }, { text: marks, style: mark }, { text: i < named.length - 1 ? separator : '', style: plain }];
    });
    add(runs, { size: 11, leading: 16, before: 8, after: 4, source: 'authors' });
  }
  list.forEach(({ name }, i) => {
    const runs = list.length > 1 ? [{ text: String(i + 1), style: context.text(body, 6, { dy: -2.8 }) }, { text: ` ${name}`, style: small }] : [{ text: name, style: small }];
    add(runs, { size: 8.5, leading: 12, before: i ? 0 : 2, after: 0, source: 'authors', color: MUTED });
  });
  const corresponding = named.filter((a) => a.corresponding && a.email.trim());
  if (corresponding.length) note(`* ${words.corresponding}${words.colon}${corresponding.map((a) => (corresponding.length > 1 ? `${authorName(a)} ${a.email.trim()}` : a.email.trim())).join(words.separator)}`, 'authors');
  const { publication } = article;
  const dates = join((['received', 'revised', 'accepted', 'published'] as const).map((key) => publication[key].trim() && `${words[key]}${words.colon}${publication[key].trim()}`), '   ');
  if (dates) note(dates, 'publication', 4);

  items.push(...abstract(context, { title: words.abstract, keywordsLabel: words.keywords, blocks: article.abstract, keywords: article.keywords, sources: ['abstract', 'keywords'] }, placeholders));
  for (const translation of article.translations) {
    if (!isEmpty(translation.title)) items.push({ type: 'lines', lines: context.lines(context.runs(translation.title, heading, size * 0.68, { weight: 700 }), { align }), leading: size * 0.68 * 1.3, size: size * 0.68, x: left, color: INK, before: 12, after: 0, keepWithNext: true, source: 'translations' });
    const own = WORDING[translation.language];
    items.push(...abstract(context, { title: own.abstract, keywordsLabel: own.keywords, blocks: translation.abstract, keywords: translation.keywords, sources: ['translations', 'translations'], separator: own.separator, colon: own.colon }, placeholders));
  }
  const license = publication.license === 'custom' ? publication.licenseText.trim() : (LICENSE_TEXT[publication.license] ?? '');
  const rights = join([publication.copyright.trim(), license], '   ');
  if (rights) note(rights, 'publication', 6);
  items.at(-1)!.after += 12;
  return items;
}

function abstract(context: Context, content: { title: string; keywordsLabel: string; blocks: readonly Block[]; keywords: readonly string[]; sources: [ArticlePart, ArticlePart]; separator?: string; colon?: string }, placeholders: Placeholders): FlowItem[] {
  const { style, words, left, width } = context;
  const keywords = content.keywords.map((k) => k.trim()).filter(Boolean);
  const written = hasText(content.blocks);
  if (!written && !keywords.length) return [];
  const { size, rules } = style.abstract;
  const inset = style.abstract.inset * MM;
  const leading = Math.min(style.body.leading, 1.6);
  const look: FlowLook = { size, leading, align: style.body.align, x: left + inset, width: width - 2 * inset, indent: 0, indentAfterHeading: false, gap: 3, headings: 'run-in', source: () => content.sources[0], imagePlaceholder: placeholders.image };
  const label = context.text(style.fonts.heading, size, { weight: 700 });
  const items: FlowItem[] = [];
  const rule = (before: number, after: number): FlowRule => ({ type: 'rule', x: look.x, width: look.width, thickness: 0.5, color: style.accent, before, after });
  const gap = rules ? 8 : 16;
  if (rules) items.push({ ...rule(14, 8), keepWithNext: true });
  if (written) {
    items.push({ type: 'lines', lines: context.lines([{ text: content.title, style: label }], { align: style.title.align, width: look.width }), size, leading: size * leading, x: look.x, before: gap, after: 2, source: content.sources[0], color: style.accent, keepWithNext: true });
    items.push(...flowBlocks(context, content.blocks, look));
  }
  if (keywords.length) {
    const runs = [{ text: `${content.keywordsLabel}${content.colon ?? words.colon}`, style: label }, { text: keywords.join(content.separator ?? words.separator), style: context.text(style.fonts.body, size) }];
    items.push({ type: 'lines', lines: context.lines(runs, { width: look.width }), size, leading: size * leading, x: look.x, before: written ? 4 : gap, after: 0, source: content.sources[1], color: INK });
  }
  if (rules) items.push(rule(8, 6));
  return items;
}

// ------------------------------------------------------------ after the body

const smallLook = (context: Context, placeholders: Placeholders, source: ArticlePart): FlowLook => {
  const { style, left, width } = context;
  return { size: style.body.size * 0.9, leading: Math.min(style.body.leading, 1.6), align: style.body.align, x: left, width, indent: 0, indentAfterHeading: false, gap: 2, headings: 'run-in', source: () => source, imagePlaceholder: placeholders.image };
};

/** Heading of a section the app adds itself. */
function endHeading(context: Context, text: string, source: ArticlePart, level: 'h1' | 'h2'): FlowLines {
  const { fonts, headings, accent } = context.style;
  const look = headings[level];
  const size = level === 'h1' ? look.size : Math.min(look.size, context.style.body.size * 1.05);
  return { type: 'lines', lines: context.lines([{ text, style: context.text(fonts.heading, size, { weight: 700 }) }], { align: look.align }), leading: size * 1.35, size, x: context.left, color: level === 'h1' ? accent : INK, keepWithNext: true, before: look.before, after: look.after, source };
}

/** What a statement says. An empty contributions statement is written from the authors' roles. */
export function statementBlocks(context: Context, statement: Statement): Block[] {
  if (statement.kind !== 'credit' || hasText(statement.content)) return statement.content;
  const { words, article } = context;
  const lines = article.authors.filter((a) => a.roles.length && authorName(a)).map((a) => `${authorName(a)}${words.colon}${a.roles.map((r) => words.roles[r]).join(words.listComma)}`);
  return lines.length ? [{ ...statement.content[0]!, type: 'paragraph', content: [{ text: `${lines.join(words.separator)}` }] } as Block] : [];
}

export function statements(context: Context, placeholders: Placeholders): FlowItem[] {
  return context.article.statements.flatMap((statement) => {
    const blocks = statementBlocks(context, statement);
    const source = { statement: statement.id };
    const body = flowBlocks(context, blocks, smallLook(context, placeholders, source));
    if (!body.length) return [];
    const heading = statementHeading(context.article.language, statement);
    return heading ? [endHeading(context, heading, source, 'h2'), ...body] : body;
  });
}

/** Lines of a note with its number hanging in front. */
export function noteLines(context: Context, id: string): FlowLines | null {
  const note = context.article.notes.find((n) => n.id === id);
  if (!note) return null;
  const { style, left, width } = context;
  const size = style.body.size * 0.82;
  const [number] = context.lines([{ text: String(context.numbering.notes.get(id) ?? '?'), style: context.text(style.fonts.body, size * 0.7, { dy: -0.3 * size }) }]);
  const hang = size * 1.5;
  const lines = context.lines(context.runs(isEmpty(note.content) ? [{ text: '\u2013' }] : note.content, style.fonts.body, size), { width: width - hang, align: style.body.align });
  return { type: 'lines', lines, leading: size * 1.35, size, x: left + hang, color: INK, before: 0, after: 1, source: { note: id }, marker: number && { line: number, x: left + hang - number.width - 3 } };
}

export function endnotes(context: Context): FlowItem[] {
  const { article, numbering, words } = context;
  const kinds = new Map(article.notes.map((n) => [n.id, n.kind]));
  const items = [...numbering.notes.keys()].filter((id) => kinds.get(id) === 'endnote').flatMap((id) => noteLines(context, id) ?? []);
  return items.length ? [endHeading(context, words.notes, 'notes', 'h1'), ...items] : [];
}

export function references(context: Context): FlowItem[] {
  const { article, style, words, left, width } = context;
  const entries = article.references.filter((r) => !isEmpty(r.content));
  if (!entries.length) return [];
  const size = style.body.size * 0.88;
  const font = style.fonts.body;
  const numbered = style.references.numbering === 'brackets';
  const label = (n: number) => context.lines([{ text: `[${n}]`, style: context.text(font, size) }])[0]!;
  const hang = numbered ? label(article.references.length).width + size * 0.6 : size * 2;
  const items = entries.map((entry): FlowLines => {
    const number = numbered ? label(context.numbering.references.get(entry.id)!) : undefined;
    const lines = context.cache.get(entry, context.cacheKey, String(hang), () => {
      const runs = context.runs(entry.content as Inline[], font, size);
      return numbered ? context.lines(runs, { width: width - hang, align: style.body.align }) : hanging(context, runs, width, hang, style.body.align);
    });
    return { type: 'lines', lines, leading: size * 1.4, size, x: left + hang, color: INK, before: 2, after: 2, source: { reference: entry.id }, marker: number && { line: number, x: left + hang - number.width - size * 0.6 } };
  });
  return [endHeading(context, words.references, 'references', 'h1'), ...items];
}

/** Without a number the first line starts at the margin and the others stand in. */
const hanging = (context: Context, runs: Run[], width: number, hang: number, align: ParagraphOptions['align']) => context.lines(runs, { width: width - hang, indent: -hang, align });

export const bodyLook = (context: Context, placeholders: Placeholders): FlowLook => {
  const { body } = context.style;
  return { size: body.size, leading: body.leading, align: body.align, x: context.left, width: context.width, indent: body.indent * body.size, indentAfterHeading: body.indentAfterHeading, gap: body.paragraphGap, headings: 'body', source: sourceOf, imagePlaceholder: placeholders.image };
};

export const plainTitle = (context: Context) => context.article.runningTitle.trim() || context.plain(context.article.title) || inlineText(context.article.title);
