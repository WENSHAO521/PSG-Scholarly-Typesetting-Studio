import { authorName, hasText, inlineText, isEmpty, numberAffiliations, PARTS, splitAppendices, type Article, type ArticleLanguage, type ArticlePart, type Block, type BlockOf, type Inline, type Statement } from '../document/model';
import { listMarkers, numberArticle, referenceText, type Numbering } from '../document/numbering';
import { LICENSE_TEXT, statementHeading, WORDING } from '../document/wording';
import { fontOrder, MATH_FAMILY, type LocalFont } from '../fonts/catalog';
import { parseTex } from '../math/tex';
import type { Adjustments, JournalMaster, RunningField } from '../master/model';
import { formula } from './formula';

/**
 * Turns an article and a journal master into the data that template.typ sets. Only this file knows both sides;
 * it decides what stands where and in which style, and leaves every position on the page to the typesetting engine.
 */

export const MM = 72 / 25.4;
export const INK = '#16181d';
export const MUTED = '#5a6068';

/** Shown in grey while something is missing; never part of the article and never exported. */
export interface Placeholders {
  title: string;
  image: string;
}
/** Takes the room of the placeholders without printing them, so a proof has the same pages as the preview. */
export const BLANK: Placeholders = { title: '\u00a0', image: '' };

export interface SheetOptions {
  placeholders: Placeholders | null;
  watermark: string | null;
  /** Front matter gets pages of its own because it does not fit above the columns. */
  frontAlone?: boolean;
  /** Tables over all columns that are longer than a page. */
  longTables?: ReadonlySet<string>;
  /** Pictures the engine cannot draw, with the name of the format that is to blame, or null if they are missing or broken. A frame stands for them. */
  undrawable?: ReadonlyMap<string, string | null>;
  localFonts?: ReadonlyMap<string, LocalFont>;
  /** Room left at the foot of the last page so its columns end level, in points. */
  balance?: number;
}

type Json = Record<string, unknown>;
export interface Sheet extends Json {
  sections: { columns: number; top: Json[]; blocks: Json[]; clearance: number; balance?: number }[];
}

const LOCALE: Record<ArticleLanguage, { language: string; region: string | null }> = {
  en: { language: 'en', region: 'GB' },
  'zh-Hans': { language: 'zh', region: 'CN' },
  'zh-Hant': { language: 'zh', region: 'TW' },
  ko: { language: 'ko', region: 'KR' },
};
const join = (parts: readonly string[], separator: string) => parts.filter(Boolean).join(separator);
export const doiLabel = (doi: string) => `DOI ${bareDoi(doi)}`;
export const bareDoi = (doi: string) => doi.trim().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, '');
export const orcidId = (orcid: string) => /(\d{4}-\d{4}-\d{4}-\d{3}[\dX])\/?$/i.exec(orcid.trim())?.[1]?.toUpperCase() ?? '';

/** The label a part of the article carries through typesetting, so that a click on the page finds it again. */
export function partLabel(part: ArticlePart): string {
  if (typeof part === 'string') return part;
  const [kind, id] = Object.entries(part)[0]!;
  return `${kind}:${id}`;
}
export function labelPart(label: string): ArticlePart | null {
  const at = label.indexOf(':');
  if (at < 0) return PARTS.find((p) => p === label) ?? null;
  const [kind, id] = [label.slice(0, at), label.slice(at + 1)];
  return kind === 'block' ? { block: id } : kind === 'note' ? { note: id } : kind === 'statement' ? { statement: id } : kind === 'reference' ? { reference: id } : null;
}

export const imageFile = (resource: string) => `/images/${resource}`;

/** The first letter with a direction runs from right to left. */
const RTL_FIRST = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u;

class Builder {
  readonly words;
  readonly numbering: Numbering;
  private readonly noted = new Set<string>();
  /** Labels that stand in the document exactly once, which links may therefore lead to. */
  private readonly targets: Set<string>;

