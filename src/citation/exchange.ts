import { DATE_FIELDS, dateSchema, ITEM_TYPES, itemSchema, NAME_FIELDS, nameSchema, TEXT_FIELDS, type Item, type ItemDate, type ItemType, type Name } from './model';

/** References from and to the formats that reference managers write. Nothing is looked up and nothing is added. */
export const FORMATS = ['bibtex', 'ris', 'csl-json'] as const;
export type Format = (typeof FORMATS)[number];
export const EXTENSION: Record<Format, string> = { bibtex: 'bib', ris: 'ris', 'csl-json': 'json' };
export const MAX_REFERENCE_FILE = 20_000_000;

export interface Read {
  items: Item[];
  /** What a file held and this app has no place for, by the position of the work. */
  dropped: { index: number; fields: string[] }[];
  /** Entries that could not be read at all. */
  failed: number;
}
export class ReferenceFileError extends Error {}

export function guessFormat(name: string, text: string): Format {
  if (/\.bib(?:tex)?$/i.test(name)) return 'bibtex';
  if (/\.(?:ris|enw)$/i.test(name)) return 'ris';
  if (/\.json$/i.test(name)) return 'csl-json';
  const start = text.trimStart();
  return start.startsWith('@') ? 'bibtex' : /^TY {2}- /m.test(text) ? 'ris' : 'csl-json';
}

const TYPES: Record<string, ItemType> = { 'article-journal': 'article-journal', 'entry-encyclopedia': 'chapter', 'entry-dictionary': 'chapter', entry: 'chapter', review: 'article-journal', post: 'webpage', 'post-weblog': 'webpage', manuscript: 'document', pamphlet: 'document', bill: 'legislation', periodical: 'book', classic: 'book', collection: 'book' };
/** Fields that only describe where an entry came from. */
const SILENT = new Set(['id', 'citation-key', 'citation-label', '_graph', 'type', 'source', 'year-suffix']);

function toName(value: unknown): Name | null {
  if (!value || typeof value !== 'object') return null;
  const given = Object.fromEntries(Object.entries(value).filter(([k, v]) => typeof v === 'string' && v.trim() && ['family', 'given', 'non-dropping-particle', 'dropping-particle', 'suffix', 'literal'].includes(k)).map(([k, v]) => [k, (v as string).trim()]));
  if (given.literal) return { literal: given.literal };
  if (!given.family) return given.given ? { literal: given.given } : null;
  const name = nameSchema.safeParse(given);
  return name.success ? name.data : null;
}
function toDate(value: unknown): ItemDate | null {
  if (!value || typeof value !== 'object') return null;
  const { 'date-parts': parts, literal, raw } = value as Record<string, unknown>;
  if (Array.isArray(parts)) {
    const numbers = parts.map((p) => (Array.isArray(p) ? p.map(Number).filter((n) => Number.isInteger(n) && n !== 0) : [])).filter((p) => p.length);
    const date = dateSchema.safeParse({ 'date-parts': numbers });
    if (date.success) return date.data;
  }
  const words = [literal, raw].find((v) => typeof v === 'string' && v.trim());
  return words ? { literal: (words as string).trim() } : null;
}

/** Any CSL-JSON, such as other programs and registries write it, as an item of this app. */
export function toItem(source: Record<string, unknown>): { item: Item; dropped: string[] } | null {
  const raw = { ...source };
  // Registries give titles as lists and use older names of fields.
  for (const [from, to] of [['event', 'event-title'], ['shortTitle', 'title-short'], ['journalAbbreviation', 'container-title-short'], ['issued-date', 'issued']] as const) if (raw[from] !== undefined && raw[to] === undefined) { raw[to] = raw[from]; delete raw[from]; }
  const type = ITEM_TYPES.find((t) => t === raw.type) ?? TYPES[String(raw.type)] ?? 'document';
  const item: Record<string, unknown> = { type };
  const dropped: string[] = [];
  for (const [key, value] of Object.entries(raw)) {
    if (SILENT.has(key) || value === undefined || value === null || value === '') continue;
    if ((NAME_FIELDS as readonly string[]).includes(key)) {
      const names = (Array.isArray(value) ? value : [value]).map(toName);
      if (names.some((n) => !n)) dropped.push(key);
      if (names.some(Boolean)) item[key] = names.filter(Boolean);
    } else if ((DATE_FIELDS as readonly string[]).includes(key)) {
      const date = toDate(value);
      if (date) item[key] = date;
      else dropped.push(key);
    } else if ((TEXT_FIELDS as readonly string[]).includes(key)) {
      const words = Array.isArray(value) ? value[0] : value;
      if (typeof words === 'string' || typeof words === 'number') {
        const clean = String(words).trim();
        if (clean) item[key] = key === 'DOI' ? clean.replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, '') : clean;
      } else dropped.push(key);
    } else dropped.push(key);
  }
  const checked = itemSchema.safeParse(item);
  return checked.success && Object.keys(checked.data).length > 1 ? { item: checked.data, dropped } : null;
}

