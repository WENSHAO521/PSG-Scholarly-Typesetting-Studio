import { authorName, hasText, inlineText, isEmpty, numberAffiliations, PARTS, splitAppendices, type Article, type ArticleLanguage, type ArticlePart, type Block, type BlockOf, type Inline, type Statement } from '../document/model';
import { decimalSplit, placed } from '../document/table';
import { citationForm, listMarkers, numberArticle, partLetter, referenceText, roman, type Numbering } from '../document/numbering';
import { LICENSE_TEXT, statementHeading, WORDING } from '../document/wording';
import { fontOrder, MATH_FAMILY, type LocalFont } from '../fonts/catalog';
import { parseTex } from '../math/tex';
import type { Adjustments, Band, JournalMaster, LayoutStyle, RunningField } from '../master/model';
import { formatDate, identifier, issueWording, printedArticle } from './imprint';
import { formula } from './formula';

/**
 * Turns an article and a journal master into the data that template.typ sets. Only this file knows both sides;
 * it decides what stands where and in which style, and leaves every position on the page to the typesetting engine.
 */

export const MM = 72 / 25.4;
export const INK = '#16181d';
export const MUTED = '#5a6068';
const PAPER = '#ffffff';
/** A light ground of the same hue, pale enough for text in ink. */
export const tinted = (hex: string, share = 0.08) => `#${[1, 3, 5].map((i) => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * share).toString(16).padStart(2, '0')).join('')}`;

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
  /** Front matter over two of three columns: the block before which the second column is kept free for it, with others to try, or that it needs all three. */
  corner?: { before: string; others: string[] } | 'none';
  /** Tables over all columns that are longer than a page. */
  longTables?: ReadonlySet<string>;
  /** Pictures the engine cannot draw, with the name of the format that is to blame, or null if they are missing or broken. A frame stands for them. */
  undrawable?: ReadonlyMap<string, string | null>;
  /** Pictures in printing inks, for the checks. */
  cmyk?: ReadonlySet<string>;
  localFonts?: ReadonlyMap<string, LocalFont>;
  /** Room left at the foot of the last page so its columns end level, in points. */
  balance?: number;
}

type Json = Record<string, unknown>;
export interface Sheet extends Json {
  sections: { columns: number; top: Json[]; blocks: Json[]; clearance: number; balance?: number; corner?: Json[] }[];
}

const LOCALE: Record<ArticleLanguage, { language: string; region: string | null }> = {
  en: { language: 'en', region: 'GB' },
  'zh-Hans': { language: 'zh', region: 'CN' },
  'zh-Hant': { language: 'zh', region: 'TW' },
  ko: { language: 'ko', region: 'KR' },
};
const join = (parts: readonly string[], separator: string) => parts.filter(Boolean).join(separator);
export const orcidId = (orcid: string) => /(\d{4}-\d{4}-\d{4}-\d{3}[\dX])\/?$/i.exec(orcid.trim())?.[1]?.toUpperCase() ?? '';

/** The label a part of the article carries through typesetting, so that a click on the page finds it again. */
export function partLabel(part: ArticlePart): string {
  if (typeof part === 'string') return part;
  const [kind, id] = Object.entries(part)[0]!;
  return `${kind}:${id}`;
}
/** A second place of the same part on a page, such as the address of an author whose name stands elsewhere, is named `authors~contact`. */
export function labelPart(name: string): ArticlePart | null {
  const label = name.replace(/(?<=.)~.*$/, '');
  const at = label.indexOf(':');
  if (at < 0) return PARTS.find((p) => p === label) ?? null;
  const [kind, id] = [label.slice(0, at), label.slice(at + 1)];
  return kind === 'block' ? { block: id } : kind === 'note' ? { note: id } : kind === 'statement' ? { statement: id } : kind === 'reference' ? { reference: id } : null;
}

export const imageFile = (resource: string) => `/images/${resource}`;

/** Space between the margin column on the first page and the text, in points. */
const RAIL_GAP = 11;
/** The smallest useful margin column, and what stays free between it and the edge of the page, in points. */
const RAIL = { least: 22 * MM, edge: 8 * MM };

/** The margin column beside the text of the first page, if this master has one and there is room for it. */
export function railOf({ page, front }: LayoutStyle): { width: number; reach: number } | null {
  if (front.layout !== 'rail') return null;
  const margin = page.facing ? page.margins.right : page.margins.left;
  const width = Math.min(front.sideWidth * MM, margin * MM - RAIL_GAP - RAIL.edge);
  return width < RAIL.least ? null : { width, reach: width + RAIL_GAP };
}

/**
 * A title breaks between words. Chinese has no spaces, so its words are found here and marked to stay whole;
 * a single last character goes with the word before it. Korean breaks at its spaces.
 */
export function wholeWords(text: string, language: ArticleLanguage): [string, boolean][] | null {
  if (language === 'en' || text.includes('\n') || !/[\p{Script=Han}\p{Script=Hangul}]/u.test(text)) return null;
  if (language !== 'ko' && typeof Intl.Segmenter !== 'function') return null;
  const parts: [string, boolean][] = language === 'ko' ? text.split(/(\s+)/).filter(Boolean).map((word) => [word, /\S/.test(word)]) : [...new Intl.Segmenter(language, { granularity: 'word' }).segment(text)].map(({ segment, isWordLike }) => [segment, isWordLike === true]);
  const last = parts.findLastIndex(([, word]) => word);
  if (last > 0 && parts[last - 1]![1] && [...parts[last]![0]].length === 1) parts.splice(last - 1, 2, [parts[last - 1]![0] + parts[last]![0], true]);
  // A very long word may have to be divided after all.
  return parts.map(([word, whole]) => [word, whole && word.length > 1 && word.length <= 12]);
}

/** The first letter with a direction runs from right to left. */
const RTL_FIRST = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u;

class Builder {
  readonly words;
  readonly numbering: Numbering;
  private readonly noted = new Set<string>();
  /** Labels that stand in the document exactly once, which links may therefore lead to. */
  private readonly targets: Set<string>;
  /** Languages other than the article's own that have been set. */
  private readonly locales = new Set<ArticleLanguage>();

  constructor(
    readonly article: Article,
    readonly master: JournalMaster,
    readonly adjustments: Adjustments,
    readonly options: SheetOptions,
  ) {
    this.words = WORDING[article.language];
    this.rail = railOf(master.style);
    this.numbering = numberArticle(article);
    const present = (b: Block) => !(b.type === 'equation' ? !b.tex.trim() : 'content' in b && isEmpty(b.content));
    this.targets = new Set([...article.body.filter(present).map((b) => `block:${b.id}`), ...article.references.filter((r) => !isEmpty(r.content)).map((r) => `reference:${r.id}`)]);
  }

