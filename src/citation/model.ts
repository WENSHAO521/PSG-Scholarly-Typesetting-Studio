import { z } from 'zod';

/**
 * A publication as data, in the vocabulary of CSL-JSON (docs.citationstyles.org), which BibTeX, RIS and Crossref translate to.
 * Every field is what somebody entered or a source said; nothing is filled in by the app.
 */
export const ITEM_TYPES = ['article-journal', 'book', 'chapter', 'thesis', 'paper-conference', 'report', 'dataset', 'webpage', 'article-magazine', 'article-newspaper', 'article', 'review-book', 'legal_case', 'legislation', 'software', 'document'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

const text = z.string().max(4_000);
export const nameSchema = z.union([
  z.strictObject({ family: text.min(1), given: text.optional(), 'non-dropping-particle': text.optional(), 'dropping-particle': text.optional(), suffix: text.optional() }),
  /** Organisations, and names that have no family name. */
  z.strictObject({ literal: text.min(1) }),
]);
export type Name = z.infer<typeof nameSchema>;
/** Year, month, day; a second part ends a range. A date in words keeps its wording. */
export const dateSchema = z.union([
  z.strictObject({ 'date-parts': z.array(z.array(z.number().int().min(-9999).max(9999)).min(1).max(3)).min(1).max(2) }),
  z.strictObject({ literal: text.min(1) }),
]);
export type ItemDate = z.infer<typeof dateSchema>;

export const NAME_FIELDS = ['author', 'editor', 'translator', 'container-author', 'collection-editor', 'director'] as const;
export const DATE_FIELDS = ['issued', 'accessed', 'event-date', 'original-date'] as const;
export const TEXT_FIELDS = [
  'title', 'title-short', 'container-title', 'container-title-short', 'collection-title', 'collection-number', 'volume', 'issue', 'number', 'number-of-volumes', 'number-of-pages', 'page', 'edition',
  'publisher', 'publisher-place', 'event-title', 'event-place', 'genre', 'medium', 'version', 'archive', 'archive_location', 'authority', 'section', 'status', 'language', 'note',
  'DOI', 'ISBN', 'ISSN', 'PMID', 'PMCID', 'URL',
] as const;
export type TextField = (typeof TEXT_FIELDS)[number];
export type NameField = (typeof NAME_FIELDS)[number];
export type DateField = (typeof DATE_FIELDS)[number];

const each = <K extends string, S extends z.ZodType>(keys: readonly K[], schema: S) => Object.fromEntries(keys.map((k) => [k, schema.optional()])) as { [P in K]: z.ZodOptional<S> };
export const itemSchema = z.strictObject({
  type: z.enum(ITEM_TYPES),
  ...each(NAME_FIELDS, z.array(nameSchema).max(3_000)),
  ...each(DATE_FIELDS, dateSchema),
  ...each(TEXT_FIELDS, text),
});
export type Item = z.infer<typeof itemSchema>;

/** Where in a cited work, and words around it. */
export const LOCATORS = ['page', 'chapter', 'section', 'paragraph', 'figure', 'table', 'volume', 'book', 'part', 'line', 'note', 'verse'] as const;
export const citeDetailSchema = z.strictObject({
  label: z.enum(LOCATORS).optional(),
  locator: z.string().min(1).max(200).optional(),
  prefix: z.string().min(1).max(500).optional(),
  suffix: z.string().min(1).max(500).optional(),
});
export type CiteDetail = z.infer<typeof citeDetailSchema>;
/** `Lee (2024)` in the sentence, or only `(2024)` where the sentence names the author. */
export const CITE_MODES = ['in-text', 'year-only'] as const;

/** The CSL name of a language. */
export const localeOf = (language: 'en' | 'zh-Hans' | 'zh-Hant' | 'ko') => ({ en: 'en-US', 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW', ko: 'ko-KR' })[language];