async function library() {
  const [core] = await Promise.all([import('@citation-js/core'), import('@citation-js/plugin-bibtex'), import('@citation-js/plugin-ris')]);
  return core.plugins;
}

export async function readReferences(text: string, format: Format): Promise<Read> {
  if (text.length > MAX_REFERENCE_FILE) throw new ReferenceFileError('The file is too large');
  let raw: unknown;
  try {
    // The type is always given: citation.js would otherwise guess it, and fetch what looks like an address.
    raw = format === 'csl-json' ? JSON.parse(text) : (await library()).input.chain(text, { forceType: format === 'bibtex' ? '@bibtex/text' : '@ris/file', generateGraph: false });
  } catch (error) {
    throw new ReferenceFileError('The file cannot be read', { cause: error });
  }
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown }).items) ? (raw as { items: unknown[] }).items : [raw];
  const read: Read = { items: [], dropped: [], failed: 0 };
  for (const entry of list) {
    const made = entry && typeof entry === 'object' ? toItem(entry as Record<string, unknown>) : null;
    if (!made) read.failed += 1;
    else {
      if (made.dropped.length) read.dropped.push({ index: read.items.length, fields: made.dropped });
      read.items.push(made.item);
    }
  }
  if (!read.items.length) throw new ReferenceFileError('The file holds no references');
  return read;
}

export async function writeReferences(items: readonly { id: string; item: Item }[], format: Format): Promise<string> {
  const data = items.map(({ id, item }) => ({ id, ...item }));
  if (format === 'csl-json') return `${JSON.stringify(data, null, 2)}\n`;
  return (await library()).output.format(format, data, { format: 'text' });
}

const simple = (text: string) => text.normalize('NFKD').replace(/<[^>]+>/g, '').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const yearOf = ({ issued }: Item) => (issued && 'date-parts' in issued ? issued['date-parts'][0]![0] : undefined);
const surname = (item: Item) => { const first = item.author?.[0] ?? item.editor?.[0]; return first ? simple('literal' in first ? first.literal : first.family) : ''; };

/**
 * Pairs that may be one work. `same` means that a DOI, PMID or ISBN is equal; `alike` that title, year and first author are.
 * People decide: two editions or a preprint and its article can look the same.
 */
export function duplicates(references: readonly { id: string; item?: Item | undefined; wording: string }[]): { ids: [string, string]; certainty: 'same' | 'alike' }[] {
  const pairs: { ids: [string, string]; certainty: 'same' | 'alike' }[] = [];
  const keys = references.map(({ id, item, wording }) => ({
    id,
    // Chapters of one book share its ISBN.
    strong: item ? [item.DOI && `doi:${item.DOI.toLowerCase()}`, item.PMID && `pmid:${item.PMID}`, item.ISBN && item.type === 'book' && `isbn:${item.ISBN.replace(/[^\dXx]/g, '')}`].filter(Boolean) : [/\b10\.\d{4,9}\/[^\s"<>]+/.exec(wording)?.[0]].flatMap((d) => (d ? [`doi:${d.toLowerCase().replace(/[.,;)]+$/, '')}`] : [])),
    weak: item?.title ? `${simple(item.title)} ${yearOf(item) ?? ''} ${surname(item)}` : simple(wording),
  }));
  for (let a = 0; a < keys.length; a += 1)
    for (let b = a + 1; b < keys.length; b += 1) {
      const [x, y] = [keys[a]!, keys[b]!];
      if (x.strong.some((k) => y.strong.includes(k))) pairs.push({ ids: [x.id, y.id], certainty: 'same' });
      else if (x.weak.length > 12 && x.weak === y.weak) pairs.push({ ids: [x.id, y.id], certainty: 'alike' });
    }
  return pairs;
}