  constructor(
    readonly article: Article,
    readonly master: JournalMaster,
    readonly adjustments: Adjustments,
    readonly options: SheetOptions,
  ) {
    this.words = WORDING[article.language];
    this.numbering = numberArticle(article);
    const present = (b: Block) => !(b.type === 'equation' ? !b.tex.trim() : 'content' in b && isEmpty(b.content));
    this.targets = new Set([...article.body.filter(present).map((b) => `block:${b.id}`), ...article.references.filter((r) => !isEmpty(r.content)).map((r) => `reference:${r.id}`)]);
  }

  get style() {
    return this.master.style;
  }

  runs(content: readonly Inline[]): Json[] {
    return content.map((run): Json => {
      if ('math' in run) return { math: formula(parseTex(run.math).node), alt: run.math };
      if ('note' in run) return this.note(run.note);
      const marks = Object.fromEntries((run.marks ?? []).map((m) => [m, true]));
      if ('text' in run && run.text !== undefined && !('cite' in run) && !('xref' in run)) return { text: run.text, ...marks, ...('href' in run && run.href ? { href: run.href } : {}) };
      const reference = run as Extract<Inline, { cite: string[] } | { xref: string }>;
      const label = 'cite' in reference ? `reference:${reference.cite[0]}` : `block:${reference.xref}`;
      return { text: referenceText(reference, this.numbering, this.article.references, this.style.references.numbering), ...marks, ...(this.targets.has(label) ? { to: label } : {}) };
    });
  }

  private note(id: string): Json {
    const shown = String(this.numbering.notes.get(id) ?? '?');
    const note = this.article.notes.find((n) => n.id === id);
    if (note?.kind !== 'footnote' || this.noted.has(id)) return { note: id, shown };
    this.noted.add(id);
    return { note: id, shown, body: isEmpty(note.content) ? [{ text: '\u2013' }] : this.runs(note.content) };
  }

  plain(content: readonly Inline[]): string {
    return content.map((run) => ('cite' in run || 'xref' in run ? referenceText(run, this.numbering, this.article.references, this.style.references.numbering) : 'note' in run ? '' : inlineText([run]))).join('').replace(/\s+/g, ' ').trim();
  }

  // --------------------------------------------------------- front matter

