import { create } from 'zustand';
import type { CITE_MODES, CiteDetail } from '../citation/model';
import type { Project } from '../project/model';
import type { OpenedFile } from '../project/file';
import type { FontId } from '../master/model';
import type { OpenedMaster } from './masters';

/** What is open on top of the workspace: one dialog at a time, above the table editor if that is open, and one passing notice. */
export type Dialog =
  /** `master` is chosen already when the article starts from the library. */
  | { kind: 'new'; master?: string }
  | { kind: 'library' }
  | { kind: 'open' }
  | { kind: 'about' }
  | { kind: 'shortcuts' }
  | { kind: 'versions' }
  | { kind: 'pdf' }
  /** `title` names the setting a chosen font goes to. */
  | { kind: 'fonts'; title: string; chosen: FontId; choose: (font: FontId) => void }
  | { kind: 'journals'; id: string | null }
  | { kind: 'master-versions'; id: string }
  | { kind: 'import-master'; opened: OpenedMaster }
  /** `at` is the position of the mention being changed, null for a new one. */
  | { kind: 'cite'; at: number | null; ids: string[]; text: string; details?: Record<string, CiteDetail>; mode?: (typeof CITE_MODES)[number] }
  /** The data of a reference; null for a new one. */
  | { kind: 'reference'; id: string | null }
  | { kind: 'references-in' }
  | { kind: 'references-out' }
  | { kind: 'xref'; at: number | null; id: string; text: string; part?: string | undefined }
  | { kind: 'table-in'; id: string }
  | { kind: 'formula'; at: number | null; tex: string }
  | { kind: 'link'; href: string }
  | { kind: 'conflict'; file: OpenedFile; local: Project }
  | { kind: 'error'; message: string; untouched: boolean };

interface UiState {
  dialog: Dialog | null;
  /** The table being edited. It stays open beneath a dialog that changes something in one of its cells. */
  table: string | null;
  notice: string | null;
  editTable: (id: string | null) => void;
  show: (dialog: Dialog | null) => void;
  notify: (notice: string | null) => void;
}

export const useUi = create<UiState>((set) => ({
  dialog: null,
  table: null,
  notice: null,
  editTable: (table) => set({ table }),
  show: (dialog) => set({ dialog }),
  notify: (notice) => set({ notice }),
}));

