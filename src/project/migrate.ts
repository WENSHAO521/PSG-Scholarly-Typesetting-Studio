import { emptyPublication, newId, paragraph, plain } from '../document/model';
import { A4_PAGE, FINE } from '../master/presets';
import { PROJECT_SCHEMA } from './model';

/**
 * Brings data written by earlier versions to the current shape. It only rearranges what is there:
 * the result is still checked against the schema, so damaged data stays damaged.
 *
 * Schema 1 (0.1.0-dev, Phase 01) had no version number. Titles and the abstract were plain text,
 * and every author carried the wording of one affiliation.
 * Schema 2 (Phase 02) knew only single-column A4 pages and had no adjustments.
 */

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === 'string' ? value : '');

export function migrateProject(value: unknown): unknown {
  if (!isObject(value)) return value;
  if (!('schema' in value)) return { ...value, schema: PROJECT_SCHEMA, article: articleFrom1(value.article), master: migrateMaster(value.master), adjustments: {}, origin: null };
  if (value.schema === 2) return { ...value, schema: PROJECT_SCHEMA, master: migrateMaster(value.master), adjustments: {} };
  return value;
}

/** Whether the data comes from a version newer than this one. */
export const isNewer = (value: unknown) => isObject(value) && typeof value.schema === 'number' && value.schema > PROJECT_SCHEMA;

export function migrateMaster(value: unknown): unknown {
  if (!isObject(value) || !isObject(value.journal) || !isObject(value.style) || !isObject(value.style.title)) return value;
  const { page, body } = value.style;
  // Defaults first: a master that already has these keeps its own.
  return {
    ...value,
    journal: { eissn: '', ...value.journal },
    style: { references: { numbering: 'brackets' }, ...value.style, title: { showType: false, ...value.style.title }, ...(isObject(page) ? { page: { ...A4_PAGE, ...page } } : {}), ...(isObject(body) ? { body: { ...FINE, ...body } } : {}) },
  };
}

function articleFrom1(value: unknown): unknown {
  if (!isObject(value) || !Array.isArray(value.authors)) return value;
  const affiliations: { id: string; name: string }[] = [];
  const authors = value.authors.map((author: unknown) => {
    if (!isObject(author)) return author;
    const { affiliation, ...rest } = author;
    const name = text(affiliation).trim();
    let known = affiliations.find((a) => a.name === name);
    if (name && !known) affiliations.push((known = { id: newId(), name }));
    return { ...rest, affiliations: known ? [known.id] : [], roles: [] };
  });
  const abstract = text(value.abstract).split(/\n+/).map((p) => p.trim()).filter(Boolean).map((p) => paragraph(plain(p)));
  return {
    ...value,
    type: 'research',
    title: plain(text(value.title)),
    subtitle: plain(text(value.subtitle)),
    reviewedWork: '',
    authors,
    affiliations,
    abstract: abstract.length ? abstract : [paragraph()],
    translations: [],
    notes: [],
    statements: [],
    references: [],
    publication: isObject(value.publication) ? { ...emptyPublication(), ...value.publication } : value.publication,
  };
}