  front(): Json[] {
    const { article, style, words, master, options } = this;
    const { publication } = article;
    const { align, size } = style.title;
    const items: Json[] = [];
    if (style.masthead.show) {
      if (master.logo) {
        const { resource, width, height } = master.logo;
        const scale = Math.min((style.masthead.logoHeight * MM) / height, this.textWidth / width);
        items.push({ kind: 'logo', file: imageFile(resource), width: width * scale, height: height * scale, alt: master.journal.title });
      }
      const title = master.journal.title.trim();
      if (title) items.push(line([{ text: title }], { font: 'heading', size: 13, leading: 1.25, weight: 700, color: style.accent, after: 1 }));
      const { issn, eissn } = master.journal;
      const details = join([words.issue(publication.volume.trim(), publication.issue.trim(), publication.year.trim()), publication.articleNumber.trim(), issn.trim() && `ISSN ${issn.trim()}`, eissn.trim() && `eISSN ${eissn.trim()}`], '   ');
      const doi = bareDoi(publication.doi);
      if (details || doi) items.push(line([...(details ? [{ text: details + (doi ? '   ' : '') }] : []), ...(doi ? [{ text: `DOI ${doi}`, href: `https://doi.org/${encodeURI(doi)}` }] : [])], { id: 'publication', font: 'heading', size: 8, leading: 1.38, color: MUTED, before: 1 }));
      items.push({ kind: 'rule', thickness: 0.75, color: style.accent, before: 5, after: 18 });
    }
    if (style.title.showType) items.push(line([{ text: words.types[article.type] }], { id: 'title', font: 'heading', size: 9, leading: 1.33, weight: 700, color: style.accent, align, after: 5 }));
    const titled = !isEmpty(article.title);
    if (titled || options.placeholders) items.push({ ...line(titled ? this.runs(article.title) : [{ text: options.placeholders!.title }], { id: 'title', font: 'heading', size, leading: 1.28, weight: 700, color: titled ? INK : MUTED, align, after: 6 }), kind: titled ? 'title' : 'text' });
    if (!isEmpty(article.subtitle)) items.push(line(this.runs(article.subtitle), { id: 'title', font: 'heading', size: size * 0.7, leading: 1.35, color: MUTED, align, after: 6 }));
    const note = (runs: Json[], id: string, before = 0) => items.push(line(runs, { id, size: 8.5, leading: 1.4, color: MUTED, align, before }));
    if (article.reviewedWork.trim()) note([{ text: `${words.reviewedWork}${words.colon}${article.reviewedWork.trim()}` }], 'title', 2);

    const { list, numberOf } = numberAffiliations(article);
    const named = article.authors.filter((a) => authorName(a));
    if (named.length) {
      const separator = article.language === 'ko' ? ', ' : words.listComma;
      const runs = named.flatMap((author, i): Json[] => {
        const marks = [...(list.length > 1 ? author.affiliations.flatMap((id) => numberOf.get(id) ?? []).sort((a, b) => a - b).map(String) : []), ...(author.corresponding ? ['*'] : [])].join(',');
        const orcid = orcidId(author.orcid);
        return [{ text: authorName(author), ...(orcid ? { href: `https://orcid.org/${orcid}` } : {}) }, ...(marks ? [{ text: marks, sup: true }] : []), ...(i < named.length - 1 ? [{ text: separator }] : [])];
      });
      items.push(line(runs, { id: 'authors', size: 11, leading: 1.45, align, before: 8, after: 4 }));
    }
    list.forEach(({ name }, i) => note([...(list.length > 1 ? [{ text: String(i + 1), sup: true }, { text: '\u00a0' }] : []), { text: name }], 'authors', i ? 0 : 2));
    const corresponding = named.filter((a) => a.corresponding && a.email.trim());
    if (corresponding.length)
      note([{ text: `* ${words.corresponding}${words.colon}` }, ...corresponding.flatMap((a, i): Json[] => [{ text: `${i ? words.separator : ''}${corresponding.length > 1 ? `${authorName(a)} ` : ''}` }, { text: a.email.trim(), href: `mailto:${a.email.trim()}` }]).filter((r) => r.text)], 'authors');
    const orcids = named.flatMap((a) => (orcidId(a.orcid) ? [{ name: authorName(a), id: orcidId(a.orcid) }] : []));
    if (orcids.length) note([{ text: 'ORCID   ' }, ...orcids.flatMap(({ name, id }, i): Json[] => [{ text: `${i ? '   ' : ''}${name} ` }, { text: id, href: `https://orcid.org/${id}` }])], 'authors');
    const dates = join((['received', 'revised', 'accepted', 'published'] as const).map((key) => publication[key].trim() && `${words[key]}${words.colon}${publication[key].trim()}`), '   ');
    if (dates) note([{ text: dates }], 'publication', 4);

    items.push(...this.abstract({ title: words.abstract, keywordsLabel: words.keywords, blocks: article.abstract, keywords: article.keywords, ids: ['abstract', 'keywords'], separator: words.separator, colon: words.colon }));
    for (const translation of article.translations) {
      if (!isEmpty(translation.title)) items.push(line(this.runs(translation.title), { id: 'translations', font: 'heading', size: size * 0.68, leading: 1.3, weight: 700, align, before: 12, keep: true }));
      const own = WORDING[translation.language];
      items.push(...this.abstract({ title: own.abstract, keywordsLabel: own.keywords, blocks: translation.abstract, keywords: translation.keywords, ids: ['translations', 'translations'], separator: own.separator, colon: own.colon }));
    }
    const license = publication.license === 'custom' ? publication.licenseText.trim() : (LICENSE_TEXT[publication.license] ?? '');
    const rights = join([publication.copyright.trim(), license], '   ');
    if (rights) note([{ text: rights }], 'publication', 6);
    return items;
  }

