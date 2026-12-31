import { emptyArticle, emptyAuthor, emptyPublication, inlineText, isEmpty, newId, paragraph, type Affiliation, type Article, type ArticleLanguage, type Author, type Block, type BlockOf, type Cell, type Inline, type Mark, type Note, type Reference, type Statement, type Translation } from '../document/model';
import { listMarkers, numberArticle, referenceText } from '../document/numbering';
import { blockSourceText, isBlank, sourceText, type Manuscript, type SourceBlock, type SourceCell, type SourceInline } from '../docx/manuscript';
import { unbold } from '../docx/read';
import type { Origin } from '../project/model';
import { markedText, parseAffiliations, parseAuthors } from './people';
import { headingLevel, statementOf, typedNumber, type Assignment, type Role } from './recognise';
import { ABSTRACT, APPENDIX, articleType, bare, CAPTION, CORRESPONDENCE, DATE, DOI, EMAIL, HISTORY, KEYWORDS, languageOf, ORCID, REFERENCES, runInLabel, scriptOf, scriptOfLanguage, statementKind } from './vocabulary';

/** Puts an article together from the blocks of a manuscript and the role of each. */

export const NOTICES = ['picture-moved', 'object-placeholder', 'caption-alone', 'affiliation-unmatched', 'typed-numbers', 'citations-linked', 'mentions-linked', 'citation-unmatched', 'lost-text'] as const;
export type NoticeCode = (typeof NOTICES)[number];
export interface Notice {
  code: NoticeCode;
  count: number;
  /** Blocks of the manuscript it is about. */
  at: number[];
}

export interface Built {
  article: Article;
  /** Settings of the design that the manuscript itself decides. */
  /** Null when the manuscript has no heading numbers, so the design may choose. */
  numberHeadings: boolean | null;
  numberReferences: boolean;
  sources: Origin['sources'];
  /** Parts whose content was recognised, not confirmed. */
  found: string[];
  notices: Notice[];
}

export function buildArticle(manuscript: Manuscript, assignments: readonly Assignment[], language: ArticleLanguage): Built {
  return new Builder(manuscript, assignments, language).build();
}

type SourceRun = Extract<SourceInline, { text: string }>;
/** Text that still says which bookmark or reference tool it belongs to. */
type Draft = Inline & { bookmark?: string; citation?: number };

/** `none`: the author's numbers follow a scheme of their own and stay in the text. `absent`: there are none. */
type Numbers = 'typed' | 'automatic' | 'none' | 'absent';

class Builder {
  private readonly article: Article;
  private readonly sources: Record<string, number[]> = {};
  private readonly notices = new Map<NoticeCode, Notice>();
  private readonly bookmarks = new Map<string, string>();
  /** Figures, tables and equations by the number the author gave them: `figure 3`. */
  private readonly byNumber = new Map<string, string>();
  private readonly noteIds = new Map<string, string>();
  private readonly found = new Set<string>();
  private numberedReferences = false;

  constructor(
    private readonly manuscript: Manuscript,
    private readonly assignments: readonly Assignment[],
    language: ArticleLanguage,
  ) {
    this.article = { ...emptyArticle(language), body: [], abstract: [] };
    for (const note of manuscript.notes) this.noteIds.set(note.id, newId());
  }

  private notice(code: NoticeCode, at: number[] = [], count = 1) {
    const known = this.notices.get(code);
    if (known) {
      known.count += count;
      known.at.push(...at);
    } else this.notices.set(code, { code, count, at: [...at] });
  }

  private from(id: string, ...at: number[]) {
    (this.sources[id] ??= []).push(...at);
  }

  private get blocks() {
    return this.manuscript.blocks;
  }
  private having(...roles: Role[]): number[] {
    return this.assignments.flatMap((a, i) => (roles.includes(a.role) && !isBlank(this.blocks[i]!) ? [i] : []));
  }

  build(): Built {
    const { article } = this;
    this.titles();
    this.people();
    this.publication();
    this.summaries();
    this.references();
    const numbers = this.typedNumbers();
    this.body(numbers);
    this.statements();
    article.notes = this.manuscript.notes.map((n): Note => ({ id: this.noteIds.get(n.id)!, kind: n.kind, content: this.inline(n.content) }));
    if (!article.body.length) article.body.push(paragraph());
    if (!article.abstract.length) article.abstract.push(paragraph());
    this.link();
    this.audit();
    this.simplify();
    for (const key of ['title', 'authors', 'abstract', 'keywords', 'publication'] as const) if (this.sources[key]?.length) this.found.add(key);
    if (article.references.length) this.found.add('references');
    if (article.translations.length) this.found.add('translations');
    article.statements.forEach((s) => this.found.add(`statement:${s.id}`));
    this.found.add('type').add('language');
    return { article, numberHeadings: numbers === 'absent' ? null : numbers !== 'none', numberReferences: this.numberedReferences, sources: this.sources, found: [...this.found], notices: [...this.notices.values()] };
  }

  // ------------------------------------------------------------- inline

  private inline(content: readonly SourceInline[], options: { newlines?: boolean } = {}): Inline[] {
    return content.flatMap((run): Inline[] => {
      if ('math' in run) return [{ math: run.math }];
      if ('note' in run) {
        const id = this.noteIds.get(run.note);
        return id ? [{ note: id }] : [];
      }
      if (!('text' in run)) return [];
      const text = options.newlines === false ? run.text.replace(/\s*\n\s*/g, ' ') : run.text;
      if (!text) return [];
      const draft: Draft = { text, ...(run.marks && { marks: [...run.marks] }), ...(run.href && { href: run.href }) };
      // Kept until every target is known; link() takes them off again.
      if (run.bookmark) draft.bookmark = run.bookmark;
      if (run.citation) draft.citation = run.citation;
      return [draft];
    });
  }

