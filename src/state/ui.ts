import { create } from 'zustand';
import type { Project } from '../project/model';
import type { OpenedFile } from '../project/file';

/** What is open on top of the workspace: one dialog at a time, and one passing notice. */
export type Dialog =
  | { kind: 'new' }
  | { kind: 'open' }
  | { kind: 'about' }
  | { kind: 'shortcuts' }
  | { kind: 'versions' }
  /** `at` is the position of the mention being changed, null for a new one. */
  | { kind: 'cite'; at: number | null; ids: string[]; text: string }
  | { kind: 'xref'; at: number | null; id: string; text: string }
  | { kind: 'formula'; at: number | null; tex: string }
  | { kind: 'link'; href: string }
  | { kind: 'table'; id: string }
  | { kind: 'conflict'; file: OpenedFile; local: Project }
  | { kind: 'error'; message: string; untouched: boolean };

interface UiState {
  dialog: Dialog | null;
  notice: string | null;
  show: (dialog: Dialog | null) => void;
  notify: (notice: string | null) => void;
}

export const useUi = create<UiState>((set) => ({
  dialog: null,
  notice: null,
  show: (dialog) => set({ dialog }),
  notify: (notice) => set({ notice }),
}));