  get style() {
    return this.master.style;
  }

  runs(content: readonly Inline[]): Json[] {
    return content.map((run, i): Json => {
      if ('math' in run) return { math: formula(parseTex(run.math).node), alt: run.math };
      if ('note' in run) return this.note(run.note);
      const marks = Object.fromEntries((run.marks ?? []).map((m) => [m, true]));
      if ('text' in run && run.text !== undefined && !('cite' in run) && !('xref' in run)) {
        // A raised number stands right at the word before it. Only on the page: the article keeps its space.
        const next = content[i + 1];
        const raised = next && 'cite' in next && next.text === undefined && this.form === 'superscript';
        return { text: raised ? run.text.replace(/ $/, '') : run.text, ...marks, ...('href' in run && run.href ? { href: run.href } : {}) };
      }
      const reference = run as Extract<Inline, { cite: string[] } | { xref: string }>;
      const label = 'cite' in reference ? `reference:${reference.cite[0]}` : `block:${reference.xref}`;
      // What the editor typed for a citation stands as it was typed.
      const form = 'cite' in reference && reference.text === undefined ? this.form : 'brackets';
      return { text: referenceText(reference, this.numbering, this.article.references, this.form), ...marks, ...(form === 'superscript' ? { sup: true } : form === 'parentheses' ? { italic: true } : {}), ...(this.targets.has(label) ? { to: label } : {}) };
    });
  }

  private get form() {
    return citationForm(this.style.references);
  }
  /** For the small text around the article, where the master gives it a font of its own. */
  private get detail() {
    return this.style.fonts.detail ? { font: 'detail' } : {};
  }

  /** Like `runs`, for titles and headings. */
  private titleRuns(content: readonly Inline[], language = this.article.language): Json[] {
    if (this.asBefore) return this.runs(content);
    return this.runs(content).map((run) => {
      const words = typeof run.text === 'string' ? wholeWords(run.text, language) : null;
      return words ? { ...run, words } : run;
    });
  }

  /** Articles from before masters had levels come out exactly as they did, line for line. */
  private get asBefore() {
    return this.master.standard === 0;
  }
  private readonly rail: { width: number; reach: number } | null;

  private note(id: string): Json {
    const shown = String(this.numbering.notes.get(id) ?? '?');
    const note = this.article.notes.find((n) => n.id === id);
    if (note?.kind !== 'footnote' || this.noted.has(id)) return { note: id, shown };
    this.noted.add(id);
    return { note: id, shown, body: isEmpty(note.content) ? [{ text: '\u2013' }] : this.runs(note.content) };
  }

  plain(content: readonly Inline[]): string {
    return content.map((run) => ('cite' in run || 'xref' in run ? referenceText(run, this.numbering, this.article.references, this.form) : 'note' in run ? '' : inlineText([run]))).join('').replace(/\s+/g, ' ').trim();
  }

  // --------------------------------------------------------- front matter

  private colorOf(tint: 'ink' | 'accent') {
    return tint === 'accent' ? this.style.accent : INK;
  }

  get issue(): string {
    return issueWording(this.master.journal.issuePattern, this.article.publication, this.words.issue);
  }
  get identifier() {
    return identifier(this.article.publication.doi, this.master.journal.identifier.scheme);
  }

  private masthead(): Json[] {
    const { article, style, master } = this;
    const { masthead: look, accent } = style;
    const { journal } = master;
    // A logo that cannot be drawn is left out and reported, instead of taking the pages with it.
    const drawable = (image: typeof master.logo) => (image && !this.options.undrawable?.has(image.resource) ? image : null);
    const [logo, publisherLogo] = [drawable(master.logo), drawable(master.publisherLogo)];
    const banded = look.layout === 'band';
    const align = look.layout === 'center' ? 'center' : 'left';
    const picture = (image: NonNullable<typeof logo>, room: number, alt: string): Json => {
      const scale = Math.min((look.logoHeight * MM) / image.height, room / image.width);
      return { kind: 'logo', file: imageFile(image.resource), width: image.width * scale, height: image.height * scale, alt, ...(align === 'center' ? { align } : {}) };
    };
    const title = look.showTitle ? journal.title.trim() : '';
    const name = (own: string) => (title ? [line([{ text: title }], { font: 'heading', size: look.titleSize, leading: 1.25, weight: 700, color: banded ? PAPER : accent, after: 1, ...(own === 'left' ? {} : { align: own }) })] : []);
    const factsFont = this.style.fonts.detail ? 'detail' : 'heading';
    const { publication } = article;
    const issn = look.issn ? [journal.issn.trim() && `ISSN ${journal.issn.trim()}`, journal.eissn.trim() && `eISSN ${journal.eissn.trim()}`] : [];
    const details = join([look.issue ? this.issue : '', look.issue ? publication.articleNumber.trim() : '', ...issn], '   ');
    const id = look.doi ? this.identifier : null;
    const facts = (own: string) => (details || id ? [line([...(details ? [{ text: details + (id ? '   ' : '') }] : []), ...(id ? [{ text: id.text, href: id.href }] : [])], { id: 'publication', font: factsFont, size: 8, leading: 1.38, color: banded ? PAPER : MUTED, before: 1, ...(own === 'left' ? {} : { align: own }) })] : []);
    const publisher = (own: string): Json[] => (!look.publisher ? [] : publisherLogo ? [{ ...picture(publisherLogo, this.textWidth / 3, journal.publisher), ...(own === 'left' ? {} : { align: own }) }] : journal.publisher.trim() ? [line([{ text: journal.publisher.trim() }], { font: factsFont, size: 8, leading: 1.38, color: banded ? PAPER : MUTED, ...(own === 'left' ? {} : { align: own }) })] : []);
    const rule = { kind: 'rule', thickness: look.rule, color: accent, before: 5, after: look.after };
    if (look.layout === 'split') {
      const under = look.facts === 'under';
      const left = [...(logo ? [picture(logo, this.textWidth / 2, journal.title)] : []), ...name('left'), ...(under ? facts('left') : [])];
      const right = [...publisher('right'), ...(under ? [] : facts('right'))];
      // A master that shows no name here has nothing to show until the journal has a logo.
      return left.length || right.length || look.rule ? [{ kind: 'row', columns: [1, 1], gap: 12, valign: 'bottom', cells: [left, right] }, rule] : [];
    }
    const items = [...(logo ? [picture(logo, this.textWidth, journal.title)] : []), ...name(align), ...facts(align), ...publisher(align)];
    if (banded) return items.length ? [{ kind: 'panel', fill: accent, insetX: 10, insetY: 7, before: 0, after: look.after, blocks: items }] : [];
    return [...items, rule];
  }

