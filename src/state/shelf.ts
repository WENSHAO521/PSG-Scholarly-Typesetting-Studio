import { create } from 'zustand';
import { currentId } from '../master/presets';
import { useEditor } from './store';

/** Which masters someone marked, and which they worked with last. A preference of this browser, never part of a project. */
const KEY = 'psgsts.masters';
const RECENT = 8;

interface Shelf {
  favourites: string[];
  /** Newest first. */
  recent: string[];
  mark: (id: string, on: boolean) => void;
  use: (id: string) => void;
}

const list = (value: unknown) => (Array.isArray(value) ? [...new Set(value.filter((v): v is string => typeof v === 'string').map(currentId))] : []);
function load(): Pick<Shelf, 'favourites' | 'recent'> {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { favourites?: unknown; recent?: unknown } | null;
    return { favourites: list(saved?.favourites), recent: list(saved?.recent).slice(0, RECENT) };
  } catch {
    return { favourites: [], recent: [] };
  }
}

export const useShelf = create<Shelf>((set) => ({
  ...load(),
  mark: (id, on) => set(({ favourites }) => ({ favourites: [...favourites.filter((f) => f !== id), ...(on ? [id] : [])] })),
  use: (id) => set(({ recent }) => (recent[0] === id ? {} : { recent: [id, ...recent.filter((r) => r !== id)].slice(0, RECENT) })),
}));

useShelf.subscribe(({ favourites, recent }) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ favourites, recent }));
  } catch {
    // Without storage the marks last as long as the page.
  }
});

// Whatever an open article is set with counts as used.
let last: string | undefined;
useEditor.subscribe(({ project }) => {
  const id = project?.master.id;
  if (id === last) return;
  last = id;
  if (id) useShelf.getState().use(currentId(id));
});
