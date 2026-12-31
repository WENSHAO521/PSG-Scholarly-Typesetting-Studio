import { toggleMark } from 'prosemirror-commands';
import { NodeSelection, Selection, type Command, type EditorState } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { create } from 'zustand';
import { newId, SAFE_LINK, type Block, type Inline, type ListMarker, type Mark } from '../document/model';
import { toInlineNodes, toNode } from './convert';
import { schema } from './schema';

/** Formatting and inserting, shared by the menu, the toolbar and the keyboard. */

export const BLOCK_KINDS = ['paragraph', 'heading1', 'heading2', 'heading3', 'heading4', 'heading5', 'heading6', 'quote', 'bullets', 'numbers'] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

export const setBlock = (kind: BlockKind): Command => {
  const level = kind.startsWith('heading') ? Number(kind.at(-1)) : null;
  const marker: ListMarker | null = kind === 'bullets' ? 'bullet' : kind === 'numbers' ? 'decimal' : null;
  const type = schema.nodes[level ? 'heading' : marker ? 'listItem' : kind]!;
  return (state, dispatch) => {
    if (state.doc.type.name !== 'doc' || state.selection instanceof NodeSelection) return false;
    const { from, to } = state.selection;
    // Keeping the id keeps the block selected in the structure panel when only its kind changes.
    const attrs = ({ attrs: old }: { attrs: Record<string, unknown> }) => ({ id: old.id, ...(level && { level, unnumbered: old.unnumbered ?? false, appendix: level === 1 && (old.appendix ?? false) }), ...(marker && { marker, level: old.marker ? old.level : 1 }) });
    dispatch?.(state.tr.setBlockType(from, to, type, (node) => attrs(node)).scrollIntoView());
    return true;
  };
};

/** Changes attributes of every block the selection touches, as long as it is of the given type. */
const changeAttributes =
  (name: string, change: (attrs: Record<string, unknown>) => Record<string, unknown> | null): Command =>
  (state, dispatch) => {
    if (state.doc.type.name !== 'doc') return false;
    const { tr } = state;
    state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
      const next = node.type.name === name ? change(node.attrs) : null;
      if (next) tr.setNodeMarkup(pos, null, { ...node.attrs, ...next });
      return false;
    });
    if (!tr.docChanged) return false;
    dispatch?.(tr.scrollIntoView());
    return true;
  };

export const indent = (by: 1 | -1) =>
  changeAttributes('listItem', ({ level }) => {
    const next = (level as number) + by;
    return next >= 1 && next <= 9 ? { level: next } : null;
  });
export const setMarker = (marker: ListMarker) => changeAttributes('listItem', () => ({ marker }));
export const setNumbered = (numbered: boolean) => changeAttributes('heading', () => ({ unnumbered: !numbered }));
export const setAppendix = (appendix: boolean) => changeAttributes('heading', ({ level }) => (level === 1 ? { appendix } : null));

export const toggle = (mark: Mark): Command => toggleMark(schema.marks[mark]!);

export const insertBreak: Command = (state, dispatch) => {
  dispatch?.(state.tr.replaceSelectionWith(schema.node('break')).scrollIntoView());
  return true;
};

/** Puts inline content in place of the selection, with the caret after it. */
export const insertInline = (...content: Inline[]): Command => (state, dispatch) => {
  const { $from } = state.selection;
  const nodes = toInlineNodes(content);
  if (!$from.parent.inlineContent && !(state.selection instanceof NodeSelection && state.selection.node.isInline)) return false;
  dispatch?.(state.tr.replaceWith(state.selection.from, state.selection.to, nodes).scrollIntoView());
  return true;
};

/** Puts a block after the one the caret is in, or in place of an empty paragraph, and selects it. */
export const insertBlock = (block: Block): Command => (state, dispatch) => {
  if (state.doc.type.name !== 'doc') return false;
  const { $from } = state.selection;
  const index = $from.index(0);
  const current = state.doc.child(index);
  const start = $from.posAtIndex(index, 0);
  const empty = current.type.name === 'paragraph' && current.content.size === 0;
  const { tr } = state;
  const at = empty ? start : start + current.nodeSize;
  tr.replaceWith(at, empty ? start + current.nodeSize : at, toNode(block));
  // The text goes on after a figure, table or equation.
  if (at + 1 >= tr.doc.content.size) tr.insert(tr.doc.content.size, schema.node('paragraph', { id: newId() }));
  tr.setSelection(NodeSelection.create(tr.doc, at));
  dispatch?.(tr.scrollIntoView());
  return true;
};