  private rights(): string {
    const { publication } = this.article;
    const { rights } = this.master.journal;
    // What the article says counts; the journal's usual terms fill in only where it says nothing.
    const licence = publication.license || rights.license;
    // The name of a licence stays on one line.
    const license = licence === 'custom' ? (publication.license ? publication.licenseText : rights.licenseText).trim() : (LICENSE_TEXT[licence] ?? '').replace(/CC(?: [A-Z0-9-]+)* \d\.\d/, (name) => (this.asBefore ? name : name.replaceAll(' ', '\u00a0')));
    return join([(publication.copyright.trim() || rights.copyright.trim()), license], '   ');
  }

  /** Dates of the article in the journal's form, each with its label. */
  private dates(): string[] {
    const { publication, language } = this.article;
    const { show, format } = this.master.journal.dates;
    return (['received', 'revised', 'accepted', 'published'] as const).filter((key) => show.includes(key) && publication[key].trim()).map((key) => `${this.words[key]}${this.words.colon}${formatDate(publication[key], format, language)}`);
  }

  private small = (runs: Json[], id: string, options: Json = {}): Json => line(runs, { id, ...this.detail, ...(this.style.fonts.detail ? { color: INK } : {}), size: this.style.authors.noteSize, leading: 1.4, color: MUTED, align: this.style.authors.align, before: 0, ...options });

  private names(): Json[] {
    const { article, words, style } = this;
    const { list, numberOf } = numberAffiliations(article);
    const named = article.authors.filter((a) => authorName(a));
    if (!named.length) return [];
    const face = { ...this.detail, weight: style.authors.weight, italic: style.authors.italic, ...(style.authors.color === 'accent' ? { color: style.accent } : {}), ...(style.authors.capitals ? { capitals: true } : {}) };
    if (style.authors.list === 'lines') {
      // Only the names, not where the authors work.
      const { capitals } = style.authors;
      const nameOf = new Map(list.map(({ name }, i) => [i + 1, name]));
      return named.map((author, i) => {
        const orcid = orcidId(author.orcid);
        const places = author.affiliations.flatMap((id) => numberOf.get(id) ?? []).sort((a, b) => a - b).flatMap((n) => nameOf.get(n) ?? []).join(words.separator);
        return line([{ text: capitals ? authorName(author).toLocaleUpperCase(article.language) : authorName(author), bold: !capitals || style.authors.weight === 700, ...(orcid ? { href: `https://orcid.org/${orcid}` } : {}) }, ...(author.corresponding ? [{ text: '*', sup: true }] : []), ...(places ? [{ text: `\u2002${places}`, color: MUTED, ...(capitals ? { small: true } : {}) }] : [])], { id: 'authors', ...face, capitals: false, size: style.authors.size, leading: capitals ? 1.1 : 1.4, align: style.authors.align, before: i ? 1 : 6, after: i < named.length - 1 ? 1 : 4 });
      });
    }
    const separator = article.language === 'ko' ? ', ' : words.listComma;
    const runs = named.flatMap((author, i): Json[] => {
      const marks = [...(list.length > 1 ? author.affiliations.flatMap((id) => numberOf.get(id) ?? []).sort((a, b) => a - b).map(String) : []), ...(author.corresponding ? ['*'] : [])].join(',');
      const orcid = orcidId(author.orcid);
      return [{ text: authorName(author), ...(orcid ? { href: `https://orcid.org/${orcid}` } : {}) }, ...(marks ? [{ text: marks, sup: true }] : []), ...(i < named.length - 1 ? [{ text: separator }] : [])];
    });
    return [line(runs, { id: 'authors', ...face, size: style.authors.size, leading: 1.45, align: style.authors.align, before: 8, after: 4 })];
  }
  private affiliations(options: Json = {}, id = 'authors'): Json[] {
    const { list } = numberAffiliations(this.article);
    if (this.style.authors.list === 'lines') return [];
    return list.map(({ name }, i) => this.small([...(list.length > 1 ? [{ text: String(i + 1), sup: true }, { text: '\u00a0' }] : []), { text: name }], id, { before: i ? 0 : 2, ...options }));
  }
  private contacts(options: Json = {}, id = 'authors'): Json[] {
    const { article, words } = this;
    const items: Json[] = [];
    const named = article.authors.filter((a) => authorName(a));
    const corresponding = named.filter((a) => a.corresponding && a.email.trim());
    if (corresponding.length)
      items.push(this.small([{ text: `* ${words.corresponding}${words.colon}` }, ...corresponding.flatMap((a, i): Json[] => [{ text: `${i ? words.separator : ''}${corresponding.length > 1 ? `${authorName(a)} ` : ''}` }, { text: a.email.trim(), ...(this.asBefore ? {} : { words: a.email.trim().split(/(?=[@.])/).flatMap((part, n) => [...(n ? [['', false]] : []), [part, true]]) }), href: `mailto:${a.email.trim()}` }]).filter((r) => r.text)], id, options));
    const orcids = named.flatMap((a) => (orcidId(a.orcid) ? [{ name: authorName(a), orcid: orcidId(a.orcid) }] : []));
    if (orcids.length) items.push(this.small([{ text: 'ORCID   ' }, ...orcids.flatMap(({ name, orcid }, i): Json[] => [{ text: `${i ? '   ' : ''}${name} ` }, { text: orcid, href: `https://orcid.org/${orcid}` }])], id, options));
    return items;
  }

  /** The main sections and the pages they begin on. */
  private contents(): Json[] {
    const { article, style, words, numbering } = this;
    const headings = style.front.contents ? article.body.filter((b) => b.type === 'heading' && b.level === 1 && !isEmpty(b.content)) as BlockOf<'heading'>[] : [];
    if (headings.length < 2) return [];
    const { noteSize } = style.authors;
    const entries = headings.map((heading) => {
      const plainNumber = numbering.headings.get(heading.id);
      const number = plainNumber && sectionNumber(plainNumber, style.headings.numbering);
      return { to: `block:${heading.id}`, runs: [{ text: `${number ? `${number}\u2002` : ''}${this.plain(heading.content)}` }] };
    });
    return [line([{ text: words.contents }], { font: 'heading', size: noteSize, leading: 1.4, weight: 700, color: style.accent, before: 10, after: 2, keep: true }), { kind: 'contents', size: noteSize, color: INK, line: tinted(style.accent, 0.35), entries }];
  }

