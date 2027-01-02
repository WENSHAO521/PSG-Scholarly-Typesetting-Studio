import { z } from 'zod';
import { CITE_MODES, citeDetailSchema, itemSchema } from '../citation/model';
import { resourceIdSchema } from '../resources/resource';

// Zod would otherwise compile validators with eval, which the content security policy forbids.
z.config({ jitless: true });

/**
 * The scholarly document: what the article says, never how it looks.
 * Anything visual belongs to the journal master (src/master/model.ts).
 */

export const ARTICLE_LANGUAGES = ['en', 'zh-Hans', 'zh-Hant', 'ko'] as const;
export const articleLanguageSchema = z.enum(ARTICLE_LANGUAGES);
export type ArticleLanguage = z.infer<typeof articleLanguageSchema>;

export const MAX_COLUMNS = 64;

/** Text has no length limit here: whatever the editor or an import accepts must open again. project/file.ts limits the size of files. */
export const MARKS = ['bold', 'italic', 'underline', 'strike', 'sup', 'sub'] as const;
export const markSchema = z.enum(MARKS);
export type Mark = z.infer<typeof markSchema>;

/** Everything that can be referred to carries an id that never changes, whatever moves around it. */
const nodeId = z.string().min(1).max(64);
/** Links lead to a web page or an address book, never to script or to files on the reader's computer. */
export const SAFE_LINK = /^(?:https?:\/\/|mailto:)\S+$/i;

const marks = z.array(markSchema).max(MARKS.length).optional();
/** Text with formatting. A line feed is a forced line break. */
const textRunSchema = z.strictObject({ text: z.string().min(1), marks, href: z.string().regex(SAFE_LINK).optional() });
/** A formula inside a line, in the TeX subset that src/math reads. */
const inlineMathSchema = z.strictObject({ math: z.string().min(1) });
const noteReferenceSchema = z.strictObject({ note: nodeId });
/**
 * A citation of one or more references, and a cross-reference to a heading, figure, table or equation.
 * Without `text` the wording follows the current numbering; with it the author's own wording stays, still linked.
 */
const citationSchema = z.strictObject({
  cite: z.array(nodeId).min(1),
  text: z.string().min(1).optional(),
  /** Page or other place in a cited work and words around it, by reference id. */
  details: z.record(nodeId, citeDetailSchema).optional(),
  /** The author as part of the sentence, or only the year. Otherwise all stands in the brackets. */
  mode: z.enum(CITE_MODES).optional(),
  marks,
});
export const citationExtraSchema = citationSchema.pick({ details: true, mode: true });
const crossReferenceSchema = z.strictObject({ xref: nodeId, /** One picture of a figure. */ part: nodeId.optional(), text: z.string().min(1).optional(), marks });
export const inlineSchema = z.union([textRunSchema, inlineMathSchema, noteReferenceSchema, citationSchema, crossReferenceSchema]);
export type TextRun = z.infer<typeof textRunSchema>;
export type Citation = z.infer<typeof citationSchema>;
export type CrossReference = z.infer<typeof crossReferenceSchema>;
export type Inline = z.infer<typeof inlineSchema>;

const content = z.array(inlineSchema);

export const LIST_MARKERS = ['bullet', 'decimal', 'lower-alpha', 'upper-alpha', 'lower-roman', 'upper-roman'] as const;
export type ListMarker = (typeof LIST_MARKERS)[number];
export const HEADING_LEVELS = [1, 2, 3, 4, 5, 6] as const;
export type HeadingLevel = (typeof HEADING_LEVELS)[number];
const headingLevel = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]);