export const linkAt = (state: EditorState): string => {
  const { from, $from, to, empty } = state.selection;
  const type = schema.marks.link!;
  if (empty) return (type.isInSet($from.marks())?.attrs.href as string) ?? '';
  let href = '';
  state.doc.nodesBetween(from, to, (node) => {
    href ||= (type.isInSet(node.marks)?.attrs.href as string) ?? '';
  });
  return href;
};

/** Links the selected text, or the whole link the caret is in; an empty address takes the link away. */
export const setLink = (href: string): Command => (state, dispatch) => {
  const type = schema.marks.link!;
  if (href && !SAFE_LINK.test(href)) return false;
  let { from, to } = state.selection;
  const { tr } = state;
  if (from === to) {
    const old = type.isInSet(state.selection.$from.marks());
    if (old) {
      const { parent } = state.selection.$from;
      const start = state.selection.$from.start();
      parent.forEach((node, offset) => {
        if (!old.isInSet(node.marks)) return;
        if (start + offset <= state.selection.from && start + offset + node.nodeSize >= state.selection.from) [from, to] = [start + offset, start + offset + node.nodeSize];
      });
    } else if (href) {
      tr.insertText(href, from);
      to = from + href.length;
    }
  }
  tr.removeMark(from, to, type);
  if (href) tr.addMark(from, to, type.create({ href }));
  if (!tr.docChanged) return false;
  dispatch?.(tr.scrollIntoView());
  return true;
};

/** The editor that formatting acts on: the one with the caret, or the last one that had it. */
interface ActiveEditor {
  view: EditorView | null;
  /** Null in fields that have no paragraphs. */
  kind: BlockKind | null;
  marks: Mark[];
  list: ListMarker | null;
  heading: { numbered: boolean; appendix: boolean | null } | null;
}
const NONE: ActiveEditor = { view: null, kind: null, marks: [], list: null, heading: null };
export const useActiveEditor = create<ActiveEditor>(() => NONE);

export function describe(state: EditorState): Omit<ActiveEditor, 'view'> {
  const { $from, from, to, empty } = state.selection;
  const active = (Object.keys(schema.marks) as Mark[]).filter((name) => {
    if ((name as string) === 'link') return false;
    const type = schema.marks[name]!;
    return empty ? !!type.isInSet(state.storedMarks ?? $from.marks()) : state.doc.rangeHasMark(from, to, type);
  });
  const node = $from.depth ? $from.node(1) : null;
  if (!node || state.selection instanceof NodeSelection) return { kind: null, marks: active, list: null, heading: null };
  const attrs = node.attrs as { level: number; marker: ListMarker; unnumbered: boolean; appendix: boolean };
  const name = node.type.name;
  const kind = name === 'heading' ? (`heading${attrs.level}` as BlockKind) : name === 'listItem' ? (attrs.marker === 'bullet' ? 'bullets' : 'numbers') : name === 'quote' ? 'quote' : 'paragraph';
  return { kind, marks: active, list: name === 'listItem' ? attrs.marker : null, heading: name === 'heading' ? { numbered: !attrs.unnumbered, appendix: attrs.level === 1 ? attrs.appendix : null } : null };
}

export const activate = (view: EditorView) => useActiveEditor.setState({ view, ...describe(view.state) });
export function deactivate(view: EditorView) {
  if (useActiveEditor.getState().view === view) useActiveEditor.setState(NONE);
}

export function run(command: Command): boolean {
  const { view } = useActiveEditor.getState();
  if (!view) return false;
  const done = command(view.state, view.dispatch, view);
  view.focus();
  return done;
}

/** Selects a node by position, for replacing it. */
export const selectNode = (pos: number): Command => (state, dispatch) => {
  dispatch?.(state.tr.setSelection(NodeSelection.create(state.doc, pos)));
  return true;
};
export const caretAtEnd: Command = (state, dispatch) => {
  dispatch?.(state.tr.setSelection(Selection.atEnd(state.doc)));
  return true;
};