  private abstract(content: { title: string; keywordsLabel: string; blocks: readonly Block[]; keywords: readonly string[]; ids: [string, string]; separator: string; colon: string }): Json[] {
    const { style } = this;
    const keywords = content.keywords.map((k) => k.trim()).filter(Boolean);
    const written = hasText(content.blocks);
    if (!written && !keywords.length) return [];
    const { size, rules } = style.abstract;
    const inset = style.abstract.inset * MM;
    const leading = Math.min(style.body.leading, 1.6);
    const rule = (before: number, after: number, keep = false) => ({ kind: 'rule', thickness: 0.5, color: style.accent, before, after, inset, keep });
    const gap = rules ? 8 : 16;
    return [
      ...(rules ? [rule(14, 8, true)] : []),
      ...(written ? [line([{ text: content.title }], { id: content.ids[0], font: 'heading', size, leading, weight: 700, color: style.accent, align: style.title.align, inset, before: gap, after: 2, keep: true }), ...this.flow(content.blocks, { size, leading, inset, indent: 0, gap: 3, runIn: true, id: () => content.ids[0] })] : []),
      ...(keywords.length ? [line([{ text: `${content.keywordsLabel}${content.colon}`, bold: true }, { text: keywords.join(content.separator) }], { id: content.ids[1], size, leading, inset, before: written ? 4 : gap })] : []),
      ...(rules ? [rule(8, 6)] : []),
    ];
  }

  // --------------------------------------------------------- running text

  flow(blocks: readonly Block[], look: { size: number; leading: number; inset?: number; indent: number; gap: number; runIn?: boolean; id: (block: Block) => string }): Json[] {
    const { style } = this;
    const { align } = style.body;
    const markers = listMarkers(blocks);
    const base = look.inset ?? 0;
    return blocks.flatMap((block, i): Json[] => {
      const id = look.id(block);
      const rtl = 'content' in block && RTL_FIRST.test(inlineText(block.content)) ? { rtl: true } : {};
      const adjust = this.adjustments[block.id] ?? {};
      const breaks = adjust.breakBefore ? [{ kind: 'break', to: adjust.breakBefore }] : [];
      const previous = blocks[i - 1];
      const next = blocks[i + 1];
      const outside = (factor: number) => Math.max(look.gap, look.size * factor);
      switch (block.type) {
        case 'figure':
          return [...breaks, this.figure(block, id, look)];
        case 'table':
          return [...breaks, this.table(block, id, look)];
        case 'equation': {
          if (!block.tex.trim()) return breaks;
          return [...breaks, { kind: 'equation', id, math: formula(parseTex(block.tex).node), alt: block.tex, number: this.numbering.labels.get(block.id) ?? null, size: look.size, gap: outside(0.9) }];
        }
        case 'heading':
          if (isEmpty(block.content)) return breaks;
          if (look.runIn) return [...breaks, line(this.runs(block.content), { id, font: 'heading', size: look.size, leading: look.leading, weight: 700, inset: base, before: 4, keep: true })];
          return [...breaks, this.heading(block, id)];
        case 'paragraph':
          if (isEmpty(block.content)) return breaks;
          return [...breaks, line(this.runs(block.content), { id, size: look.size, leading: look.leading, align, ...rtl, inset: base, before: look.gap, after: look.gap, indent: previous?.type === 'paragraph' || (style.body.indentAfterHeading && previous?.type !== 'equation') ? look.indent : 0 })];
        case 'quote':
          if (isEmpty(block.content)) return breaks;
          return [...breaks, line(this.runs(block.content), { id, size: look.size * 0.95, leading: look.leading, align, ...rtl, inset: base + look.size * 2, before: outside(0.6), after: outside(0.6) })];
        case 'listItem': {
          if (isEmpty(block.content)) return breaks;
          const width = look.size * 1.7;
          return [...breaks, line(this.runs(block.content), { id, size: look.size, leading: look.leading, align, inset: base + look.size * (0.15 + 1.7 * (block.level - 1)), insetRight: base, before: previous?.type === 'listItem' ? look.gap / 2 : outside(0.35), after: next?.type === 'listItem' ? look.gap / 2 : outside(0.35), marker: markers.get(block.id) ?? '', markerWidth: width, markerGap: look.size * 0.45 })];
        }
      }
    });
  }