  /** At the foot of the first page: whose article it is, where the authors work, and what readers may do with it. */
  firstFoot(): Json[] {
    const { front, authors } = this.style;
    const details = authors.place !== 'end' && (authors.details === 'foot' || authors.details === 'column') ? [...this.affiliations({ align: 'left' }, 'authors~contact'), ...this.contacts({ align: 'left' }, 'authors~contact')] : [];
    const rights = front.rights === 'foot' ? this.rights() : '';
    const items = [...details, ...(rights ? [this.small([{ text: rights }], 'publication', { align: 'left', before: 4 })] : [])];
    return details.length ? [{ kind: 'rule', thickness: 0.5, color: this.style.accent, before: 0, after: 4 }, ...items] : items;
  }

  /** A line under each of these details, if the master wants one. */
  private lined(items: Json[]): Json[] {
    return this.style.front.sideLines ? items.flatMap((item) => [item, { kind: 'rule', thickness: 0.5, color: INK, before: 1.5, after: 2 }]) : items;
  }

  front(): Json[] {
    const { article, style, words, options, rail } = this;
    const { align, size, weight } = style.title;
    const { front, authors } = style;
    const items: Json[] = style.masthead.show ? this.masthead() : [];
    const head = items.length;
    if (front.dates === 'top') {
      const dates = this.dates();
      if (dates.length) items.push(this.small([{ text: dates.join('   '), bold: true }], 'publication', { color: INK, after: 2 }));
      if (!style.masthead.doi && this.identifier) items.push(this.small([{ text: this.identifier.text, italic: true, href: this.identifier.href }], 'publication', { after: 8 }));
    }
    if (style.title.before) items.push({ kind: 'rule', thickness: 0, color: INK, before: 0, after: style.title.before });
    if (style.title.showType) {
      const { typeSize, typeColor, typeStyle } = style.title;
      const type = { id: 'title', font: typeStyle === 'ruled' && style.title.typeBeside === 'none' ? 'title' : this.style.fonts.detail ? 'detail' : 'heading', size: typeSize, leading: 1.33, weight: 700, color: this.colorOf(typeColor), align, after: 5 };
      if (typeStyle === 'ruled') {
        const beside = this.running(style.title.typeBeside);
        const label = line([{ text: words.types[article.type] }], { ...type, align: 'left', after: 0 });
        items.push(beside?.text ? { kind: 'row', columns: [1, 1], gap: 12, valign: 'bottom', cells: [[label], [line([{ text: String(beside.text) }], { id: 'publication', ...this.detail, size: style.authors.noteSize, leading: 1.33, align: 'right', color: style.accent })]] } : label, { kind: 'rule', thickness: 0.75, color: INK, before: 2, after: 4 });
      } else items.push(typeStyle === 'badge' ? { ...line([{ text: words.types[article.type] }], { ...type, color: PAPER, after: 7 }), kind: 'badge', fill: type.color } : line([{ text: words.types[article.type] }], style.title.typeStyle === 'capitals' ? { ...type, size: typeSize - 1, capitals: true, tracking: 0.14, after: 7 } : type));
    }
    const titled = !isEmpty(article.title);
    if (titled || options.placeholders) items.push({ ...line(titled ? this.titleRuns(article.title) : [{ text: options.placeholders!.title }], { id: 'title', font: 'title', size, leading: style.title.leading, weight, italic: style.title.italic, color: titled ? this.colorOf(style.title.color) : MUTED, align, after: style.title.after }), kind: titled ? 'title' : 'text' });
    if (!isEmpty(article.subtitle)) items.push(line(this.titleRuns(article.subtitle), { id: 'title', font: 'heading', size: size * 0.7, leading: 1.35, color: MUTED, align, after: 6 }));
    if (article.reviewedWork.trim()) items.push(this.small([{ text: `${article.type === 'correction' || article.type === 'retraction' ? words.concerns : words.reviewedWork}${words.colon}${article.reviewedWork.trim()}` }], 'title', { align, before: 2 }));

    const atFoot = authors.details === 'foot' || authors.details === 'column';
    // A narrow column takes the affiliations if the master says so, and the addresses unless they stand under the names beside the text.
    const inColumn = authors.place !== 'end' && authors.details === 'beside';
    const contactsAside = inColumn || (authors.place !== 'end' && authors.details === 'under' && !rail);
    // Names above the abstract need a column of details beside them.
    const besideNames = authors.place === 'beside' && front.layout === 'side';
    if (authors.place !== 'end' && !besideNames) items.push(...this.names());
    // With a margin column, everything so far reaches over it, and the details stand in it.
    // Where the details begin beside the title, only the journal's own lines do.
    const fromTitle = front.sideFrom === 'title';
    const over = rail ? items.splice(0, fromTitle ? head : items.length) : [];
    const wide = over.length ? [{ kind: 'wide', by: rail!.reach, outer: style.page.facing, after: Number(over.at(-1)!.after ?? 0), blocks: over }] : [];
    const beginning = front.layout === 'side' && fromTitle ? items.splice(head) : [];
    const stacked = front.layout === 'stack' || (front.layout === 'rail' && !rail);
    if (authors.place !== 'end' && !atFoot && (!inColumn || stacked)) (front.layout === 'side' && fromTitle ? beginning : items).push(...(rail ? this.affiliations({}, 'authors~contact') : this.affiliations()), ...(rail && !inColumn ? this.contacts({}, 'authors~contact') : []));
    const dates = front.dates === 'front' ? this.dates() : [];
    const rights = front.rights === 'front' ? this.rights() : '';
    // Side by side, one pair of rules goes over and under all of them.
    const columns = front.translations === 'columns' && article.translations.some((t) => hasText(t.abstract));
    const main = this.abstract({ title: words.abstract, keywordsLabel: words.keywords, blocks: article.abstract, keywords: article.keywords, ids: ['abstract', 'keywords'], separator: words.separator, colon: words.colon }, columns);

    const ownDoi = this.identifier && !(style.masthead.show && style.masthead.doi) && front.dates !== 'top' && !(style.title.showType && style.title.typeBeside === 'doi');
    // Publication details in a narrow column of their own, where there is something for both columns.
// In the margin it can stand beside the title and the names, which then count as parts of their own.
    const imprint = rail ? 'publication~side' : 'publication';
    const beside = (gap: number): Json[] => this.lined([...(ownDoi ? [this.small([{ text: this.identifier!.text, href: this.identifier!.href }], imprint, { align: 'left' })] : []), ...(inColumn ? this.affiliations({ align: 'left' }, 'authors~contact') : []), ...(contactsAside ? this.contacts({ align: 'left', before: rail ? gap : 0, after: gap }, 'authors~contact') : []), ...dates.map((text) => this.small([{ text }], imprint, { align: 'left' })), ...(rights ? [this.small([{ text: rights }], imprint, { align: 'left', before: gap })] : [])]);
    const contents = this.contents();
    const aside = front.layout !== 'stack' && !rail && main.length ? [...beside(4), ...contents] : [];
    if (rail) items.unshift(...wide, { kind: 'rail', width: rail.width, reach: rail.reach, outer: style.page.facing, before: fromTitle ? 0 : style.abstract.rules ? 10 : 2, blocks: [...beside(6), ...contents] });
    else if (aside.length || beginning.length) {
      const [width, left] = [-front.sideWidth * MM, front.sideAt === 'left'];
      const ruled = front.sideLines;
      const line = (before: number, after: number): Json[] => (ruled ? [{ kind: 'rule', thickness: 0.75, color: INK, before, after }] : []);
      const body = [...beginning, ...(besideNames ? [...this.names().map((n) => ({ ...n, before: 0 })), ...line(8, 0)] : []), ...main.map((b, i) => (i ? b : { ...b, before: besideNames || !beginning.length ? (ruled ? 2 : b.before) : b.before }))];
      items.push(...line(fromTitle ? 0 : 6, 0), { kind: 'row', columns: left ? [width, 1] : [1, width], gap: 14, valign: 'top', before: ruled ? 3 : beginning.length ? 0 : 12, cells: left ? [aside, body] : [body, aside], ...(style.abstract.box || ruled || beginning.length ? {} : { line: tinted(style.accent, 0.35) }) }, ...(ruled && style.abstract.rules ? line(10, 0) : []));
    } else {
      if (besideNames) items.push(...this.names());
      if (authors.place !== 'end' && !atFoot) items.push(...this.contacts());
      if (dates.length) items.push(this.small([{ text: dates.join('   ') }], 'publication', { before: 4 }));
    }
    const translations = article.translations.map((translation, i) => {
      const own = WORDING[translation.language];
      const id = `translations~${i}`;
      return this.inLanguage(translation.language, [
        ...(isEmpty(translation.title) ? [] : [line(this.titleRuns(translation.title, translation.language), { id, font: 'heading', size: size * 0.68, leading: 1.3, weight: 700, align: columns ? 'left' : align, before: columns ? 0 : 12, after: columns ? 4 : 0, keep: true })]),
        ...this.abstract({ title: own.abstract, keywordsLabel: own.keywords, blocks: translation.abstract, keywords: translation.keywords, ids: [id, id], separator: own.separator, colon: own.colon }, columns),
      ]);
    }).filter((t) => t.length);
    if (columns) {
      const cells = [...(main.length && !aside.length ? [main] : []), ...translations];
      const rule = (before: number) => (style.abstract.rules ? [{ kind: 'rule', thickness: 0.5, color: style.accent, before, after: 0 }] : []);
      items.push(...rule(14));
      for (let i = 0; i < cells.length; i += 2) items.push({ kind: 'row', columns: cells[i + 1] ? [1, 1] : [1], gap: 16, valign: 'top', before: 10, cells: cells.slice(i, i + 2) });
      items.push(...rule(10));
    } else items.push(...(aside.length ? [] : main), ...translations.flat());
    if (rights && !aside.length && !rail) items.push(this.small([{ text: rights }], 'publication', { before: 6 }));
    if (!aside.length && !rail) items.push(...contents);
    return items;
  }

