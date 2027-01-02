import { emptyPublication, newId, paragraph, plain } from '../document/model';
import { emptyJournal } from '../master/journal';
import { NO_BAND } from '../master/standard';
import { PROJECT_SCHEMA } from './model';

/**
 * Brings data written by earlier versions to the current shape. It only rearranges what is there:
 * the result is still checked against the schema, so damaged data stays damaged.
 *
 * Schema 1 (0.1.0-dev, Phase 01) had no version number. Titles and the abstract were plain text,
 * and every author carried the wording of one affiliation.
 * Schema 2 (Phase 02) knew only single-column A4 pages and had no adjustments.
 * Schema 3 (Phase 03) had fixed proportions where a master now has settings of its own. The values filled in here
 * are those proportions, so an older project comes out exactly as it did.
 * Schema 4 (Phase 04) lacked the settings that came with the library of masters. Here they are switched off.
 * Schema 5 (the library) had no citation styles.
 */
const A4_PAGE = { size: 'A4', width: 210, height: 297, facing: false, columns: 1, gutter: 6, backColumns: 'body', firstTop: null, balance: true };
const FINE = { tracking: 0, wordSpacing: 0, kerning: true, hyphenate: true, keepLines: true, overhang: false };

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === 'string' ? value : '');

export function migrateProject(value: unknown): unknown {
  if (!isObject(value)) return value;
  if (!('schema' in value)) return { ...value, schema: PROJECT_SCHEMA, article: articleFrom1(value.article), master: migrateMaster(value.master), section: null, adjustments: {}, origin: null };
  if (value.schema === 2) return { ...value, schema: PROJECT_SCHEMA, master: migrateMaster(value.master), section: null, adjustments: {} };
  if (value.schema === 3) return { ...value, schema: PROJECT_SCHEMA, master: migrateMaster(value.master), section: null };
  if (value.schema === 4 || value.schema === 5) return { ...value, schema: PROJECT_SCHEMA, master: migrateMaster(value.master) };
  return value;
}

/** Whether the data comes from a version newer than this one. */
export const isNewer = (value: unknown) => isObject(value) && typeof value.schema === 'number' && value.schema > PROJECT_SCHEMA;

/** What a journal can say about its citation style since Phase 05. */
export const completeJournal = (journal: unknown): unknown => (isObject(journal) ? { citationStyle: null, customStyle: null, ...journal } : journal);
/** The same for a journal profile, which holds the journal in itself. */
export const completeProfile = (profile: unknown): unknown => (isObject(profile) ? { ...profile, journal: completeJournal(profile.journal) } : profile);

/** Settings that came after Phase 04, each at the value that changes nothing. */
const ADDED: Record<string, Loose> = {
  page: { columnRule: false },
  fonts: { title: null, detail: null },
  title: { italic: false, typeSize: 9, typeColor: 'accent', typeBeside: 'none', leading: 1.28 },
  authors: { list: 'run', details: 'under', weight: 400, italic: false, color: 'ink', capitals: false },
  front: { sideAt: 'left', contents: false, sideFrom: 'abstract', sideLines: false, over: 'all' },
  abstract: { font: 'body', weight: 400, headingSize: null, italic: false, color: 'ink', leading: null, columns: 1, insetAt: 'both', parts: 'line' },
  body: { dropCap: 0 },
  references: { csl: null, marks: 'brackets', label: 'brackets', font: 'body' },
  captions: { label: 'plain', capitals: false },
  masthead: { facts: 'right' },
};
const LEVELS = ['h1', 'h2', 'h3'];
export function completeStyle(style: unknown): unknown {
  if (!isObject(style)) return style;
  const { headings } = style;
  return {
    ...style,
    ...Object.fromEntries(Object.entries(ADDED).flatMap(([group, added]) => (isObject(style[group]) ? [[group, { ...added, ...style[group] }]] : []))),
    ...(isObject(headings) ? { headings: { ...headings, ...Object.fromEntries(LEVELS.flatMap((level) => (isObject(headings[level]) ? [[level, { runIn: false, ...headings[level] }]] : []))) } } : {}),
  };
}

export function migrateMaster(value: unknown): unknown {
  if (isObject(value) && 'inherited' in value) return { ...value, journal: completeJournal(value.journal), style: completeStyle(value.style), inherited: completeStyle(value.inherited) };
  if (!isObject(value) || !isObject(value.journal) || !isObject(value.style)) return value;
  const old = value.style;
  const { page, body, title, abstract, headings, masthead, header, footer } = old;
  if (![page, body, title, abstract, headings, masthead, header, footer].every(isObject)) return value;
  // Defaults first: a master that already has these keeps its own.
  const text = { ...FINE, ...(body as Loose & { size: number }) };
  const align = (title as Loose).align;
  const heading = (level: string, color: string) => ({ color, capitals: false, ...((headings as Loose)[level] as Loose) });
  const style = {
    ...old,
    page: { ...A4_PAGE, ...(page as Loose) },
    body: text,
    title: { showType: false, typeStyle: 'text', weight: 700, color: 'ink', before: 0, after: 6, ...(title as Loose) },
    authors: { size: 11, noteSize: 8.5, align, place: 'front' },
    front: { layout: 'stack', sideWidth: 46, dates: 'front', rights: 'front', translations: 'stack' },
    abstract: { box: false, heading: 'above', headingAlign: align, ...(abstract as Loose) },
    headings: { endings: 'bold', ...(headings as Loose), h1: heading('h1', 'accent'), h2: heading('h2', 'ink'), h3: heading('h3', 'ink') },
    references: { numbering: 'brackets', ...(isObject(old.references) ? old.references : {}), size: text.size * 0.88, leading: 1.4, gap: 2 },
    notes: { size: text.size * 0.82, rule: 'short' },
    captions: { size: text.size * 0.88, figureAlign: 'center', tableAlign: 'left', labelColor: 'ink' },
    tables: { size: text.size * 0.88, lines: 'three', weight: 0.9, headFill: false },
    equations: { align: 'center', number: 'right' },
    masthead: { layout: 'left', titleSize: 13, showTitle: true, publisher: false, issn: true, issue: true, doi: true, rule: 0.75, after: 18, ...(masthead as Loose) },
    running: { size: 8, color: 'muted', pages: 'plain', text: '', headerGap: 7, footerGap: 6 },
    header: { center: 'none', ...(header as Loose) },
    footer: { rule: false, ...(footer as Loose) },
    first: { header: (masthead as Loose).show ? 'none' : 'same', footer: 'same', ownHeader: NO_BAND, ownFooter: NO_BAND },
    even: { own: false, header: NO_BAND, footer: NO_BAND },
    fixed: [],
  };
  return { ...value, version: 1, standard: 0, journal: { ...emptyJournal(), publisher: '', ...value.journal }, style: completeStyle(style), inherited: completeStyle(style), publisherLogo: null };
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