  private heading(block: BlockOf<'heading'>, id: string): Json {
    const { headings, accent } = this.style;
    const shape = headings[`h${Math.min(3, block.level) as 1 | 2 | 3}`];
    const plainNumber = this.numbering.headings.get(block.id);
    // Appendices carry their letter whatever the numbering of sections.
    const number = plainNumber && /^[A-Z]/.test(plainNumber) ? (block.level === 1 ? this.words.appendix(plainNumber) : plainNumber) : headings.numbering === 'decimal' ? plainNumber : undefined;
    return { ...line([...(number ? [{ text: `${number}\u2002` }] : []), ...this.runs(block.content)], { id, font: 'heading', size: shape.size, leading: 1.35, weight: shape.weight, italic: shape.italic, align: shape.align, color: block.level === 1 ? accent : INK, before: shape.before, after: shape.after, keep: true }), kind: 'heading', level: block.level };
  }

  /** A heading the app adds itself. */
  private ending(text: string, id: string, level: 'h1' | 'h2'): Json {
    const shape = this.style.headings[level];
    const size = level === 'h1' ? shape.size : Math.min(shape.size, this.style.body.size * 1.05);
    return { ...line([{ text }], { id, font: 'heading', size, leading: 1.35, weight: 700, align: shape.align, color: level === 'h1' ? this.style.accent : INK, before: shape.before, after: shape.after, keep: true }), kind: 'heading', level: level === 'h1' ? 1 : 2 };
  }

  private caption(label: string | undefined, caption: readonly Inline[]): Json | null {
    const runs = [...(label ? [{ text: `${label}${isEmpty(caption) ? '' : '\u2002'}`, bold: true }] : []), ...(isEmpty(caption) ? [] : this.runs(caption))];
    return runs.length ? { runs } : null;
  }

  private figure(block: BlockOf<'figure'>, id: string, look: { size: number }): Json {
    const adjust = this.adjustments[block.id] ?? {};
    const images = block.images.map((image): Json => this.options.undrawable?.has(image.resource) ? { missing: this.options.undrawable.get(image.resource) ?? this.options.placeholders?.image ?? '', alt: image.alt || null } : ({ file: imageFile(image.resource), alt: image.alt || this.plain(block.caption) || null, ...(adjust.width ? { width: adjust.width * MM } : {}) }));
    return {
      kind: 'figure', id, span: adjust.span ?? false, float: adjust.float ?? false,
      columns: Math.min(3, Math.max(1, images.length === 4 ? 2 : images.length)),
      images: images.length ? images : [{ missing: this.options.placeholders?.image ?? '' }],
      caption: this.caption(this.numbering.labels.get(block.id), block.caption), captionSize: look.size * 0.88, captionAlign: images.length ? 'center' : 'left',
      alt: images.map((i) => i.alt).filter(Boolean).join('; ') || this.numbering.labels.get(block.id) || '',
    };
  }

  private table(block: BlockOf<'table'>, id: string, look: { size: number }): Json {
    const adjust = this.adjustments[block.id] ?? {};
    return {
      kind: 'table', id, span: (adjust.span ?? false) && !this.options.longTables?.has(block.id), float: adjust.float ?? false,
      columns: block.columns, headerRows: Math.min(block.headerRows, block.rows.length - 1), size: look.size * 0.88,
      rows: block.rows.map((row) => row.map(({ content, ...cell }) => ({ ...cell, runs: this.runs(content) }))),
      caption: this.caption(this.numbering.labels.get(block.id), block.caption), captionSize: look.size * 0.88, captionAlign: 'left',
      notes: isEmpty(block.notes) ? null : { runs: this.runs(block.notes) },
    };
  }

  // -------------------------------------------------------- after the body

