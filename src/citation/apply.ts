import type { Article, Block, Inline, Reference } from '../document/model';
import { emptyArticle, inlineText } from '../document/model';
import type { Project } from '../project/model';
import { citationsIn } from './cites';
import type { Formatted, Run } from './engine';
import type { Item } from './model';
import { loadStyle, STYLES, type StyleId, type StyleKind } from './styles';

/**
 * The article as a citation style wants it printed: citations worded, those of a note style in footnotes, and the list in the
 * order and the words of the style. This is a copy for the page. What the editor sees and saves keeps its structure.
 */
export interface Styled {
  article: Article;
  /** What each citation shows, by `citeKey`, for labels in the editors. */
  labels: ReadonlyMap<string, string>;
  kind: StyleKind;
  /** How the list is marked, as `references.label` of a master says it. */
  label: 'brackets' | 'points';
}
type Cite = Extract<Inline, { cite: string[] }>;
export const citeKey = ({ cite, details, mode }: Pick<Cite, 'cite'> & Partial<Pick<Cite, 'details' | 'mode'>>) => JSON.stringify([cite, details ?? null, mode ?? null]);

/** Begins the id of a footnote that only a citation made. */
export const CITE_NOTE = 'cite-note-';

/** Null where the article's own wording of the list and the plain forms of the master apply. */
export function styleOf({ master }: Pick<Project, 'master'>): StyleId | { xml: string; kind: StyleKind } | null {
  const { csl } = master.style.references;
  if (csl !== 'custom') return csl;
  return master.journal.customStyle;
}

let last: { key: string; formatted: Formatted } | null = null;

export async function applyStyle(project: Pick<Project, 'article' | 'master'>): Promise<Styled | null> {
  const style = styleOf(project);
  const { article } = project;
  if (!style || !article.references.length) return null;
  const found = citationsIn(article);
  // Nothing else of the article bears on the wording, and citeproc takes its time.
  const key = JSON.stringify([style, article.language, found.map((f) => [citeKey(f.cite), f.note]), article.references]);
  if (last?.key !== key) {
    const [{ format }, loaded] = await Promise.all([import('./engine'), loadStyle(style, article.language)]);
    last = { key, formatted: format(article, loaded) };
  }
  const { citations, entries, notes } = last.formatted;
  const kind = typeof style === 'string' ? STYLES.find((s) => s.id === style)!.kind : style.kind;

  const worded = new Map(found.map(({ cite, note }, i) => [cite, { runs: citations.get(`c${i}`), inNote: note !== null }]));
  const labels = new Map<string, string>();
  const added: Article['notes'] = [];
  const line = (content: readonly Inline[]): Inline[] => {
    const out: Inline[] = [];
    for (const run of content) {
      const made = 'cite' in run && run.text === undefined ? worded.get(run) : undefined;
      if (!made?.runs) {
        out.push(run);
        continue;
      }
      const { cite } = run as Cite;
      labels.set(citeKey(run as Cite), inlineText(made.runs));
      const pieces = (runs: readonly Run[]): Inline[] => runs.map((r) => ({ cite, text: r.text, ...(r.marks ? { marks: r.marks } : {}) }));
      if (notes && !made.inNote) {
        const id = `${CITE_NOTE}${added.length + 1}`;
        added.push({ id, kind: 'footnote', content: pieces(closed(made.runs)) });
        raise(out);
        out.push({ note: id });
      } else {
        if (made.runs[0]?.marks?.includes('sup')) raise(out);
        out.push(...pieces(made.runs));
      }
    }
    return out;
  };
  const block = <B extends Block>(b: B): B => {
    if ('content' in b) return { ...b, content: line(b.content) };
    if (b.type === 'table') return { ...b, caption: line(b.caption), notes: line(b.notes), rows: b.rows.map((row) => row.map((cell) => ({ ...cell, content: line(cell.content) }))) };
    if (b.type === 'figure') return { ...b, caption: line(b.caption) };
    return b;
  };
  const byId = new Map(article.references.map((r) => [r.id, r]));
  const listed = new Set(entries.map((e) => e.id));
  const styled: Article = {
    ...article,
    title: line(article.title),
    subtitle: line(article.subtitle),
    abstract: article.abstract.map(block),
    translations: article.translations.map((t) => ({ ...t, title: line(t.title), abstract: t.abstract.map(block) })),
    body: article.body.map(block),
    statements: article.statements.map((s) => ({ ...s, content: s.content.map(block) })),
    notes: article.notes.map((n) => ({ ...n, content: line(n.content) })),
    references: [
      ...entries.map(({ id, runs }): Reference => (runs.length ? { id, content: runs.map(asInline) } : byId.get(id)!)),
      // A style without a list, or an entry it leaves out, loses nothing.
      ...article.references.filter((r) => !listed.has(r.id)),
    ],
  };
  styled.notes = [...styled.notes, ...added];
  return { article: styled, labels, kind, label: entries.some((e) => e.marker.startsWith('[')) ? 'brackets' : 'points' };
}

const asInline = ({ text, marks, href }: Run): Inline => ({ text, ...(marks ? { marks } : {}), ...(href ? { href } : {}) });

/** A raised number or note mark stands right at the word before it. */
function raise(out: Inline[]) {
  const before = out.at(-1);
  if (before && 'text' in before && before.text !== undefined && !('cite' in before) && !('xref' in before) && / $/.test(before.text)) {
    const text = before.text.slice(0, -1);
    if (text) out[out.length - 1] = { ...before, text };
    else out.pop();
  }
}

/** Notes are sentences. */
function closed(runs: readonly Run[]): Run[] {
  const end = runs.at(-1);
  return !end || /[.。!?！？]$/.test(end.text) ? [...runs] : [...runs, { text: '.' }];
}

/** The project to set: with the styled article, and with the list marked as the style asks. */
export async function forPage(project: Project): Promise<{ project: Project; styled: Styled | null }> {
  const styled = await applyStyle(project);
  if (!styled) return { project, styled };
  const { master } = project;
  const references = { ...master.style.references, numbering: styled.kind === 'numeric' ? ('brackets' as const) : ('none' as const), marks: 'brackets' as const, label: styled.label };
  return { project: { ...project, article: styled.article, master: { ...master, style: { ...master.style, references } } }, styled };
}

/** Words one work, for an entry that an article without a citation style will print. */
export async function wordItem(item: Item, style: StyleId | { xml: string }, language: Article['language']): Promise<Inline[]> {
  const [{ format }, loaded] = await Promise.all([import('./engine'), loadStyle(style, language)]);
  const [entry] = format({ ...emptyArticle(language), references: [{ id: 'one', content: [], item }] }, loaded).entries;
  return entry?.runs.map(asInline) ?? [];
}

/** Sets a made-up entry, so that a style file that cannot work is refused when it is chosen and not when an article is printed. */
export async function tryStyle(xml: string): Promise<void> {
  const [{ format }, loaded] = await Promise.all([import('./engine'), loadStyle({ xml }, 'en')]);
  format({ ...emptyArticle('en'), references: [{ id: 'one', content: [], item: { type: 'book', title: 'Title', author: [{ family: 'Family', given: 'Given' }], issued: { 'date-parts': [[2000]] } } }] }, loaded);
}
