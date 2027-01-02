import { produce } from 'immer';
import { create } from 'zustand';
import type { ArticleLanguage } from '../document/model';
import { masterSample } from '../document/sample';
import type { BrandImage } from '../master/journal';
import type { JournalMaster, LayoutStyle } from '../master/model';
import { DEFAULT_PRESET } from '../master/presets';
import { DEFAULT_STANDARD, differences, standardStyle, templateStyle, type Template } from '../master/template';
import { createProject, type Project } from '../project/model';
import { findTemplate, loadLibrary, makeTemplate, saveGroupStandard, saveNextVersion, useLibrary } from './library';
import { alsoInUse } from './session';
import { useEditor } from './store';

/**
 * Designing a master: what is on the drawing board, with an undo history of its own.
 * The open article is untouched until the saved master is applied to it.
 */
export interface Board {
  /** Null for the group standard. */
  template: Template | null;
  name: string;
  description: string;
  style: LayoutStyle;
  logo: BrandImage | null;
  publisherLogo: BrandImage | null;
}
export type PreviewWith = 'sample' | 'article';

interface Designer {
  open: boolean;
  board: Board | null;
  /** As it was last saved. */
  saved: Board | null;
  past: Board[];
  future: Board[];
  lastKey: string | null;
  lastAt: number;
  preview: PreviewWith;
  /** The fixed element being placed. */
  chosen: string | null;
  edit: (key: string, recipe: (board: Board) => void) => void;
  undo: () => void;
  redo: () => void;
}

const LIMIT = 200;
const COALESCE_MS = 800;

export const useDesigner = create<Designer>((set, get) => ({
  open: false,
  board: null,
  saved: null,
  past: [],
  future: [],
  lastKey: null,
  lastAt: 0,
  preview: 'sample',
  chosen: null,
  edit: (key, recipe) => {
    const { board, past, lastKey, lastAt } = get();
    if (!board) return;
    const next = produce(board, recipe);
    if (next === board) return;
    const now = Date.now();
    set({ board: next, past: key === lastKey && now - lastAt < COALESCE_MS ? past : [...past, board].slice(-LIMIT), future: [], lastKey: key, lastAt: now });
  },
  undo: () => {
    const { board, past, future } = get();
    const previous = past.at(-1);
    if (board && previous) set({ board: previous, past: past.slice(0, -1), future: [board, ...future], lastKey: null });
  },
  redo: () => {
    const { board, past, future } = get();
    const next = future[0];
    if (board && next) set({ board: next, past: [...past, board], future: future.slice(1), lastKey: null });
  },
}));

alsoInUse.add(() => {
  const { board, past, future } = useDesigner.getState();
  return [board, ...past, ...future].flatMap((b) => [b?.logo, b?.publisherLogo]).flatMap((i) => (i ? [i.resource] : []));
});

const put = (board: Board) => useDesigner.setState({ board, saved: board, past: [], future: [], lastKey: null, chosen: null });

/** Puts a master on the board; null for the group standard. */
export function design(template: Template | null): void {
  const { standard } = useLibrary.getState();
  put({
    template,
    name: template?.name ?? '',
    description: template?.description ?? '',
    style: template ? templateStyle(template, standard) : standardStyle(standard),
    logo: template?.logo ?? null,
    publisherLogo: template?.publisherLogo ?? null,
  });
}

export async function openDesigner(id?: string): Promise<void> {
  // Without the library, an article's own master and the group standard would not be known yet.
  if (!useLibrary.getState().ready) await loadLibrary().catch((error: unknown) => console.error('Reading the masters failed', error));
  const project = useEditor.getState().project;
  const template = findTemplate(id ?? project?.master.id) ?? findTemplate(DEFAULT_PRESET)!;
  useDesigner.setState({ open: true, preview: project ? 'article' : 'sample' });
  design(template);
}
export const closeDesigner = () => useDesigner.setState({ open: false, board: null, saved: null, past: [], future: [], chosen: null });

export const isDirty = ({ board, saved }: Pick<Designer, 'board' | 'saved'>) => board !== null && saved !== null && board !== saved && JSON.stringify({ ...board, template: null }) !== JSON.stringify({ ...saved, template: null });

/** What the level below the board prescribes, for everything that can be taken back. */
export const boardBase = (board: Board): LayoutStyle => standardStyle(board.template ? useLibrary.getState().standard : DEFAULT_STANDARD);

/** Built-in masters are never changed: what was designed on one becomes a master of its own. */
export async function saveBoard(asNew?: string): Promise<Template | null> {
  const { board } = useDesigner.getState();
  if (!board) return null;
  if (!board.template) {
    await saveGroupStandard(board.style);
    design(null);
    return null;
  }
  const content = { description: board.description, overrides: differences(standardStyle(useLibrary.getState().standard), board.style), logo: board.logo, publisherLogo: board.publisherLogo };
  const own = useLibrary.getState().templates.some((m) => m.id === board.template!.id);
  const made = asNew === undefined && own ? { ...board.template, ...content, name: board.name.trim() || board.template.name } : makeTemplate(asNew?.trim() || board.name.trim() || board.template.name, { ...content, id: board.template.id });
  // A new master starts at version 1, and saving it again counts on from there.
  const saved = await saveNextVersion(made.version === 1 && made !== board.template && !(asNew === undefined && own) ? { ...made, version: 0 } : made);
  design(saved);
  return saved;
}

let sample: { language: ArticleLanguage; project: Project } | null = null;

/** What the pages show while a master is designed: the open article or a complete sample, set with the master on the board. */
export function previewProject(board: Board, preview: PreviewWith, article: Project | null, language: ArticleLanguage): Project {
  const from = article?.master;
  const master: JournalMaster = {
    id: board.template?.id ?? 'standard',
    name: board.name || 'PSG Global Standard',
    version: 1,
    standard: 1,
    journal: from?.journal.title.trim() ? { ...from.journal, brand: { accent: null, body: null, heading: null }, citations: null, citationStyle: null, customStyle: null } : masterSample(language).journal,
    style: board.style,
    inherited: board.style,
    logo: board.logo ?? from?.logo ?? null,
    publisherLogo: board.publisherLogo ?? from?.publisherLogo ?? null,
  };
  if (preview === 'article' && article) return { ...article, id: `${article.id}:design`, master };
  if (sample?.language !== language) sample = { language, project: createProject({ name: '', language, master, article: masterSample(language).article }) };
  return { ...sample.project, master };
}