  body = (blocks: readonly Block[]) => {
    const { body } = this.style;
    return this.flow(blocks, { size: body.size, leading: body.leading, indent: body.indent * body.size, gap: body.paragraphGap, id: (b) => `block:${b.id}` });
  };

  /** What a statement says. An empty contributions statement is written from the authors' roles. */
  private statementBlocks(statement: Statement): readonly Block[] {
    if (statement.kind !== 'credit' || hasText(statement.content)) return statement.content;
    const { words, article } = this;
    const lines = article.authors.filter((a) => a.roles.length && authorName(a)).map((a) => `${authorName(a)}${words.colon}${a.roles.map((r) => words.roles[r]).join(words.listComma)}`);
    return lines.length ? [{ id: statement.id, type: 'paragraph', content: [{ text: lines.join(words.separator) }] }] : [];
  }

  statements(): Json[] {
    const { body } = this.style;
    return this.article.statements.flatMap((statement) => {
      const id = `statement:${statement.id}`;
      const blocks = this.flow(this.statementBlocks(statement), { size: body.size * 0.9, leading: Math.min(body.leading, 1.6), indent: 0, gap: 2, runIn: true, id: () => id });
      const heading = statementHeading(this.article.language, statement);
      return blocks.length && heading ? [this.ending(heading, id, 'h2'), ...blocks] : blocks;
    });
  }

  endnotes(): Json[] {
    const { article, numbering, words, style } = this;
    const size = style.body.size * 0.88;
    const items = [...numbering.notes].flatMap(([id, n]): Json[] => {
      const note = article.notes.find((x) => x.id === id);
      return note?.kind === 'endnote' ? [line(isEmpty(note.content) ? [{ text: '\u2013' }] : this.runs(note.content), { id: `note:${id}`, size, leading: 1.4, align: style.body.align, after: 1, marker: String(n), markerWidth: size * 1.4, markerGap: size * 0.5 })] : [];
    });
    return items.length ? [this.ending(words.notes, 'notes', 'h1'), ...items] : [];
  }

  references(): Json[] {
    const { article, style, words, numbering } = this;
    const entries = article.references.filter((r) => !isEmpty(r.content));
    if (!entries.length) return [];
    const size = style.body.size * 0.88;
    const numbered = style.references.numbering === 'brackets';
    const width = size * (0.9 + 0.55 * String(article.references.length).length);
    return [
      this.ending(words.references, 'references', 'h1'),
      ...entries.map((entry) => line(this.runs(entry.content), { id: `reference:${entry.id}`, size, leading: 1.4, align: style.body.align, before: 2, after: 2, ...(numbered ? { marker: `[${numbering.references.get(entry.id)}]`, markerWidth: width, markerGap: size * 0.5 } : { hang: size * 2 }) })),
    ];
  }

  // ----------------------------------------------------------------- pages

  get pageSize(): { width: number; height: number } {
    const { width, height } = this.style.page;
    return { width: width * MM, height: height * MM };
  }
  get textWidth() {
    const { margins } = this.style.page;
    return this.pageSize.width - (margins.left + margins.right) * MM;
  }

  running(field: RunningField): Json | null {
    const { article, master, words } = this;
    const { publication } = article;
    const text = { none: '', journal: master.journal.title.trim(), issue: words.issue(publication.volume.trim(), publication.issue.trim(), publication.year.trim()), title: article.runningTitle.trim() || this.plain(article.title), authors: runningAuthors(article), page: '', doi: bareDoi(publication.doi) && doiLabel(publication.doi) }[field];
    return field === 'page' ? { page: true } : text ? { text } : null;
  }

