import { z } from 'zod';

// Zod would otherwise compile validators with eval, which the content security policy forbids.
z.config({ jitless: true });

/**
 * The scholarly document: what the article says, never how it looks.
 * Anything visual belongs to the journal master (src/master/model.ts).
 */

export const ARTICLE_LANGUAGES = ['en', 'zh-Hans', 'zh-Hant', 'ko'] as const;
export const articleLanguageSchema = z.enum(ARTICLE_LANGUAGES);
export type ArticleLanguage = z.infer<typeof articleLanguageSchema>;

/**
 * Form fields enforce these two limits while typing (maxLength in the content panel).
 * The body has none: the editor accepts text of any length, and what it accepts must open again.
 * project/file.ts limits the size of files.
 */
const short = z.string().max(1_000);
const long = z.string().max(100_000);

export const MARKS = ['bold', 'italic', 'sup', 'sub'] as const;
export const markSchema = z.enum(MARKS);
export type Mark = z.infer<typeof markSchema>;

export const inlineSchema = z.strictObject({
  text: z.string().min(1),
  marks: z.array(markSchema).max(MARKS.length).optional(),
});
export type Inline = z.infer<typeof inlineSchema>;

const blockId = z.string().min(1).max(64);
const content = z.array(inlineSchema);

export const blockSchema = z.discriminatedUnion('type', [
  z.strictObject({ id: blockId, type: z.literal('heading'), level: z.union([z.literal(1), z.literal(2), z.literal(3)]), content }),
  z.strictObject({ id: blockId, type: z.literal('paragraph'), content }),
  z.strictObject({ id: blockId, type: z.literal('quote'), content }),
]);
export type Block = z.infer<typeof blockSchema>;
export type HeadingLevel = Extract<Block, { type: 'heading' }>['level'];

export const authorSchema = z.strictObject({
  id: blockId,
  familyName: short,
  givenName: short,
  affiliation: short,
  email: short,
  orcid: short,
  corresponding: z.boolean(),
});
export type Author = z.infer<typeof authorSchema>;

export const publicationSchema = z.strictObject({
  volume: short,
  issue: short,
  year: short,
  firstPage: z.number().int().min(1).max(99_999),
  doi: short,
  received: short,
  accepted: short,
});
export type Publication = z.infer<typeof publicationSchema>;

export const articleSchema = z.strictObject({
  language: articleLanguageSchema,
  title: short,
  subtitle: short,
  runningTitle: short,
  authors: z.array(authorSchema),
  abstract: long,
  keywords: z.array(short).max(100),
  /** Never empty: an article without text has one empty paragraph. */
  body: z.array(blockSchema).min(1),
  publication: publicationSchema,
});
export type Article = z.infer<typeof articleSchema>;

/** A place in the article that the structure panel, the content editor and the page preview can all point at. */
export type ArticlePart = 'title' | 'authors' | 'abstract' | 'keywords' | 'publication' | { block: string };
export const samePart = (a: ArticlePart, b: ArticlePart) => (typeof a === 'object' && typeof b === 'object' ? a.block === b.block : a === b);

export const newId = () => crypto.randomUUID();

export const emptyAuthor = (): Author => ({ id: newId(), familyName: '', givenName: '', affiliation: '', email: '', orcid: '', corresponding: false });

export function emptyArticle(language: ArticleLanguage): Article {
  return {
    language,
    title: '',
    subtitle: '',
    runningTitle: '',
    authors: [],
    abstract: '',
    keywords: [],
    body: [{ id: newId(), type: 'paragraph', content: [] }],
    publication: { volume: '', issue: '', year: '', firstPage: 1, doi: '', received: '', accepted: '' },
  };
}

export const inlineText = (content: readonly Inline[]) => content.map((run) => run.text).join('');

const EAST_ASIAN_NAME = /^[\p{Script=Han}\p{Script=Hangul}·・\s]+$/u;

/** East Asian names are set family name first and unspaced; other names given name first. */
export function authorName({ familyName, givenName }: Pick<Author, 'familyName' | 'givenName'>): string {
  const family = familyName.trim();
  const given = givenName.trim();
  if (family && given && EAST_ASIAN_NAME.test(family + given)) return family + given;
  return [given, family].filter(Boolean).join(' ');
}

/** Distinct affiliations in order of first appearance, and the 1-based number each author carries. */
export function affiliations(authors: readonly Author[]): { list: string[]; indexOf: Map<string, number> } {
  const list: string[] = [];
  const indexOf = new Map<string, number>();
  for (const author of authors) {
    const name = author.affiliation.trim();
    if (!name) continue;
    if (!list.includes(name)) list.push(name);
    indexOf.set(author.id, list.indexOf(name) + 1);
  }
  return { list, indexOf };
}

/** Heading numbers such as 2 or 2.1, keyed by block id. A skipped level counts as 1, so no number contains 0. */
export function headingNumbers(body: readonly Block[]): Map<string, string> {
  const counters = [0, 0, 0];
  const numbers = new Map<string, string>();
  for (const block of body) {
    if (block.type !== 'heading') continue;
    const depth = block.level - 1;
    for (let i = 0; i < depth; i++) counters[i] ||= 1;
    counters[depth] = (counters[depth] ?? 0) + 1;
    counters.fill(0, depth + 1);
    numbers.set(block.id, counters.slice(0, depth + 1).join('.'));
  }
  return numbers;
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
  return countWords([article.title, article.subtitle, article.abstract, article.keywords.join(' '), ...article.body.map((b) => inlineText(b.content))].join('\n'));
}