  /** Fonts, line breaks and hyphenation of another language than the article's, for everything in these blocks. */
  private inLanguage(language: ArticleLanguage, blocks: Json[]): Json[] {
    if (this.asBefore || language === this.article.language) return blocks;
    this.locales.add(language);
    return blocks.map((b) => (b.kind === 'panel' ? { ...b, blocks: this.inLanguage(language, b.blocks as Json[]) } : b.kind === 'rule' ? b : { ...b, locale: language }));
  }

  /** What the master puts at the end of the article instead of on its first page. */
  private signature(): Json[] {
    const { authors } = this.style;
    return authors.place === 'end' ? [...this.names(), ...this.affiliations(), ...this.contacts()] : [];
  }
  private closing(): Json[] {
    const dates = this.style.front.dates === 'end' ? this.dates() : [];
    return dates.length ? [this.small([{ text: dates.join('   ') }], 'publication', { before: 10, align: 'left' })] : [];
  }

  private abstract(content: { title: string; keywordsLabel: string; blocks: readonly Block[]; keywords: readonly string[]; ids: [string, string]; separator: string; colon: string }, bare = false): Json[] {
    const { style } = this;
    const keywords = content.keywords.map((k) => k.trim()).filter(Boolean);
    const written = hasText(content.blocks);
    if (!written && !keywords.length) return [];
    const { size } = style.abstract;
    const [rules, box] = [style.abstract.rules && !bare && !(style.front.layout === 'side' && style.front.sideLines), style.abstract.box];
    const insetRight = box || bare ? 0 : style.abstract.inset * MM;
    const inset = style.abstract.insetAt === 'right' ? 0 : insetRight;
    const sides = inset === insetRight ? {} : { insetRight };
    const leading = style.abstract.leading ?? Math.min(style.body.leading, 1.6);
    const rule = (before: number, after: number, keep = false) => ({ kind: 'rule', thickness: 0.5, color: style.accent, before, after, inset, keep });
    const gap = box || bare ? 0 : rules ? 8 : 16;
    const face = { font: style.abstract.font, weight: style.abstract.weight, ...(style.abstract.italic ? { italic: true } : {}), ...(style.abstract.color === 'accent' ? { color: style.accent } : {}), ...sides };
    const flowed = written ? this.flow(content.blocks, { size, leading, inset, face, indent: 0, gap: 3, runIn: true, id: () => content.ids[0] }) : [];
    // Parts of a structured abstract begin with their name in the line.
    const text = flowed.flatMap((block, i) => {
      if ('part' in block) return [];
      const part = flowed[i - 1]?.part as Json[] | undefined;
      return [part ? { ...block, before: i > 1 ? 5 : 0, runs: [...part.map((run) => ({ ...run, bold: true, color: style.accent })), { text: '\u2002' }, ...(block.runs as Json[])] } : block];
    });
    const first = text[0];
    // A structured abstract begins with a heading of its own, which a run-in label would collide with.
    const runIn = style.abstract.heading === 'run-in' && first?.kind === 'text' && !first.keep && !first.marker && !('part' in (flowed[0] ?? {}));
    if (runIn) Object.assign(first, { before: gap, runs: [{ text: `${content.title}\u2002`, bold: true, color: style.accent }, ...(first.runs as Json[])] });
    const headed = style.abstract.heading !== 'none';
    if (first && !headed && !runIn) first.before = gap;
    const blocks = [
      ...(written && !runIn && headed ? [line([{ text: content.title }], { id: content.ids[0], font: 'heading', size: style.abstract.headingSize ?? size, leading, weight: 700, color: style.accent, align: style.abstract.headingAlign, inset, before: gap, after: 2, keep: true })] : []),
      ...text,
      ...(keywords.length ? [line([{ text: `${content.keywordsLabel}${content.colon}`, bold: true }, { text: keywords.join(content.separator) }], { id: content.ids[1], font: style.abstract.font, size, leading, inset, ...sides, before: written ? 4 : gap })] : []),
    ];
    if (box) return [{ kind: 'panel', fill: tinted(style.accent), insetX: Math.max(6, style.abstract.inset * MM), insetY: 8, before: 12, after: 4, blocks }];
    const set = style.abstract.columns === 2 && !bare && blocks.length ? [{ kind: 'pair', gap: style.page.gutter * MM, pitch: size * leading, blocks }] : blocks;
    return [...(rules ? [rule(14, 8, true)] : []), ...set, ...(rules ? [rule(8, 6)] : [])];
  }