const headingSchema = z.strictObject({
  id: nodeId,
  type: z.literal('heading'),
  level: headingLevel,
  content,
  /** Left out of automatic numbering, such as an unnumbered section or one whose number is part of its text. */
  unnumbered: z.literal(true).optional(),
  /** On a first-level heading: this section and all that follow are appendices, lettered and set after the references. */
  appendix: z.literal(true).optional(),
});
const paragraphSchema = z.strictObject({ id: nodeId, type: z.literal('paragraph'), content });
const quoteSchema = z.strictObject({ id: nodeId, type: z.literal('quote'), content });
/** Lists are runs of neighbouring items, so an item can be split, joined and moved like a paragraph. */
const listItemSchema = z.strictObject({
  id: nodeId,
  type: z.literal('listItem'),
  marker: z.enum(LIST_MARKERS),
  level: z.number().int().min(1).max(9),
  /** Number of this item, where counting does not simply go on. */
  start: z.number().int().min(0).max(99_999).optional(),
  content,
});
/** Pixel size, so layout does not need the bytes. The bytes are a resource, by content hash. */
const share = z.number().min(0).max(0.95);
export const cropSchema = z.strictObject({ left: share, top: share, right: share, bottom: share }).refine((c) => c.left + c.right < 0.96 && c.top + c.bottom < 0.96);
/** How much of each side is hidden, as a share of the whole picture. */
export type Crop = z.infer<typeof cropSchema>;
const figureImageSchema = z.strictObject({
  resource: resourceIdSchema,
  width: z.number().min(1).max(100_000),
  height: z.number().min(1).max(100_000),
  alt: z.string(),
  /** Given when a cross-reference names this part of a figure. */
  id: nodeId.optional(),
  /** The file itself stays whole. */
  crop: cropSchema.optional(),
  /** What this part shows, under the picture itself. */
  caption: content.optional(),
});
export type FigureImage = z.infer<typeof figureImageSchema>;
/** Takes the place of the automatic label, such as “Figure S1”. */
const label = z.string().optional();
/** Where a figure or table comes from, and on what terms it may be shown. Printed under it as it is written. */
const credit = z.string().max(2_000).optional();
const figureSchema = z.strictObject({ id: nodeId, type: z.literal('figure'), images: z.array(figureImageSchema), caption: content, label,
  /** Letters for the parts of a figure with several pictures. */
  parts: z.enum(['A', 'a', '(a)']).optional(),
  /** Pictures beside each other. */
  columns: z.number().int().min(1).max(6).optional(),
  source: credit,
  rights: credit,
});
const cellSchema = z.strictObject({
  content,
  colSpan: z.number().int().min(2).max(MAX_COLUMNS).optional(),
  rowSpan: z.number().int().min(2).optional(),
  /** `decimal` puts the decimal points of a column under each other. The content stays as it was typed. */
  align: z.enum(['left', 'center', 'right', 'decimal']).optional(),
});
export type Cell = z.infer<typeof cellSchema>;
const tableSchema = z.strictObject({
  id: nodeId,
  type: z.literal('table'),
  caption: content,
  label,
  /** Relative column widths. */
  columns: z.array(z.number().positive()).min(1).max(MAX_COLUMNS),
  /** Instead of the lines the master draws. */
  lines: z.enum(['three', 'rows', 'grid']).optional(),
  /** How many rows at the top are repeated on every page. */
  headerRows: z.number().int().min(0),
  /** Cells in reading order; places covered by a spanning cell are left out, as in HTML. */
  rows: z.array(z.array(cellSchema)).min(1),
  notes: content,
  source: credit,
  rights: credit,
});
const equationSchema = z.strictObject({
  id: nodeId,
  type: z.literal('equation'),
  tex: z.string(),
  /** The formula as Word stored it (OMML), kept until the formula is edited here. */
  omml: z.string().optional(),
  label,
  unnumbered: z.literal(true).optional(),
});

export const blockSchema = z.discriminatedUnion('type', [headingSchema, paragraphSchema, quoteSchema, listItemSchema, figureSchema, tableSchema, equationSchema]);
export type Block = z.infer<typeof blockSchema>;
export type BlockType = Block['type'];
export type BlockOf<T extends BlockType> = Extract<Block, { type: T }>;
/** Blocks that hold running text. */
export type TextBlock = BlockOf<'heading' | 'paragraph' | 'quote' | 'listItem'>;
export const isTextBlock = (block: Block): block is TextBlock => 'content' in block;

export const affiliationSchema = z.strictObject({ id: nodeId, name: z.string() });
export type Affiliation = z.infer<typeof affiliationSchema>;

/** Contributor Roles Taxonomy (CRediT, ANSI/NISO Z39.104-2022). */
export const CREDIT_ROLES = ['conceptualization', 'data-curation', 'formal-analysis', 'funding-acquisition', 'investigation', 'methodology', 'project-administration', 'resources', 'software', 'supervision', 'validation', 'visualization', 'writing-original-draft', 'writing-review-editing'] as const;
export type CreditRole = (typeof CREDIT_ROLES)[number];