  sections(): Sheet['sections'] {
    const { article, options, style, adjustments } = this;
    const columns = style.page.columns;
    const front = this.front();
    const { main, appendices } = splitAppendices(article.body);
    const sections: Sheet['sections'] = [];
    const open = (count: number, top: Json[] = []) => sections.push({ columns: count, top, blocks: [], clearance: 18 });
    if (columns === 1) {
      open(1);
      sections[0]!.blocks.push(...front, { kind: 'rule', thickness: 0, color: INK, before: 0, after: 8 });
    } else if (options.frontAlone) {
      open(1);
      sections[0]!.blocks.push(...front);
      open(columns);
    } else open(columns, front);

    // Tables longer than a page and parts set to one column get pages with a single column; everything else flows on.
    const add = (blocks: Json[], wide: (block: Json) => boolean) => {
      for (const block of blocks) {
        const count = columns > 1 && wide(block) ? 1 : columns;
        if (sections.at(-1)!.columns !== count) open(count);
        sections.at(-1)!.blocks.push(block);
      }
    };
    const long = (block: Json) => block.kind === 'table' && (options.longTables?.has(String(block.id).slice(6)) ?? false);
    let single = false;
    const placed = (block: Json) => {
      if (block.kind === 'heading' && block.level === 1) single = adjustments[String(block.id).slice(6)]?.columns === 1;
      return single || long(block);
    };
    add(this.body(main), placed);
    add([...this.statements(), ...this.endnotes(), ...this.references()], () => style.page.backColumns === 'one');
    add(this.body(appendices), placed);
    if (options.balance) sections.at(-1)!.balance = options.balance;
    return sections.filter((s) => s.top.length || s.blocks.length);
  }

  build(): Sheet {
    const { article, style, options } = this;
    const { page, body, fonts } = style;
    const { language, region } = LOCALE[article.language];
    const local = options.localFonts ?? new Map<string, LocalFont>();
    const citation = join([this.master.journal.title.trim(), this.words.issue(article.publication.volume.trim(), article.publication.issue.trim(), article.publication.year.trim()), bareDoi(article.publication.doi) && doiLabel(article.publication.doi)], ', ');
    return {
      info: { title: this.plain(article.title), authors: article.authors.map(authorName).filter(Boolean), keywords: article.keywords.map((k) => k.trim()).filter(Boolean), description: citation || null, language, region },
      page: { ...this.pageSize, top: page.margins.top * MM, bottom: page.margins.bottom * MM, left: page.margins.left * MM, right: page.margins.right * MM, facing: page.facing, gutter: page.gutter * MM, first: article.publication.firstPage, firstShift: page.firstTop === null ? 0 : (page.firstTop - page.margins.top) * MM },
      columns: page.columns,
      fonts: { body: fontOrder(fonts.body, article.language, local), heading: fontOrder(fonts.heading, article.language, local), math: [MATH_FAMILY, ...fontOrder(fonts.body, 'en', local)] },
      look: { ink: INK, muted: MUTED, noteSize: body.size * 0.82, justify: body.align === 'justify', hyphenate: body.hyphenate, kerning: body.kerning, tracking: body.tracking, wordSpacing: body.wordSpacing, keepLines: body.keepLines ? 10 : 0, overhang: body.overhang },
      header: { left: this.running(style.header.left), right: this.running(style.header.right), rule: style.header.rule, onFirst: !style.masthead.show },
      footer: { left: this.running(style.footer.left), center: this.running(style.footer.center), right: this.running(style.footer.right) },
      watermark: options.watermark,
      sections: this.sections(),
    };
  }
}

/** Only what differs from the template's own defaults needs to be given. */
const line = (runs: Json[], options: Json & { size: number; leading: number }): Json => ({ kind: 'text', align: 'left', before: 0, after: 0, ...options, runs });

function runningAuthors({ authors, language }: Article): string {
  const names = authors.map((a) => (language === 'en' && !/[\p{Script=Han}\p{Script=Hangul}]/u.test(a.familyName) ? a.familyName.trim() || a.givenName.trim() : authorName(a))).filter(Boolean);
  if (names.length <= 2) return names.join(language === 'en' ? ' and ' : language === 'ko' ? ', ' : '、');
  return language === 'en' ? `${names[0]} et al.` : language === 'ko' ? `${names[0]} 외` : `${names[0]} 等`;
}

export const describe = (article: Article, master: JournalMaster, adjustments: Adjustments, options: SheetOptions): Sheet => new Builder(article, master, adjustments, options).build();
