import { create } from 'zustand';
import type { ArticleLanguage } from '../document/model';
import { isBlank, ManuscriptError, type Manuscript, type ManuscriptProblem } from '../docx/manuscript';
import { openDocx } from '../docx/open';
import { buildArticle, type Built } from '../import/build';
import { recognise, type Assignment, type Role } from '../import/recognise';
import type { JournalMaster } from '../master/model';
import { DOCX_TYPE, MAX_DOCX_BYTES, sha256, type Resource } from '../resources/resource';
import { loadResource, saveResources } from '../storage/db';
import { newProject } from './session';
import { useEditor } from './store';

/** The import of a manuscript, from the chosen file to the new project. Nothing is stored before the user creates the project. */

export type Import =
  | { stage: 'choose' }
  | { stage: 'reading'; fileName: string; abort: AbortController }
  | { stage: 'failed'; fileName: string; problem: ManuscriptProblem }
  | Review;

export interface Review {
  stage: 'review';
  fileName: string;
  original: Resource;
  images: Resource[];
  manuscript: Manuscript;
  proposed: Assignment[];
  assignments: Assignment[];
  language: ArticleLanguage;
  built: Built;
}

export const useImport = create<{ current: Import | null }>(() => ({ current: null }));
const set = (current: Import | null) => useImport.setState({ current });

export const chooseManuscript = () => set({ stage: 'choose' });

export function cancelImport() {
  const { current } = useImport.getState();
  if (current?.stage === 'reading') current.abort.abort();
  set(null);
}

export async function startImport(file: File): Promise<void> {
  cancelImport();
  const abort = new AbortController();
  set({ stage: 'reading', fileName: file.name, abort });
  try {
    if (file.size > MAX_DOCX_BYTES) throw new ManuscriptError('too-large', `${file.size} bytes`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const { manuscript, images } = await openDocx(bytes, abort.signal);
    const { language, assignments } = recognise(manuscript);
    const original: Resource = { id: await sha256(bytes), type: DOCX_TYPE, bytes };
    if (abort.signal.aborted) return;
    set({ stage: 'review', fileName: file.name, original, images, manuscript, proposed: assignments, assignments, language, built: buildArticle(manuscript, assignments, language) });
  } catch (error) {
    if (abort.signal.aborted) return;
    console.warn('Manuscript not read', error);
    set({ stage: 'failed', fileName: file.name, problem: error instanceof ManuscriptError ? error.problem : 'damaged' });
  }
}

const update = (change: (review: Review) => Pick<Review, 'assignments' | 'language'>) => {
  const { current } = useImport.getState();
  if (current?.stage !== 'review') return;
  const next = change(current);
  set({ ...current, ...next, built: buildArticle(current.manuscript, next.assignments, next.language) });
};

/** The user's own decision about blocks `from` to `to`. */
export const assignRole = (from: number, to: number, role: Role) => update(({ assignments, language }) => ({ language, assignments: assignments.map((a, i) => (i >= Math.min(from, to) && i <= Math.max(from, to) ? { role, confidence: 'sure' } : a)) }));
export const setImportLanguage = (language: ArticleLanguage) => update(({ assignments }) => ({ assignments, language }));

/** Creates the project. The manuscript itself goes with it, unchanged. */
export async function finishImport(name: string, master: JournalMaster): Promise<boolean> {
  const { current } = useImport.getState();
  if (current?.stage !== 'review') return false;
  const { built, original, images, assignments, manuscript } = current;
  await saveResources([original, ...images]);
  const design = structuredClone(master);
  if (built.numberHeadings !== null) design.style.headings.numbering = built.numberHeadings ? 'decimal' : 'none';
  if (built.article.references.length) design.style.references.numbering = built.numberReferences ? 'brackets' : 'none';
  const stored = await newProject({
    name,
    language: built.article.language,
    master: design,
    article: built.article,
    origin: {
      resource: original.id,
      fileName: current.fileName,
      importedAt: Date.now(),
      sources: built.sources,
      leftOut: assignments.flatMap((a, i) => (a.role === 'left-out' && !isBlank(manuscript.blocks[i]!) ? [i] : [])),
      unconfirmed: built.found,
    },
  });
  if (stored) set(null);
  return stored;
}

export const confirmPart = (...parts: string[]) => useEditor.getState().edit(`confirm.${parts.join()}.${Date.now()}`, ({ origin }) => {
  if (origin) origin.unconfirmed = origin.unconfirmed.filter((p) => !parts.includes(p));
});

// -------------------------------------------------- comparing with the original

/** The last manuscript read for comparison. Reading it again takes a moment, keeping several takes memory. */
let shown: { id: string; manuscript: Promise<{ manuscript: Manuscript; images: Resource[] }> } | null = null;

export function readOriginal(id: string): Promise<{ manuscript: Manuscript; images: Resource[] }> {
  if (shown?.id !== id) {
    const reading = loadResource(id).then((original) => {
      if (!original) throw new Error(`Missing manuscript ${id}`);
      return openDocx(original.bytes);
    });
    shown = { id, manuscript: reading };
    reading.catch(() => {
      if (shown?.id === id) shown = null;
    });
  }
  return shown.manuscript;
}