export const authorSchema = z.strictObject({
  id: nodeId,
  familyName: z.string(),
  givenName: z.string(),
  affiliations: z.array(nodeId),
  email: z.string(),
  orcid: z.string(),
  corresponding: z.boolean(),
  roles: z.array(z.enum(CREDIT_ROLES)),
});
export type Author = z.infer<typeof authorSchema>;

/** Footnotes stand at the foot of the page, endnotes before the references. */
const noteSchema = z.strictObject({ id: nodeId, kind: z.enum(['footnote', 'endnote']), content });
export type Note = z.infer<typeof noteSchema>;
/**
 * One entry of the reference list: in the author's own wording (JATS mixed-citation), as data (element-citation), or both.
 * With data, a citation style words the entry; the wording stays as it was for comparison.
 */
const referenceSchema = z.strictObject({ id: nodeId, content, item: itemSchema.optional() });
export type Reference = z.infer<typeof referenceSchema>;

export const STATEMENT_KINDS = ['acknowledgements', 'funding', 'credit', 'competing-interests', 'ethics', 'data-availability', 'ai-use', 'other'] as const;
export type StatementKind = (typeof STATEMENT_KINDS)[number];
const statementSchema = z.strictObject({
  id: nodeId,
  kind: z.enum(STATEMENT_KINDS),
  /** The author's heading; the usual heading in the article's language when empty. */
  heading: z.string(),
  content: z.array(blockSchema).min(1),
});
export type Statement = z.infer<typeof statementSchema>;

/** Title, abstract and keywords in another language (JATS trans-title-group and trans-abstract). */
const translationSchema = z.strictObject({ id: nodeId, language: articleLanguageSchema, title: content, abstract: z.array(blockSchema).min(1), keywords: z.array(z.string()) });
export type Translation = z.infer<typeof translationSchema>;

export const LICENSES = ['', 'cc-by', 'cc-by-sa', 'cc-by-nc', 'cc-by-nc-sa', 'cc-by-nd', 'cc-by-nc-nd', 'cc0', 'all-rights', 'custom'] as const;
export const publicationSchema = z.strictObject({
  volume: z.string(),
  issue: z.string(),
  year: z.string(),
  firstPage: z.number().int().min(1).max(99_999),
  /** For journals that number articles instead of pages (JATS elocation-id). */
  articleNumber: z.string(),
  doi: z.string(),
  received: z.string(),
  revised: z.string(),
  accepted: z.string(),
  published: z.string(),
  copyright: z.string(),
  license: z.enum(LICENSES),
  /** The licence in words, when `license` is `custom`. */
  licenseText: z.string(),
});
export type Publication = z.infer<typeof publicationSchema>;

export const ARTICLE_TYPES = ['research', 'review', 'editorial', 'commentary', 'book-review', 'case-report', 'letter', 'correction', 'retraction', 'other'] as const;
export type ArticleType = (typeof ARTICLE_TYPES)[number];

/** Follows the JATS Journal Publishing Tag Set in what it distinguishes, not in how it is written down; docs/document-model.md maps one to the other. */
export const articleSchema = z.strictObject({
  type: z.enum(ARTICLE_TYPES),
  language: articleLanguageSchema,
  title: content,
  subtitle: content,
  runningTitle: z.string(),
  /** The work a review is about (JATS product). */
  reviewedWork: z.string(),
  authors: z.array(authorSchema),
  affiliations: z.array(affiliationSchema),
  /** Paragraphs; headings make it a structured abstract. */
  abstract: z.array(blockSchema).min(1),
  keywords: z.array(z.string()),
  translations: z.array(translationSchema),
  /** Never empty: an article without text has one empty paragraph. */
  body: z.array(blockSchema).min(1),
  notes: z.array(noteSchema),
  statements: z.array(statementSchema),
  references: z.array(referenceSchema),
  publication: publicationSchema,
});
export type Article = z.infer<typeof articleSchema>;

/** A place in the article that the structure panel, the content editor and the page preview can all point at. */
export const PARTS = ['title', 'authors', 'abstract', 'keywords', 'translations', 'publication', 'notes', 'statements', 'references'] as const;
export type PartName = (typeof PARTS)[number];
export type ArticlePart = PartName | { block: string } | { note: string } | { statement: string } | { reference: string };
export const samePart = (a: ArticlePart, b: ArticlePart) => (typeof a === 'object' && typeof b === 'object' ? Object.entries(a)[0]!.join() === Object.entries(b)[0]!.join() : a === b);

