import { z } from 'zod';
import { articleSchema, emptyArticle, newId, type Article, type ArticleLanguage } from '../document/model';
import { masterSchema, type JournalMaster } from '../master/model';

/** A project joins one article with its own copy of a journal master, so later changes to a saved master never move finished pages. */
export const projectSchema = z.strictObject({
  id: z.string().min(1).max(64),
  name: z.string().max(1_000),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  article: articleSchema,
  master: masterSchema,
});
export type Project = z.infer<typeof projectSchema>;

export function createProject(options: { name: string; language: ArticleLanguage; master: JournalMaster; article?: Article }): Project {
  const now = Date.now();
  return {
    id: newId(),
    name: options.name,
    createdAt: now,
    updatedAt: now,
    article: options.article ?? emptyArticle(options.language),
    master: structuredClone(options.master),
  };
}

export const copyProject = (project: Project, name = project.name): Project => ({ ...project, id: newId(), name, updatedAt: Date.now() });

/** Content hashes of every resource the project needs. */
export const projectResources = (project: Project): string[] => (project.master.logo ? [project.master.logo.resource] : []);