  // --------------------------------------------------------- running text

  flow(blocks: readonly Block[], look: { size: number; leading: number; inset?: number; indent: number; gap: number; face?: Json; runIn?: boolean; id: (block: Block) => string }): Json[] {
    const { style } = this;
    const { align } = style.body;
    const markers = listMarkers(blocks);
    const base = look.inset ?? 0;
    const face = look.face ?? {};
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
          if (look.runIn && style.abstract.parts === 'run-in' && look.face && next?.type === 'paragraph') return [...breaks, { part: this.runs(block.content) }];
          if (look.runIn) return [...breaks, line(this.runs(block.content), { id, font: 'heading', size: look.size, leading: look.leading, weight: 700, inset: base, before: 4, keep: true })];
          return [...breaks, this.heading(block, id)];
        case 'paragraph':
          if (isEmpty(block.content)) return breaks;
          return [...breaks, line(this.runs(block.content), { id, size: look.size, leading: look.leading, ...face, align, ...rtl, inset: base, before: look.gap, after: look.gap, indent: previous?.type === 'paragraph' || (style.body.indentAfterHeading && previous?.type !== 'equation') ? look.indent : 0 })];
        case 'quote':
          if (isEmpty(block.content)) return breaks;
          return [...breaks, line(this.runs(block.content), { id, ...face, size: look.size * 0.95, leading: look.leading, align, ...rtl, inset: base + look.size * 2, before: outside(0.6), after: outside(0.6) })];
        case 'listItem': {
          if (isEmpty(block.content)) return breaks;
          const width = look.size * 1.7;
          return [...breaks, line(this.runs(block.content), { id, ...face, size: look.size, leading: look.leading, align, inset: base + look.size * (0.15 + 1.7 * (block.level - 1)), insetRight: base, before: previous?.type === 'listItem' ? look.gap / 2 : outside(0.35), after: next?.type === 'listItem' ? look.gap / 2 : outside(0.35), marker: markers.get(block.id) ?? '', markerWidth: width, markerGap: look.size * 0.45 })];
        }
      }
    });
  }

  private heading(block: BlockOf<'heading'>, id: string): Json {
    const { headings } = this.style;
    const shape = headings[`h${Math.min(3, block.level) as 1 | 2 | 3}`];
    const plainNumber = this.numbering.headings.get(block.id);
    // Appendices carry their letter whatever the numbering of sections.
    const number = plainNumber && /^[A-Z]/.test(plainNumber) ? (block.level === 1 ? this.words.appendix(plainNumber) : plainNumber) : plainNumber && sectionNumber(plainNumber, headings.numbering);
    return { ...line([...(number ? [{ text: `${number}\u2002` }] : []), ...this.titleRuns(block.content)], { id, font: 'heading', size: shape.size, leading: 1.35, weight: shape.weight, italic: shape.italic, align: shape.align, color: this.colorOf(shape.color), before: shape.before, after: shape.after, keep: true, ...(shape.capitals ? { capitals: true } : {}) }), kind: 'heading', level: block.level, ...(shape.runIn ? { runIn: true } : {}) };
  }

  /** A heading the app adds itself. */
  private ending(text: string, id: string, level: 'h1' | 'h2'): Json {
    const shape = this.style.headings[level];
    const size = level === 'h1' ? shape.size : Math.min(shape.size, this.style.body.size * 1.05);
    return { ...line([{ text }], { id, font: 'heading', size, leading: 1.35, ...(level === 'h1' && this.style.headings.endings === 'same' ? { weight: shape.weight, italic: shape.italic } : { weight: 700 }), align: shape.align, color: this.colorOf(shape.color), before: shape.before, after: shape.after, keep: true, ...(shape.capitals && level === 'h1' ? { capitals: true } : {}) }), kind: 'heading', level: level === 'h1' ? 1 : 2 };
  }

  private caption(label: string | undefined, caption: readonly Inline[]): Json | null {
    const { captions } = this.style;
    const ended = label && `${captions.capitals ? label.toUpperCase() : label}${captions.label === 'point' ? '.' : captions.label === 'bar' && !isEmpty(caption) ? '\u2002|' : ''}`;
    const runs = [...(ended ? [{ text: `${ended}${isEmpty(caption) ? '' : '\u2002'}`, bold: true, ...(this.style.captions.labelColor === 'accent' ? { color: this.style.accent } : {}) }] : []), ...(isEmpty(caption) ? [] : this.runs(caption))];
    return runs.length ? { runs, ...this.detail } : null;
  }

  /** Source and rights of a figure or table, on a line of its own. */
  private credit({ source, rights }: { source?: string | undefined; rights?: string | undefined }): Json | null {
    const { words } = this;
    const text = [source?.trim() && `${words.source}${words.colon}${source.trim()}`, rights?.trim()].filter(Boolean).join(words.separator === '; ' ? '. ' : words.separator);
    return text ? { runs: [{ text }], ...this.detail } : null;
  }

  /** A size set for the body, in proportion where the text around is smaller. */
  private scaled(size: number, around: number) {
    return around === this.style.body.size ? size : (size * around) / this.style.body.size;
  }

  private figure(block: BlockOf<'figure'>, id: string, look: { size: number }): Json {
    const adjust = this.adjustments[block.id] ?? {};
    const images = block.images.map((image): Json => this.options.undrawable?.has(image.resource) ? { missing: this.options.undrawable.get(image.resource) ?? this.options.placeholders?.image ?? '', alt: image.alt || null } : ({ file: imageFile(image.resource), alt: image.alt || this.plain(block.caption) || null, ...(adjust.width ? { width: adjust.width * MM } : {}), ...(image.crop ? { crop: image.crop, ratio: image.height / image.width } : {}) }));
    const pictures = images.map((image, i) => {
      const { caption = [] } = block.images[i]!;
      const letter = block.parts && images.length > 1 ? partLetter(block.parts, i) : null;
      return letter || !isEmpty(caption) ? { ...image, under: { runs: [...(letter ? [{ text: `${letter}${isEmpty(caption) ? '' : '\u2002'}`, bold: true }] : []), ...(isEmpty(caption) ? [] : this.runs(caption))], ...this.detail } } : image;
    });
    return {
      kind: 'figure', id, span: adjust.span ?? false, float: adjust.float ?? false,
      ...(adjust.ownPage ? { ownPage: true } : {}),
      columns: Math.min(Math.max(1, images.length), block.columns ?? (images.length === 4 ? 2 : Math.min(3, images.length || 1))),
      credit: this.credit(block),
      images: images.length ? pictures : [{ missing: this.options.placeholders?.image ?? '' }],
      caption: this.caption(this.numbering.labels.get(block.id), block.caption), captionSize: this.scaled(this.style.captions.size, look.size), captionAlign: images.length ? this.style.captions.figureAlign : 'left',
      alt: images.map((i) => i.alt).filter(Boolean).join('; ') || this.numbering.labels.get(block.id) || '',
    };
  }

  private table(block: BlockOf<'table'>, id: string, look: { size: number }): Json {
    const adjust = this.adjustments[block.id] ?? {};
    return {
      kind: 'table', id, ...this.detail, ...(adjust.ownPage ? { ownPage: true } : {}), credit: this.credit(block), span: (adjust.span ?? false) && !this.options.longTables?.has(block.id), float: adjust.float ?? false,
      columns: block.columns, headerRows: Math.min(block.headerRows, block.rows.length - 1), size: this.scaled(this.style.tables.size, look.size),
      ...(block.lines ? { lines: block.lines } : {}),
      rows: this.cells(block),
      caption: this.caption(this.numbering.labels.get(block.id), block.caption), captionSize: this.scaled(this.style.captions.size, look.size), captionAlign: this.style.captions.tableAlign,
      notes: isEmpty(block.notes) ? null : { runs: this.runs(block.notes), ...this.detail },
    };
  }

  /** Cells with their column, and numbers divided where they are aligned. */
  private cells(block: BlockOf<'table'>): Json[][] {
    const rows: Json[][] = block.rows.map(() => []);
    for (const { cell, row, column } of placed(block)) {
      const { content, ...rest } = cell;
      const first = content[0];
      // Formatting after the whole part, such as a raised star, hangs to the right of it.
      const at = cell.align === 'decimal' && first && 'text' in first && first.text !== undefined && !('cite' in first) && !('xref' in first) ? decimalSplit(first.text) : null;
      const split = at !== null && first && 'text' in first && first.text !== undefined ? { whole: this.runs([{ ...first, text: first.text.slice(0, at) } as Inline]), rest: this.runs([...(first.text.length > at ? [{ ...first, text: first.text.slice(at) } as Inline] : []), ...content.slice(1)]) } : {};
      rows[row]!.push({ ...rest, ...(cell.align === 'decimal' ? { align: 'center' } : {}), column, runs: this.runs(content), ...split });
    }
    return rows;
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
    const { size } = style.references;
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
    const { size, leading, gap } = style.references;
    const numbered = style.references.numbering === 'brackets';
    const points = style.references.label === 'points';
    const width = size * ((points ? 0.45 : 0.9) + 0.55 * String(article.references.length).length);
    return [
      this.ending(words.references, 'references', 'h1'),
      ...entries.map((entry) => line(this.runs(entry.content), { id: `reference:${entry.id}`, ...(style.references.font === 'detail' ? { font: 'detail' } : {}), size, leading, align: style.body.align, before: gap, after: gap, ...(numbered ? { marker: points ? `${numbering.references.get(entry.id)}.` : `[${numbering.references.get(entry.id)}]`, markerWidth: width, markerGap: size * 0.5 } : { hang: size * 2 }) })),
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

  running(field: RunningField, own = this.style.running.text): Json | null {
    const { article, master, words } = this;
    const { publication, language } = article;
    const { journal } = master;
    const value = (): string => {
      switch (field) {
        case 'journal':
          return journal.title.trim();
        case 'abbreviation':
          return journal.abbreviation.trim() || journal.title.trim();
        case 'issue':
          return this.issue;
        case 'title':
          return article.runningTitle.trim() || this.plain(article.title);
        case 'authors':
          return runningAuthors(article);
        case 'doi':
          return this.identifier?.text ?? '';
        case 'issn':
          return join([journal.issn.trim() && `ISSN ${journal.issn.trim()}`, journal.eissn.trim() && `eISSN ${journal.eissn.trim()}`], '   ');
        case 'publisher':
          return journal.publisher.trim();
        case 'type':
          return words.types[article.type];
        case 'article-number':
          return publication.articleNumber.trim();
        case 'published':
          return publication.published.trim() && formatDate(publication.published, journal.dates.format, language);
        case 'rights':
          return this.rights();
        case 'citation':
          return join([runningAuthors(article), join([journal.abbreviation.trim() || journal.title.trim(), this.issue], ' '), publication.articleNumber.trim()], ', ');
        case 'website':
          return journal.website.trim().replace(/^https?:\/\//i, '').replace(/\/$/, '');
        case 'text':
          return own.trim();
        default:
          return '';
      }
    };
    if (field === 'page') return { page: true };
    const text = value();
    return text ? { text } : null;
  }

  private band = (band: Band): Json => ({ left: this.running(band.left), center: this.running(band.center), right: this.running(band.right), rule: band.rule });

  private firstBand = (mode: 'none' | 'same' | 'own', usual: Band, own: Band): Json | null => (mode === 'none' ? null : { ...this.band(mode === 'own' ? own : usual), own: mode === 'own' });

  /** Elements at fixed places. Those without anything to show are left out. */
  private fixed(): Json[] {
    const { style, master } = this;
    const colors = { ink: INK, muted: MUTED, accent: style.accent, paper: PAPER };
    return style.fixed.flatMap((e): Json[] => {
      const base = { id: e.id, kind: e.kind, pages: e.pages, x: e.x * MM, y: e.y * MM, width: e.width * MM, height: e.height * MM, color: colors[e.color] };
      if (e.kind === 'rule' || e.kind === 'box') return [base];
      if (e.kind === 'field') {
        const content = this.running(e.field, e.text);
        return content ? [{ ...base, content, size: e.size, align: e.align, turned: e.turned }] : [];
      }
      const image = e.kind === 'logo' ? master.logo : master.publisherLogo;
      return image && !this.options.undrawable?.has(image.resource) ? [{ ...base, file: imageFile(image.resource), alt: e.kind === 'logo' ? master.journal.title : master.journal.publisher }] : [];
    });
  }

  /** Headings that stand in the line go to the paragraph that follows them, and the first paragraph gets its large letter. */
  private runIns(blocks: Json[]): Json[] {
    const out: Json[] = [];
    for (const block of blocks) {
      const last = out.at(-1);
      if (last?.kind === 'heading' && last.runIn && block.kind === 'text' && !block.marker && !block.rtl) out[out.length - 1] = { ...block, before: last.before, indent: 0, lead: last };
      else out.push(block);
    }
    return out;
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
    } else if (columns === 3 && style.front.over === 'two' && options.corner !== 'none') {
      open(columns);
      sections[0]!.corner = front;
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
    const text = this.body(main);
    const opening = text.find((b) => b.kind === 'text' && !b.marker);
    const letter = opening && (opening.runs as Json[])[0]?.text;
    // Only letters that stand on the line: others have no place for it.
    if (style.body.dropCap > 1 && opening && typeof letter === 'string' && /^\p{Lu}[\p{L}\p{M}\u2019' ]/u.test(letter) && /^\p{Script=Latin}/u.test(letter)) Object.assign(opening, { dropCap: style.body.dropCap, indent: 0 });
    add([...text, ...this.signature()], placed);
    add([...this.statements(), ...this.closing(), ...this.endnotes(), ...this.references()], () => style.page.backColumns === 'one');
    add(this.body(appendices), placed);
    for (const section of sections) section.blocks = this.runIns(section.blocks);
    const { corner } = options;
    if (corner && corner !== 'none' && sections[0]!.corner) {
      const { blocks } = sections[0]!;
      const at = blocks.findIndex((b) => b.id === corner.before);
      if (at >= 0) blocks.splice(at, 0, { kind: 'corner' });
    }
    if (options.balance) sections.at(-1)!.balance = options.balance;
    return sections.filter((s) => s.top.length || s.blocks.length);
  }

  build(): Sheet {
    const { article, style, options } = this;
    const { page, body, fonts } = style;
    const { language, region } = LOCALE[article.language];
    const local = options.localFonts ?? new Map<string, LocalFont>();
    const citation = join([this.master.journal.title.trim(), this.issue, this.identifier?.text ?? ''], ', ');
    const sections = this.sections();
    const fontsIn = (own: ArticleLanguage) => ({ body: fontOrder(fonts.body, own, local), heading: fontOrder(fonts.heading, own, local), title: fontOrder(fonts.title ?? fonts.heading, own, local), detail: fontOrder(fonts.detail ?? fonts.heading, own, local) });
    return {
      info: { title: this.plain(article.title), authors: article.authors.map(authorName).filter(Boolean), keywords: article.keywords.map((k) => k.trim()).filter(Boolean), description: citation || null, language, region },
      page: { ...this.pageSize, top: page.margins.top * MM, bottom: page.margins.bottom * MM, left: page.margins.left * MM, right: page.margins.right * MM, facing: page.facing, gutter: page.gutter * MM, first: article.publication.firstPage, firstShift: page.firstTop === null ? 0 : (page.firstTop - page.margins.top) * MM },
      columns: page.columns,
      fonts: { ...fontsIn(article.language), math: [MATH_FAMILY, ...fontOrder(fonts.body, 'en', local)] },
      locales: Object.fromEntries([...this.locales].map((own) => [own, { ...LOCALE[own], fonts: fontsIn(own) }])),
      look: { ink: INK, muted: MUTED, noteSize: style.notes.size, noteRule: style.notes.rule, tables: { lines: style.tables.lines, weight: style.tables.weight, fill: style.tables.headFill ? tinted(style.accent, 0.14) : null }, equations: style.equations, justify: body.align === 'justify', hyphenate: body.hyphenate, kerning: body.kerning, tracking: body.tracking, wordSpacing: body.wordSpacing, keepLines: body.keepLines ? 10 : 0, overhang: body.overhang },
      running: {
        size: style.running.size, color: style.running.color === 'accent' ? style.accent : style.running.color === 'ink' ? INK : MUTED, pages: style.running.pages, headerGap: style.running.headerGap * MM, footerGap: style.running.footerGap * MM, reach: this.rail?.reach ?? 0,
        header: this.band(style.header), footer: this.band(style.footer),
        firstHeader: this.firstBand(style.first.header, style.header, style.first.ownHeader), firstFooter: this.firstBand(style.first.footer, style.footer, style.first.ownFooter),
        even: style.even.own ? { header: this.band(style.even.header), footer: this.band(style.even.footer) } : null,
      },
      fixed: this.fixed(),
      firstFoot: this.firstFoot(),
      footIn: style.authors.details === 'column' && page.columns > 1 ? 'column' : 'parent',
      columnRule: page.columnRule && page.columns > 1,
      watermark: options.watermark,
      sections,
    };
  }
}

/** Only what differs from the template's own defaults needs to be given. */
const line = (runs: Json[], options: Json & { size: number; leading: number }): Json => ({ kind: 'text', align: 'left', before: 0, after: 0, ...options, runs });

/** The number of a section as the master writes it. Roman numbers count the sections, letters what is below them. */
export function sectionNumber(plain: string, style: LayoutStyle['headings']['numbering']): string | undefined {
  if (style === 'none') return undefined;
  if (style === 'decimal') return plain;
  if (style === 'points') return `${plain}.`;
  const parts = plain.split('.').map(Number);
  const own = parts.at(-1)!;
  return parts.length === 1 ? `${roman(own).toUpperCase()}.` : parts.length === 2 ? `${String.fromCharCode(64 + Math.min(own, 26))}.` : `${own})`;
}

function runningAuthors({ authors, language }: Article): string {
  const names = authors.map((a) => (language === 'en' && !/[\p{Script=Han}\p{Script=Hangul}]/u.test(a.familyName) ? a.familyName.trim() || a.givenName.trim() : authorName(a))).filter(Boolean);
  if (names.length <= 2) return names.join(language === 'en' ? ' and ' : language === 'ko' ? ', ' : '、');
  return language === 'en' ? `${names[0]} et al.` : language === 'ko' ? `${names[0]} 외` : `${names[0]} 等`;
}

export const describe = (article: Article, master: JournalMaster, adjustments: Adjustments, options: SheetOptions): Sheet => new Builder(printedArticle(article, master.journal), master, adjustments, options).build();