  /** The content without its first `at` characters. */
  private after(content: readonly SourceInline[], at: number): SourceInline[] {
    let left = at;
    const out: SourceInline[] = [];
    for (const run of content) {
      const length = 'text' in run ? run.text.length : 'math' in run ? run.math.length : 0;
      if (left >= length && length > 0) left -= length;
      else if (left > 0 && 'text' in run) {
        out.push({ ...run, text: run.text.slice(left) });
        left = 0;
      } else out.push(run);
    }
    return trimStart(out);
  }

  /** Content without the label at its start, when the label is one of those `test` knows. Null when nothing else is left. */
  private withoutLabel(block: SourceBlock, test: (label: string) => boolean): SourceInline[] | null {
    const text = sourceText(block.content);
    const number = typedNumber(text)?.at ?? 0;
    if (test(bare(text.slice(number)))) return null;
    const lead = runInLabel(text);
    return lead && test(lead.label) ? this.after(block.content, lead.at) : [...block.content];
  }

  // ------------------------------------------------------- front matter

  private heading(at: number[]): Inline[] {
    const out: SourceInline[] = [];
    for (const i of at) {
      if (out.length) out.push({ text: ' ' });
      out.push(...this.blocks[i]!.content.map((r) => ({ ...r })));
    }
    unbold(out);
    return this.inline(out, { newlines: false });
  }

  private titles() {
    const { article } = this;
    const at = this.having('title');
    if (at.length) article.title = this.heading(at);
    const subtitle = this.having('subtitle');
    if (subtitle.length) article.subtitle = this.heading(subtitle);
    for (const i of [...at, ...subtitle]) this.from('title', i);
    for (const i of this.having('type')) {
      article.type = articleType(bare(blockSourceText(this.blocks[i]!))) ?? 'other';
      this.from('type', i);
    }
  }

  private people() {
    const { article } = this;
    const affiliations: (Affiliation & { mark: string })[] = [];
    for (const i of this.having('affiliations')) {
      for (const { mark, name } of parseAffiliations(this.blocks[i]!.content)) {
        const known = affiliations.find((a) => a.name === name);
        if (known) continue;
        const id = newId();
        affiliations.push({ id, name, mark });
        this.from('authors', i);
        this.from(id, i);
      }
    }
    const authors: (Author & { marks: string[] })[] = [];
    for (const i of this.having('authors')) {
      for (const { marks, ...person } of parseAuthors(this.blocks[i]!.content)) {
        const author = { ...emptyAuthor(), ...person, marks };
        authors.push(author);
        this.from(author.id, i);
      }
      this.from('authors', i);
    }
    // Numbers match names to institutions; a single institution belongs to everyone.
    const marked = affiliations.some((a) => a.mark);
    let unmatched = 0;
    for (const author of authors) {
      author.affiliations = affiliations.length === 1 ? [affiliations[0]!.id] : marked ? affiliations.filter((a) => a.mark && author.marks.includes(a.mark)).map((a) => a.id) : [];
      if (affiliations.length > 1 && !author.affiliations.length) unmatched += 1;
    }
    // Where stars lead to institutions they do not mark the corresponding author.
    if (affiliations.some((a) => /[*＊]/.test(a.mark))) for (const author of authors) author.corresponding = false;
    if (authors.length && !marked && affiliations.length === authors.length && affiliations.length > 1) {
      authors.forEach((a, n) => (a.affiliations = [affiliations[n]!.id]));
      this.notice('affiliation-unmatched', this.having('affiliations'), authors.length);
    } else if (unmatched) this.notice('affiliation-unmatched', this.having('affiliations', 'authors'), unmatched);

    const contact = this.having('correspondence');
    const everywhere = [...contact, ...this.having('affiliations', 'authors')].map((i) => ({ i, text: markedText(this.blocks[i]!.content) }));
    for (const { i, text } of everywhere) {
      const emails = text.match(EMAIL) ?? [];
      for (const email of emails) {
        const local = email.split('@')[0]!.toLowerCase();
        const near = text.slice(0, text.indexOf(email));
        const mark = parseAffiliations(this.blocks[i]!.content)[0]?.mark;
        const owner =
          authors.find((a) => !a.email && nameIn(a, near)) ?? (mark && marked && !contact.includes(i) ? authors.filter((a) => !a.email && a.marks.includes(mark)).find((_, n, all) => n === 0 && all.length === 1) : undefined) ?? authors.find((a) => !a.email && a.familyName.length > 2 && local.includes(a.familyName.toLowerCase().replace(/[^a-z]/g, '') || '\0')) ?? (authors.filter((a) => a.corresponding).length === 1 && contact.includes(i) ? authors.find((a) => a.corresponding && !a.email) : undefined) ?? (authors.length === 1 && !authors[0]!.email ? authors[0] : undefined);
        if (owner) {
          owner.email = email;
          if (CORRESPONDENCE.test(text.replace(EMAIL, ''))) owner.corresponding ||= !authors.some((a) => a.corresponding);
        } else this.notice('affiliation-unmatched', [i]);
      }
      if (contact.includes(i)) {
        for (const [orcid] of text.matchAll(ORCID)) {
          const owner = authors.find((a) => !a.orcid && nameIn(a, text.slice(0, text.indexOf(orcid)))) ?? (authors.length === 1 ? authors[0] : undefined);
          if (owner && !owner.orcid) owner.orcid = orcid.toUpperCase();
        }
        this.from('authors', i);
      }
    }
    article.authors = authors.map(({ marks: _, ...author }) => author);
    article.affiliations = affiliations.map(({ id, name }) => ({ id, name }));
  }