export const newId = () => crypto.randomUUID();

export const paragraph = (content: Inline[] = []): BlockOf<'paragraph'> => ({ id: newId(), type: 'paragraph', content });
export const plain = (text: string): Inline[] => (text ? [{ text }] : []);
export const emptyAuthor = (): Author => ({ id: newId(), familyName: '', givenName: '', affiliations: [], email: '', orcid: '', corresponding: false, roles: [] });
export const emptyPublication = (): Publication => ({ volume: '', issue: '', year: '', firstPage: 1, articleNumber: '', doi: '', received: '', revised: '', accepted: '', published: '', copyright: '', license: '', licenseText: '' });

export function emptyArticle(language: ArticleLanguage): Article {
  return {
    type: 'research',
    language,
    title: [],
    subtitle: [],
    runningTitle: '',
    reviewedWork: '',
    authors: [],
    affiliations: [],
    abstract: [paragraph()],
    keywords: [],
    translations: [],
    body: [paragraph()],
    notes: [],
    statements: [],
    references: [],
    publication: emptyPublication(),
  };
}

/** Text as a reader would see it; references without wording of their own count as nothing here (see numbering.ts). */
export const inlineText = (content: readonly Inline[]) => content.map((run) => ('text' in run ? (run.text ?? '') : 'math' in run ? run.math : '')).join('');

export const isEmpty = (content: readonly Inline[]) => !content.some((run) => !('text' in run) || run.text === undefined || run.text.trim());
export const hasText = (blocks: readonly Block[]) => blocks.some((b) => !isTextBlock(b) || !isEmpty(b.content));

/** Every piece of inline content in a block, in reading order. */
export function blockContents(block: Block): Inline[][] {
  switch (block.type) {
    case 'figure':
      return [block.caption];
    case 'table':
      return [block.caption, ...block.rows.flat().map((cell) => cell.content), block.notes];
    case 'equation':
      return [[{ math: block.tex || ' ' }]];
    default:
      return [block.content];
  }
}
export const blockText = (block: Block) => blockContents(block).map(inlineText).filter(Boolean).join('\n');
export const blocksText = (blocks: readonly Block[]) => blocks.map(blockText).filter(Boolean).join('\n');

const EAST_ASIAN_NAME = /^[\p{Script=Han}\p{Script=Hangul}·・\s]+$/u;

/** East Asian names are set family name first and unspaced; other names given name first. */
export function authorName({ familyName, givenName }: Pick<Author, 'familyName' | 'givenName'>): string {
  const family = familyName.trim();
  const given = givenName.trim();
  if (family && given && EAST_ASIAN_NAME.test(family + given)) return family + given;
  return [given, family].filter(Boolean).join(' ');
}

/** Affiliations in the order the authors bring them in, and each one's 1-based number. Unused ones are left out. */
export function numberAffiliations(article: Pick<Article, 'authors' | 'affiliations'>): { list: Affiliation[]; numberOf: Map<string, number> } {
  const known = new Map(article.affiliations.filter((a) => a.name.trim()).map((a) => [a.id, a]));
  const list = [...new Set(article.authors.flatMap((a) => a.affiliations))].flatMap((id) => known.get(id) ?? []);
  return { list, numberOf: new Map(list.map((a, i) => [a.id, i + 1])) };
}

/** Body blocks before the first appendix, and the appendices. */
export function splitAppendices(body: readonly Block[]): { main: Block[]; appendices: Block[] } {
  const at = body.findIndex((b) => b.type === 'heading' && b.level === 1 && b.appendix);
  return at < 0 ? { main: [...body], appendices: [] } : { main: body.slice(0, at), appendices: body.slice(at) };
}

const CJK_CHARACTER = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu;
const WORD = /[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*/gu;

/** Word count the way journals ask for it: one per Han or kana character, one per word elsewhere (Korean by spacing unit). */
export function countWords(text: string): number {
  const cjk = text.match(CJK_CHARACTER)?.length ?? 0;
  const rest = text.replace(CJK_CHARACTER, ' ').match(WORD)?.length ?? 0;
  return cjk + rest;
}

export function articleWordCount(article: Article): number {
  return countWords([inlineText(article.title), inlineText(article.subtitle), blocksText(article.abstract), article.keywords.join(' '), blocksText(article.body)].join('\n'));
}
