import { toggleMark } from 'prosemirror-commands';
import type { Command, EditorState } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { create } from 'zustand';
import type { Mark } from '../document/model';
import { schema } from './schema';

/** Formatting commands of the body editor, shared by the menu, the toolbar and the keyboard. */

export const BLOCK_KINDS = ['paragraph', 'heading1', 'heading2', 'heading3', 'quote'] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

export const setBlock = (kind: BlockKind): Command => {
  const level = kind.startsWith('heading') ? Number(kind.at(-1)) : null;
  const type = schema.nodes[level ? 'heading' : kind]!;
  return (state, dispatch) => {
    const { from, to } = state.selection;
    // Keeping the id keeps the block selected in the structure panel when only its kind changes.
    dispatch?.(state.tr.setBlockType(from, to, type, (node) => ({ id: node.attrs.id as string, ...(level ? { level } : {}) })).scrollIntoView());
    return true;
  };
};

export const toggle = (mark: Mark): Command => toggleMark(schema.marks[mark]!);

/** What the caret is in. Null while no body editor is on screen. */
interface ActiveEditor {
  view: EditorView | null;
  kind: BlockKind | null;
  marks: Mark[];
}
export const useActiveEditor = create<ActiveEditor>(() => ({ view: null, kind: null, marks: [] }));

export function describe(state: EditorState): Pick<ActiveEditor, 'kind' | 'marks'> {
  const { $from, from, to, empty } = state.selection;
  const node = $from.parent;
  const kind = node.type.name === 'heading' ? (`heading${node.attrs.level as number}` as BlockKind) : node.type.name === 'quote' ? 'quote' : 'paragraph';
  const active = (Object.keys(schema.marks) as Mark[]).filter((name) => {
    const type = schema.marks[name]!;
    return empty ? !!type.isInSet(state.storedMarks ?? $from.marks()) : state.doc.rangeHasMark(from, to, type);
  });
  return { kind, marks: active };
}

export function run(command: Command) {
  const { view } = useActiveEditor.getState();
  if (!view) return;
  command(view.state, view.dispatch, view);
  view.focus();
}
