import { z } from 'zod';
import { articleSchema, emptyArticle, newId, type Article, type ArticleLanguage, type Block } from '../document/model';
import { adjustmentsSchema, masterSchema, type JournalMaster } from '../master/model';
import { resourceIdSchema } from '../resources/resource';

/** Raise together with a conversion in migrate.ts whenever the shape of a project changes. */
export const PROJECT_SCHEMA = 5;

/** Metadata an import recognised but nobody has confirmed: a part of the article, or `statement:<id>`. */
export const CONFIRMABLE = ['type', 'language', 'title', 'authors', 'abstract', 'keywords', 'translations', 'publication', 'references'] as const;

/** Where an imported project came from, so it can be compared with the manuscript at any time. */
const originSchema = z.strictObject({
  /** The Word file itself, unchanged. */
  resource: resourceIdSchema,
  fileName: z.string(),
  importedAt: z.number().int().nonnegative(),
  /** Which paragraph of the manuscript each block, note, reference or part of the article came from. */
  sources: z.record(z.string(), z.array(z.number().int().nonnegative())),
  /** Paragraphs the user chose to leave out. */
  leftOut: z.array(z.number().int().nonnegative()),
  unconfirmed: z.array(z.string()),
});
export type Origin = z.infer<typeof originSchema>;

/** A project joins one article with its own copy of a journal master, so later changes to a saved master never move finished pages. */
export const projectSchema = z.strictObject({
  schema: z.literal(PROJECT_SCHEMA),
  id: z.string().min(1).max(64),
  name: z.string().max(1_000),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  article: articleSchema,
  master: masterSchema,
  /** The section of the journal the article stands in, by its id in the journal's profile. */
  section: z.string().max(64).nullable(),
  adjustments: adjustmentsSchema,
  origin: originSchema.nullable(),
});
export type Project = z.infer<typeof projectSchema>;

export function createProject(options: { name: string; language: ArticleLanguage; master: JournalMaster; article?: Article; origin?: Origin; section?: string | null }): Project {
  const now = Date.now();
  return {
    schema: PROJECT_SCHEMA,
    id: newId(),
    name: options.name,
    createdAt: now,
    updatedAt: now,
    article: options.article ?? emptyArticle(options.language),
    master: structuredClone(options.master),
    section: options.section ?? null,
    adjustments: {},
    origin: options.origin ?? null,
  };
}

export const copyProject = (project: Project, name = project.name): Project => ({ ...project, id: newId(), name, updatedAt: Date.now() });

const images = (blocks: readonly Block[]) => blocks.flatMap((b) => (b.type === 'figure' ? b.images.map((i) => i.resource) : []));

/** Content hashes of every resource the project needs. */
export function projectResources({ article, master, origin }: Project): string[] {
  const blocks = [...article.abstract, ...article.body, ...article.statements.flatMap((s) => s.content), ...article.translations.flatMap((t) => t.abstract)];
  return [...new Set([...[master.logo, master.publisherLogo].flatMap((i) => (i ? [i.resource] : [])), ...images(blocks), ...(origin ? [origin.resource] : [])])];
}
