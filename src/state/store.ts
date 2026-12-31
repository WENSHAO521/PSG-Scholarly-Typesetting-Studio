import { produce, setAutoFreeze } from 'immer';
import { create } from 'zustand';
import { samePart, type ArticlePart } from '../document/model';
import type { Project } from '../project/model';

/**
 * The open project with one undo history for text and layout alike.
 * Adapted from PSG Book Cover Studio, src/ui/store.ts (AGPL-3.0-only, © 2026 Panorama Scholarly Group Limited).
 */

// Versions share structure; freezing long articles on every keystroke would cost time for nothing.
setAutoFreeze(false);

const HISTORY_LIMIT = 200;
/** Consecutive edits of the same field within this time undo as one step. */
const COALESCE_MS = 800;

export type SaveState = 'saved' | 'saving' | 'error';

interface EditorState {
  project: Project | null;
  past: Project[];
  future: Project[];
  lastKey: string | null;
  lastAt: number;
  saveState: SaveState;
  selection: ArticlePart;
  open: (project: Project) => void;
  close: () => void;
  edit: (key: string, recipe: (draft: Project) => void) => void;
  /** Every edit made while `run` runs undoes as one step. */
  together: (run: () => void) => void;
  undo: () => void;
  redo: () => void;
  select: (selection: ArticlePart) => void;
  setSaveState: (state: SaveState) => void;
}

let group: string | null = null;

export const useEditor = create<EditorState>((set, get) => ({
  project: null,
  past: [],
  future: [],
  lastKey: null,
  lastAt: 0,
  saveState: 'saved',
  selection: 'title',
  open: (project) => set({ project, past: [], future: [], lastKey: null, saveState: 'saved', selection: 'title' }),
  close: () => set({ project: null, past: [], future: [], lastKey: null, saveState: 'saved', selection: 'title' }),
  edit: (key, recipe) => {
    const { project, past, lastKey, lastAt } = get();
    if (!project) return;
    const changed = produce(project, recipe);
    if (changed === project) return;
    const now = Date.now();
    const name = group ?? key;
    const coalesce = name === lastKey && (group !== null || now - lastAt < COALESCE_MS);
    set({
      project: { ...changed, updatedAt: now },
      past: coalesce ? past : [...past, project].slice(-HISTORY_LIMIT),
      future: [],
      lastKey: name,
      lastAt: now,
    });
  },
  together: (run) => {
    if (group) return run();
    group = `together.${Date.now()}.${Math.random()}`;
    try {
      run();
    } finally {
      group = null;
      set({ lastKey: null });
    }
  },
  undo: () => {
    const { project, past, future } = get();
    const previous = past.at(-1);
    if (!project || !previous) return;
    set({ project: { ...previous, updatedAt: Date.now() }, past: past.slice(0, -1), future: [project, ...future], lastKey: null });
  },
  redo: () => {
    const { project, past, future } = get();
    const next = future[0];
    if (!project || !next) return;
    set({ project: { ...next, updatedAt: Date.now() }, past: [...past, project], future: future.slice(1), lastKey: null });
  },
  select: (selection) => {
    if (!samePart(get().selection, selection)) set({ selection });
  },
  setSaveState: (saveState) => {
    if (get().saveState !== saveState) set({ saveState });
  },
}));