  private publication() {
    const { article } = this;
    article.publication = emptyPublication();
    for (const i of this.having('publication')) {
      let text = blockSourceText(this.blocks[i]!);
      this.from('publication', i);
      article.publication.doi ||= DOI.exec(text)?.[0] ?? '';
      for (const [field, words] of HISTORY) {
        const pattern = new RegExp(`(?:${words.source})\\s*[:：]?\\s*(${DATE.source})`, 'i');
        const match = pattern.exec(text);
        if (!match) continue;
        article.publication[field] ||= match[1]!.trim();
        text = text.replace(match[0], ' ');
      }
    }
  }

  /** Abstract and keywords, in the article's language and in others. */
  private summaries() {
    const { article } = this;
    const inOrder = this.having('abstract', 'keywords', 'translated-title', 'translated-abstract', 'translated-keywords');
    let translation: Translation | null = null;
    const translated = (text: string): Translation => {
      const script = scriptOf(text);
      if (translation && scriptOfLanguage(translation.language) === script) return translation;
      const guess = languageOf(text);
      translation = { id: newId(), language: guess, title: [], abstract: [], keywords: [] };
      article.translations.push(translation);
      return translation;
    };
    for (const i of inOrder) {
      const block = this.blocks[i]!;
      const { role } = this.assignments[i]!;
      if (role === 'keywords' || role === 'translated-keywords') {
        const content = this.withoutLabel(block, (l) => KEYWORDS.test(l));
        const words = content ? splitKeywords(sourceText(content)) : [];
        if (role === 'keywords') article.keywords.push(...words);
        else if (words.length) translated(words.join(' ')).keywords.push(...words);
        this.from(role === 'keywords' ? 'keywords' : 'translations', i);
        continue;
      }
      if (role === 'translated-title') {
        const target = translated(blockSourceText(block));
        if (target.title.length) target.title.push({ text: ' ' });
        target.title.push(...this.heading([i]));
        this.from('translations', i);
        continue;
      }
      const content = this.withoutLabel(block, (l) => ABSTRACT.test(l));
      this.from(role === 'abstract' ? 'abstract' : 'translations', i);
      if (!content) continue;
      const target = role === 'abstract' ? article.abstract : translated(sourceText(content)).abstract;
      const text = sourceText(content);
      const isLabel = text.length < 60 && !/[.。]$/.test(text.trim()) && (block.bold || block.heading !== null || /[:：]$/.test(text.trim()));
      if (isLabel) {
        unbold(content);
        target.push({ id: newId(), type: 'heading', level: 1, content: this.inline(content) });
      } else target.push(...this.structured(content));
    }
    for (const t of article.translations) if (!t.abstract.length) t.abstract.push(paragraph());
  }

  /** `Background: … Methods: …`: bold labels inside a paragraph become the parts of a structured abstract. */
  private structured(content: SourceInline[]): Block[] {
    const parts: { label: SourceInline[]; text: SourceInline[] }[] = [{ label: [], text: [] }];
    for (const run of content) {
      const isLabel = 'text' in run && run.marks?.includes('bold') && /^[\s\n]*[\p{Lu}\p{Script=Han}\p{Script=Hangul}【[][^.。]{1,40}[:：.】\]]?\s*$/u.test(run.text);
      const last = parts.at(-1)!;
      if (isLabel) parts.push({ label: [run], text: [] });
      else last.text.push(run);
    }
    if (parts.length < 3) return splitLines(content).map((line) => paragraph(this.inline(line)));
    return parts.flatMap(({ label, text }): Block[] => {
      const blocks: Block[] = [];
      if (label.length) {
        const run = label[0] as SourceRun;
        blocks.push({ id: newId(), type: 'heading', level: 1, content: [{ text: bare(run.text) }] });
      }
      const rest = text.map((r) => ({ ...r }));
      const first = rest[0];
      if (label.length && first && 'text' in first) first.text = first.text.replace(/^\s*[:：]\s*/, '');
      const clean = trimStart(trimEnd(rest));
      if (sourceText(clean).trim()) blocks.push(paragraph(this.inline(clean)));
      return blocks;
    });
  }

  // --------------------------------------------------------------- body

  /**
   * Whether the headings carry the numbers this app would give them, typed or set by Word.
   * Only then may the author's numbers go: any other scheme stays as text.
   */
  private typedNumbers(): Numbers {
    const counters: number[] = [];
    const kinds = { typed: 0, automatic: 0 };
    for (const [i, { role }] of this.assignments.entries()) {
      const level = headingLevel(role);
      if (!level) continue;
      const label = this.blocks[i]!.list?.label;
      const typed = typedNumber(blockSourceText(this.blocks[i]!));
      const number = label ? /^(\d+(?:\.\d+)*)[.)]?$/.exec(label)?.[1] : typed?.kind === 'decimal' ? typed.number : undefined;
      if (!number) {
        if (label || typed) return 'none';
        continue;
      }
      counters.length = Math.min(counters.length, level);
      for (let n = 0; n < level - 1; n++) counters[n] ??= 1;
      counters[level - 1] = (counters[level - 1] ?? 0) + 1;
      if (counters.join('.') !== number) return 'none';
      kinds[label ? 'automatic' : 'typed'] += 1;
    }
    return kinds.automatic ? 'automatic' : kinds.typed ? 'typed' : 'absent';
  }

  private body(numbers: Numbers) {
    const { article } = this;
    const lists: { id: string; value: number }[] = [];
    const captions: number[] = [];
    const push = (block: Block, ...at: number[]) => {
      article.body.push(block);
      this.from(block.id, ...at);
      for (const i of at) for (const name of this.blocks[i]!.bookmarks) if (!this.bookmarks.has(name)) this.bookmarks.set(name, block.id);
    };
    const typedAt: number[] = [];

    this.blocks.forEach((block, i) => {
      if (isBlank(block)) return;
      const { role } = this.assignments[i]!;
      const level = headingLevel(role);
      if (level || role === 'appendix') {
        let content = block.content.map((r) => ({ ...r }));
        unbold(content);
        const text = sourceText(content);
        const heading: BlockOf<'heading'> = { id: newId(), type: 'heading', level: level ?? 1, content: [] };
        if (role === 'appendix') {
          heading.appendix = true;
          const label = APPENDIX.exec(text);
          if (label && text.slice(label[0].length).trim()) content = this.after(content, label[0].length);
          else if (label) {
            // Only “Appendix” or “Appendix A”: the automatic letter says it, but a heading needs words of its own.
            heading.unnumbered = true;
          }
        } else {
          const number = typedNumber(text);
          const label = block.list?.label;
          if (numbers === 'none') {
            // Numbers Word generates would vanish with the list: write them out.
            if (label) content.unshift({ text: `${label} ` });
          } else if (number?.kind === 'decimal' && !label) {
            content = this.after(content, number.at);
            typedAt.push(i);
          } else if (!label && numbers !== 'absent') heading.unnumbered = true;
        }
        heading.content = this.inline(content, { newlines: false });
        push(heading, i);
        return;
      }
      if (role === 'caption') {
        captions.push(i);
        return;
      }
      if (role === 'table-note') {
        const table = article.body.findLast((b): b is BlockOf<'table'> => b.type === 'table');
        if (table) {
          if (table.notes.length) table.notes.push({ text: '\n' });
          table.notes.push(...this.inline(block.content));
          this.from(table.id, i);
          return;
        }
      }
      if (!['text', 'quote', 'table-note'].includes(role)) {
        // Pictures and tables keep their place even inside the front matter or a statement.
        if (role !== 'left-out') this.objects(block, i, push);
        return;
      }
      if (block.table) {
        const equation = equationTable(block);
        if (equation) return this.equation(equation.math, equation.label, push, i);
        push(this.table(block), i);
        this.objects(block, i, push);
        return;
      }
      const formula = loneFormula(block);
      if (formula) return this.equation(formula.math, formula.label, push, i);
      const hasPicture = block.content.some((r) => 'picture' in r || 'object' in r);
      const text = block.content.filter((r) => !('picture' in r) && !('object' in r));
      if (text.some((r) => !('text' in r) || r.text.trim())) {
        const content = trimStart(trimEnd(text.map((r) => ({ ...r }))));
        const line = CAPTION.exec(sourceText(content));
        if (hasPicture && line?.[3]) {
          // Picture and caption in one paragraph.
          this.objects(block, i, push);
          this.caption(article.body.at(-1)!, content, i);
          return;
        }
        if (block.list && role === 'text') {
          const id = newId();
          lists.push({ id, value: block.list.value });
          push({ id, type: 'listItem', marker: block.list.marker, level: block.list.level, content: this.inline(content) }, i);
        } else push({ id: newId(), type: role === 'quote' ? 'quote' : 'paragraph', content: this.inline(content) }, i);
        if (hasPicture) this.notice('picture-moved', [i]);
      }
      this.objects(block, i, push);
    });
    if (typedAt.length) this.notice('typed-numbers', typedAt, typedAt.length);
    for (const i of captions) this.placeCaption(i);
    this.startLists(lists);
  }

  /** Figures for the pictures of a block, and for what could not be taken over. */
  private objects(block: SourceBlock, i: number, push: (block: Block, ...at: number[]) => void) {
    const inside = [...block.content, ...(block.table?.rows.flat().flatMap((c) => c.content) ?? [])];
    const pictures = inside.flatMap((r) => ('picture' in r ? [this.manuscript.pictures[r.picture]!] : []));
    const objects = inside.filter((r) => 'object' in r).length;
    if (!pictures.length && !objects) return;
    const images = pictures.flatMap((p) => (p.resource ? [{ resource: p.resource, width: p.width, height: p.height, alt: p.alt }] : []));
    push({ id: newId(), type: 'figure', images, caption: [] }, i);
    if (images.length < pictures.length + objects) this.notice('object-placeholder', [i], pictures.length + objects - images.length);
    if (block.table) this.notice('picture-moved', [i]);
  }

  private table(block: SourceBlock): BlockOf<'table'> {
    const source = block.table!;
    const rows = source.rows.map((row) => row.map((cell): Cell => ({ content: this.inline(cell.content), ...(cell.colSpan && { colSpan: cell.colSpan }), ...(cell.rowSpan && { rowSpan: cell.rowSpan }), ...(cell.align && { align: cell.align }) })));
    return { id: newId(), type: 'table', caption: [], columns: source.columns, headerRows: source.headerRows || Number(looksLikeHeader(source.rows)), rows, notes: [] };
  }

  private equation(run: Extract<SourceInline, { math: string }>, label: string, push: (block: Block, ...at: number[]) => void, i: number) {
    const id = newId();
    push({ id, type: 'equation', tex: run.math, omml: run.omml, ...(!label && { unnumbered: true as const }) }, i);
    if (label) {
      this.byNumber.set(`equation ${label}`, id);
      if (!/^\d+$/.test(label)) (this.article.body.at(-1) as BlockOf<'equation'>).label = label;
    }
  }

  // ----------------------------------------------------------- captions

  private placeCaption(i: number) {
    const { body } = this.article;
    const content = this.blocks[i]!.content;
    const kind = CAPTION.exec(sourceText(content));
    const type = kind?.[2] ? 'table' : kind?.[1] ? 'figure' : null;
    const at = (id: string) => this.sources[id]![0]!;
    const free = body.filter((b): b is BlockOf<'figure' | 'table'> => (type ? b.type === type : b.type === 'figure' || b.type === 'table') && !('label' in b && b.label) && isEmpty((b as BlockOf<'figure'>).caption));
    // Only what stands next to the caption, with nothing but blank lines and other captions between.
    const reach = (target: number) => {
      const [low, high] = target < i ? [target, i] : [i, target];
      return this.blocks.slice(low + 1, high).every((b, n) => isBlank(b) || this.assignments[low + 1 + n]!.role === 'caption' || this.assignments[low + 1 + n]!.role === 'table-note');
    };
    const near = free.filter((b) => reach(at(b.id)));
    const above = near.findLast((b) => at(b.id) <= i);
    const below = near.find((b) => at(b.id) > i);
    // Table captions stand above, figure captions below; the other way round if there is no such neighbour.
    const target = type === 'table' ? (below ?? above) : (above ?? below);
    if (target) return this.caption(target, content, i);
    this.notice('caption-alone', [i]);
    const later = body.findIndex((b) => (this.sources[b.id]?.[0] ?? 0) > i);
    const alone = paragraph(this.inline(content));
    body.splice(later < 0 ? body.length : later, 0, alone);
    this.from(alone.id, i);
  }

  private caption(block: Block, content: readonly SourceInline[], i: number) {
    if (block.type !== 'figure' && block.type !== 'table') return;
    const label = CAPTION.exec(sourceText(content));
    const rest = label?.[3] ? this.after(content, label[0].length) : content.map((r) => ({ ...r }));
    unbold(rest);
    block.caption = this.inline(rest, { newlines: false });
    this.from(block.id, i);
    for (const name of this.blocks[i]!.bookmarks) this.bookmarks.set(name, block.id);
    if (label?.[3]) {
      this.byNumber.set(`${block.type} ${label[3]}`, block.id);
      // A label that is not a plain number is the author's own.
      if (!/^\d+$/.test(label[3])) block.label = `${(label[1] ?? label[2])!}${/[\u3000-\u9fff]/.test(label[1] ?? label[2] ?? '') ? '' : ' '}${label[3]}`;
    }
  }

  /** Items whose number does not follow from their neighbours keep it as a starting point. */
  private startLists(lists: { id: string; value: number }[]) {
    const values = new Map(lists.map((l) => [l.id, l.value]));
    const { body } = this.article;
    let counters: number[] = [];
    for (const block of body) {
      if (block.type !== 'listItem') {
        counters = [];
        continue;
      }
      const depth = block.level - 1;
      counters.length = Math.min(counters.length, depth + 1);
      const expected = (counters[depth] ?? 0) + 1;
      const value = values.get(block.id) ?? expected;
      if (block.marker !== 'bullet' && value !== expected) block.start = value;
      counters[depth] = block.marker === 'bullet' ? expected : value;
    }
    listMarkers(body);
  }

  // ------------------------------------------- references and statements

  private references() {
    const at = this.having('reference');
    const entries: { content: SourceInline[]; i: number; numbered: boolean }[] = [];
    for (const i of at) {
      const block = this.blocks[i]!;
      const content = this.withoutLabel(block, (l) => REFERENCES.test(l));
      if (!content) {
        this.from('references', i);
        continue;
      }
      if (block.table) {
        for (const row of block.table.rows) entries.push({ content: row.flatMap((c, n) => [...(n ? [{ text: ' ' }] : []), ...c.content]), i, numbered: false });
        continue;
      }
      // Several entries in one paragraph, parted by line breaks.
      const lines = splitLines(content);
      const each = lines.length > 1 && lines.every((l) => TYPED_REFERENCE.test(sourceText(l))) ? lines : [content];
      for (const line of each) {
        const typed = TYPED_REFERENCE.exec(sourceText(line));
        entries.push({ content: typed ? this.after(line, typed[0].length) : line, i, numbered: Boolean(typed) || (block.list !== null && block.list.marker !== 'bullet') });
      }
    }
    this.numberedReferences = entries.filter((e) => e.numbered).length > entries.length / 2;
    this.article.references = entries.map(({ content, i, numbered }, n): Reference => {
      const id = newId();
      // A number in a list without numbers is part of the entry.
      const kept = numbered && !this.numberedReferences ? this.blocks[i]!.content : content;
      this.from(id, i);
      for (const name of this.blocks[i]!.bookmarks) this.bookmarks.set(name, id);
      this.byNumber.set(`reference ${n + 1}`, id);
      return { id, content: this.inline(kept) };
    });
  }

  private statements() {
    let current: Statement | null = null;
    this.blocks.forEach((block, i) => {
      if (isBlank(block)) return;
      const kind = statementOf(this.assignments[i]!.role);
      if (!kind) {
        current = null;
        return;
      }
      const label = this.statementLabel(block, kind);
      if (!current || current.kind !== kind || (label && kind === 'other')) {
        current = { id: newId(), kind, heading: '', content: [] };
        this.article.statements.push(current);
      }
      this.from(current.id, i);
      let content: SourceInline[] | null = block.content;
      if (label) {
        // The usual heading in the article's language replaces its many variants; any other wording is kept.
        if (kind === 'other') current.heading = label;
        content = this.withoutLabel(block, (l) => l === label);
      }
      if (block.table) current.content.push(this.table(block));
      else if (content?.length) {
        const text = trimStart(trimEnd(content.filter((r) => !('picture' in r) && !('object' in r)).map((r) => ({ ...r }))));
        if (block.list) current.content.push({ id: newId(), type: 'listItem', marker: block.list.marker, level: block.list.level, content: this.inline(text) });
        else if (text.length) current.content.push(paragraph(this.inline(text)));
      }
    });
    for (const s of this.article.statements) if (!s.content.length) s.content.push(paragraph());
  }

  private statementLabel(block: SourceBlock, kind: Statement['kind']): string | null {
    if (block.table) return null;
    const text = sourceText(block.content);
    const whole = bare(text.slice(typedNumber(text)?.at ?? 0));
    if (statementKind(whole)) return whole;
    const lead = runInLabel(text);
    if (lead && statementKind(lead.label)) return lead.label;
    return kind === 'other' && (block.heading !== null || (block.bold && whole.length < 80)) ? whole : null;
  }

  // -------------------------------------------------------------- links

  private allContents(): Inline[][] {
    const { article } = this;
    const of = (blocks: readonly Block[]) => blocks.flatMap((b) => (b.type === 'figure' ? [b.caption] : b.type === 'table' ? [b.caption, ...b.rows.flat().map((c) => c.content), b.notes] : b.type === 'equation' ? [] : [b.content]));
    return [article.title, article.subtitle, ...of(article.abstract), ...of(article.body), ...article.statements.flatMap((s) => of(s.content)), ...article.notes.map((n) => n.content), ...article.translations.flatMap((t) => [t.title, ...of(t.abstract)])];
  }

  /** Ties mentions to what they mention. The author's wording is not touched. */
  private link() {
    const counts = { cite: 0, xref: 0 };
    const references = new Set(this.article.references.map((r) => r.id));
    for (const content of this.allContents()) {
      const out: Inline[] = [];
      for (const run of joinCitations(content as Draft[])) {
        const { bookmark, citation, ...rest } = run;
        const plain = rest as Inline;
        if (!('text' in plain) || plain.text === undefined || 'cite' in plain || 'xref' in plain) {
          out.push(plain);
          continue;
        }
        const target = bookmark && this.bookmarks.get(bookmark);
        if (target && !plain.href) {
          const { text, marks } = plain;
          out.push(references.has(target) ? { cite: [target], text, ...(marks && { marks }) } : { xref: target, text, ...(marks && { marks }) });
          counts[references.has(target) ? 'cite' : 'xref'] += 1;
          continue;
        }
        const previous = out.at(-1);
        out.push(...this.mentions(plain as Extract<Inline, { text: string }>, previous && 'text' in previous ? (previous.text ?? '') : '', citation !== undefined, counts));
      }
      content.splice(0, content.length, ...out);
    }
    for (const reference of this.article.references) reference.content = reference.content.map((run) => strip(run as Draft));
    if (counts.cite) this.notice('citations-linked', [], counts.cite);
    if (counts.xref) this.notice('mentions-linked', [], counts.xref);
  }

  private mentions(run: Extract<Inline, { text: string }>, before: string, fromTool: boolean, counts: { cite: number; xref: number }): Inline[] {
    const { text, marks } = run;
    if (run.href) return [run];
    const total = this.article.references.length;
    const byNumber = (list: string) => {
      const numbers = expandNumbers(list);
      return numbers.length && numbers.every((n) => n >= 1 && n <= total) ? numbers.map((n) => this.byNumber.get(`reference ${n}`)!) : null;
    };
    const cite = (ids: string[], shown: string): Inline => {
      counts.cite += 1;
      return { cite: ids, text: shown, ...(marks && { marks }) };
    };
    if (total && this.numberedReferences && marks?.includes('sup') && /^[\s[(]*\d+(?:\s*[,，–—-]\s*\d+)*[\s\])]*$/.test(text)) {
      // Raised numbers may be exponents: a citation follows a whole word, a bracket or punctuation.
      const ids = byNumber(text);
      if (ids && (fromTool || /[\p{Script=Han}\p{Script=Hangul}]$|\p{L}{3,}$|[.,;:!?)\]”’"'。，；：！？）」』]$/u.test(before))) return [cite(ids, text)];
      return [run];
    }
    const out: Inline[] = [];
    let at = 0;
    const plain = (to: number) => {
      if (to > at) out.push({ ...run, text: text.slice(at, to) });
    };
    for (const match of text.matchAll(MENTION)) {
      const [whole, bracket, round, figure, table, equation] = match;
      const start = match.index;
      let link: Inline | null = null;
      if (bracket !== undefined && this.numberedReferences) {
        const ids = byNumber(bracket);
        if (ids) link = cite(ids, whole);
        else if (total) this.notice('citation-unmatched');
      } else if (round !== undefined && total && !this.numberedReferences) {
        const ids = this.authorYear(round, text.slice(0, start));
        if (ids) link = cite(ids, whole);
      } else {
        const id = this.byNumber.get(figure ? `figure ${figure}` : table ? `table ${table}` : `equation ${equation}`);
        if (id) {
          link = { xref: id, text: whole, ...(marks && { marks }) };
          counts.xref += 1;
        }
      }
      if (!link) continue;
      plain(start);
      out.push(link);
      at = start + whole.length;
    }
    plain(text.length);
    return out;
  }

  /** `Lee & Kim, 2020; Park, 2021a`, or only the year when the name stands before the bracket. */
  private authorYear(inside: string, before: string): string[] | null {
    const ids: string[] = [];
    for (const part of inside.split(/[;；]/)) {
      const years = part.match(/(?:1[5-9]|20)\d\d[a-z]?/g);
      if (!years) return null;
      const words = part.slice(0, part.search(/(?:1[5-9]|20)\d\d/));
      const name = (/\p{L}/u.test(words) ? words : before.slice(-60)).match(/[\p{Lu}\p{Script=Han}\p{Script=Hangul}][\p{L}'’-]*/gu);
      if (!name) return null;
      for (const year of years) {
        const wanted = /\p{L}/u.test(words) ? name.filter((w) => !/^(?:see|cf|also|In|The|As|And)$/.test(w)).slice(0, 1) : name.slice(-1);
        const matching = this.article.references.filter((r) => {
          const text = inlineText(r.content);
          return text.includes(year) && wanted.every((w) => authorPart(text).toLowerCase().includes(w.toLowerCase()));
        });
        // Han names run together with the words around them; try the shortest reading.
        const found = matching.length ? matching : this.article.references.filter((r) => inlineText(r.content).includes(year) && wanted.some((w) => /\p{Script=Han}|\p{Script=Hangul}/u.test(w) && [2, 3, 4].some((n) => inlineText(r.content).startsWith(w.slice(-n)))));
        if (found.length !== 1) return null;
        ids.push(found[0]!.id);
      }
    }
    return ids.length ? [...new Set(ids)] : null;
  }

  /** A mention worded exactly like the automatic one becomes automatic, so it follows when things move. */
  private simplify() {
    const { article } = this;
    const numbering = numberArticle(article);
    const style = this.numberedReferences ? 'brackets' : 'none';
    const plain = (text: string) => text.normalize('NFKC').replace(/\s+/g, '').replace(/[-–—]/g, '-');
    const same = (a: string, b: string) => plain(a) === plain(b) || (/^\[.*\]$/.test(plain(a)) && /^\[.*\]$/.test(plain(b)) && expandNumbers(a).join() === expandNumbers(b).join());
    for (const content of this.allContents()) {
      content.forEach((run, n) => {
        if (!('cite' in run) && !('xref' in run)) return;
        const { text, ...automatic } = run;
        if ('cite' in automatic && style === 'none') return;
        if (text !== undefined && same(text, referenceText(automatic as typeof run, numbering, article.references, style))) content[n] = automatic as Inline;
      });
    }
  }

  // -------------------------------------------------------------- audit

  /**
   * Looks for every word of the manuscript in the article, before mentions take on automatic wording.
   * Labels the app sets itself are left out of the comparison; whatever else is missing is reported with its place.
   */
  private audit() {
    const { article } = this;
    const have = new Map<string, number>();
    const count = (text: string) => tokens(text).forEach((w) => have.set(w, (have.get(w) ?? 0) + 1));
    const contents = [...this.allContents(), ...article.references.map((r) => r.content)];
    for (const content of contents) count(content.map((r) => ('note' in r ? '' : 'math' in r ? ' ' : (r.text ?? ''))).join(''));
    article.authors.forEach((a) => count([a.familyName, a.givenName, a.familyName + a.givenName, a.email, a.orcid].join(' ')));
    article.affiliations.forEach((a) => count(a.name));
    count([...article.keywords, ...article.translations.flatMap((x) => x.keywords), ...Object.values(article.publication), ...article.statements.map((s) => s.heading)].join(' '));
    const all = new Set(have.keys());
    const lost = this.blocks.flatMap((block, i) => {
      const { role } = this.assignments[i]!;
      if (role === 'left-out' || role === 'type' || isBlank(block)) return [];
      const words = (content: readonly SourceInline[]) => tokens(content.map((r) => ('text' in r ? r.text : 'math' in r ? ' ' : '')).join('')).filter((w) => /\p{L}/u.test(w));
      if (['authors', 'affiliations', 'correspondence', 'publication'].includes(role)) {
        const missing = words(block.content).filter((w) => !all.has(w.replace(/^\d+|\d+$/g, '')) && !all.has(w) && !CONNECTING.test(w));
        return missing.length ? [i] : [];
      }
      const missing = (block.table ? block.table.rows.flat().map((c) => c.content) : [this.spoken(block, role)]).flatMap(words).filter((w) => {
        const n = have.get(w) ?? 0;
        have.set(w, n - 1);
        return n <= 0;
      });
      return missing.length ? [i] : [];
    });
    if (lost.length) this.notice('lost-text', lost, lost.length);
  }

  /** The content of a block without the label that the app writes itself. */
  private spoken(block: SourceBlock, role: Role): SourceInline[] {
    const without = (test: (label: string) => boolean) => this.withoutLabel(block, test) ?? [];
    if (role.endsWith('abstract')) return without((l) => ABSTRACT.test(l));
    if (role.endsWith('keywords')) return without((l) => KEYWORDS.test(l));
    if (role === 'reference') return without((l) => REFERENCES.test(l));
    const kind = statementOf(role);
    if (kind && kind !== 'other') return without((l) => statementKind(l) !== null);
    const label = role === 'caption' ? CAPTION.exec(sourceText(block.content)) : role === 'appendix' ? APPENDIX.exec(sourceText(block.content)) : null;
    return label ? this.after(block.content, label[0].length) : block.content;
  }
}

// ------------------------------------------------------------------ helpers

const TYPED_REFERENCE = /^\s*(?:[[［【〔]\s*\d{1,4}\s*[\]］】〕]|[（(]\d{1,4}[)）]|\d{1,4}[.．、)）](?=\s|\p{L}))\s*/u;
const MENTION = /[[［]((?:\d{1,4})(?:\s*[-–—,，、;；]\s*\d{1,4})*)[\]］]|[（(]([^（()）]{0,300}?(?:1[5-9]|20)\d\d[a-z]?[^（()）]{0,300}?)[)）]|(?:Figures?|Figs?\.|圖|图|그림)\s*([A-Z]?\d+(?:[.\-–]\d+)*)(?!\d|\s*[-–,]\s*\d)|(?:Tables?|表|표)\s*([A-Z]?\d+(?:[.\-–]\d+)*)(?!\d|\s*[-–,]\s*\d)|(?:Equations?|Eqs?\.?|公式|方程式?|式|수식|식)\s*[（(]\s*([A-Z]?\d+(?:\.\d+)*)\s*[)）]/g;

/** `1, 3–5` → 1, 3, 4, 5. Empty when a range runs backwards or is unreasonably long. */
export function expandNumbers(text: string): number[] {
  const out: number[] = [];
  for (const part of text.replace(/[\s[\]()（）［］]/g, '').split(/[,，、;；]/)) {
    const [from, to] = part.split(/[-–—]/).map(Number);
    if (!from || (to !== undefined && (!to || to < from || to - from > 100))) return [];
    for (let n = from; n <= (to ?? from); n++) out.push(n);
  }
  return out;
}

const tokens = (text: string): string[] => text.normalize('NFKC').toLowerCase().match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** Words around names, addresses and dates that carry nothing the form fields do not say. */
const CONNECTING = /^(?:corresponding|correspondence|authors?|to|e|mail|email|at|the|and|by|doi|https?|org|orcid|received|revised|accepted|published|available|online|on|manuscript|resubmitted|ph|phd|d|md|m|msc|sc|ma|a|ba|b|dr|prof|professor|tel|fax|및|와|과|교신저자|이메일|저자|[通訊讯信聯联絡络繫系作者電电子郵邮箱件地址收稿日期修回訂订錄录用接受出版發发表和及與与]|(?:논문)?(?:투고|접수|수정|심사|게재|게재확정|확정|발행)일?)$/;

/** What stands before the year or the title in an entry of the reference list. */
const authorPart = (text: string) => text.slice(0, 80).split(/[(（《〈「『“:：]/)[0]!;

/** Few authors mark the header row in Word: a first row of words above rows with figures is one. */
const looksLikeHeader = (rows: readonly (readonly SourceCell[])[]) => {
  const isFigure = (cell: SourceCell) => /^[\s\d.,%±+()（）*<>=≤≥–−-]*\d[\s\d.,%±+()（）*<>=≤≥–−-]*$/.test(sourceText(cell.content));
  return rows.length > 1 && !rows[0]!.some(isFigure) && rows.slice(1).some((row) => row.some(isFigure));
};

const nameIn = (author: Author, text: string) => {
  const lower = text.toLowerCase().replace(/\s+/g, ' ');
  const { familyName, givenName } = author;
  if (/[\p{Script=Han}\p{Script=Hangul}]/u.test(familyName)) return text.replace(/\s/g, '').includes(familyName + givenName);
  return familyName.length > 1 && lower.includes(familyName.toLowerCase());
};

function splitKeywords(text: string): string[] {
  const separator = /[;；]/.test(text) ? /[;；\n]/ : /[，、·|\n]/.test(text) ? /[，、·|\n]/ : /,/.test(text) ? /,/ : /[\u3000\t]|\s{2,}/;
  return text.split(separator).map((k) => k.replace(/^[\s.。]+|[\s.。]+$/g, '')).filter(Boolean);
}

function trimStart(content: SourceInline[]): SourceInline[] {
  const first = content[0];
  if (!first || !('text' in first)) return content;
  const text = first.text.replace(/^\s+/, '');
  return text ? [{ ...first, text }, ...content.slice(1)] : trimStart(content.slice(1));
}
function trimEnd(content: SourceInline[]): SourceInline[] {
  const last = content.at(-1);
  if (!last || !('text' in last)) return content;
  const text = last.text.replace(/\s+$/, '');
  return text ? [...content.slice(0, -1), { ...last, text }] : trimEnd(content.slice(0, -1));
}

function splitLines(content: readonly SourceInline[]): SourceInline[][] {
  const lines: SourceInline[][] = [[]];
  for (const run of content) {
    if (!('text' in run)) {
      lines.at(-1)!.push(run);
      continue;
    }
    run.text.split('\n').forEach((text, i) => {
      if (i) lines.push([]);
      if (text) lines.at(-1)!.push({ ...run, text });
    });
  }
  return lines.map((l) => trimStart(trimEnd(l))).filter((l) => l.length);
}

/** Neighbouring runs of one citation, as reference managers write them, become one run again. */
function joinCitations(content: Draft[]): Draft[] {
  const out: Draft[] = [];
  for (const run of content) {
    const last = out.at(-1);
    if (last?.citation && last.citation === run.citation && 'text' in last && 'text' in run && !('cite' in last) && !('cite' in run) && JSON.stringify((last as { marks?: Mark[] }).marks) === JSON.stringify((run as { marks?: Mark[] }).marks)) out[out.length - 1] = { ...last, text: `${last.text}${run.text}` } as Draft;
    else out.push(run);
  }
  return out;
}
function strip({ bookmark: _, citation: _citation, ...run }: Draft): Inline {
  return run as Inline;
}

const NUMBER_LABEL = /^\s*[(（]?\s*([A-Z]?\d+(?:[.\-–]\d+)*[a-z]?)\s*[)）]\s*$/;

/** A paragraph that is one formula, perhaps with its number typed beside it. */
function loneFormula(block: SourceBlock): { math: Extract<SourceInline, { math: string }>; label: string } | null {
  const formulas = block.content.filter((r) => 'math' in r);
  if (formulas.length !== 1 || block.content.some((r) => 'picture' in r || 'object' in r || 'note' in r)) return null;
  const text = sourceText(block.content.filter((r) => 'text' in r)).trim();
  const [math] = formulas;
  if (!text || /^[.,;，。；]$/.test(text)) return math!.display || block.align === 'center' || !text ? { math: math!, label: '' } : null;
  const label = NUMBER_LABEL.exec(text)?.[1];
  return label ? { math: math!, label } : null;
}

/** Formula and number side by side in a table without borders, a common way to align them in Word. */
function equationTable(block: SourceBlock): ReturnType<typeof loneFormula> {
  const { rows } = block.table!;
  if (rows.length !== 1 || rows[0]!.length > 3) return null;
  const content = rows[0]!.flatMap((c) => c.content);
  return loneFormula({ ...block, table: undefined, content, align: 'center' });
}
