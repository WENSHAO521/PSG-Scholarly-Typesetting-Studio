import { baseKeymap, chainCommands, setBlockType, splitBlockAs } from 'prosemirror-commands';
import { keymap } from 'prosemirror-keymap';
import type { Node } from 'prosemirror-model';
import { NodeSelection, Plugin, TextSelection, type Command, type EditorState } from 'prosemirror-state';
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view';
import { newId } from '../document/model';
import { listMarkers } from '../document/numbering';
import { indent, insertBreak, setBlock, toggle } from './commands';
import { toBlocks } from './convert';
import type { Labels } from './labels';
import { schema } from './schema';

/** Every block needs its own id. Splitting or pasting copies ids, so the later copy gets a new one. */
export const identity = new Plugin({
  appendTransaction(transactions, _before, state) {
    if (!transactions.some((t) => t.docChanged)) return null;
    const seen = new Set<unknown>();
    const { tr } = state;
    state.doc.forEach((node, pos) => {
      if (node.attrs.id && !seen.has(node.attrs.id)) seen.add(node.attrs.id);
      else tr.setNodeAttribute(pos, 'id', newId());
    });
    return tr.docChanged ? tr : null;
  },
});

/** Shows what depends on the whole article: labels of mentions, list numbers, heading numbers. */
export function decorate(labels: () => Labels, numbered: () => boolean, placeholder: () => string): Plugin {
  const build = (doc: Node) => {
    const { mention, numbering } = labels();
    const all: Decoration[] = [];
    const isBlocks = doc.type.name === 'doc';
    const markers = isBlocks && doc.children.some((n) => n.type.name === 'listItem') ? listMarkers(toBlocks(doc)) : null;
    doc.descendants((node, pos) => {
      if (['note', 'cite', 'xref', 'math'].includes(node.type.name)) all.push(Decoration.node(pos, pos + node.nodeSize, { 'data-label': mention(node) }));
      else if (node.type.name === 'listItem') all.push(Decoration.node(pos, pos + node.nodeSize, { 'data-marker': markers?.get(node.attrs.id as string) ?? '•' }));
      else if (node.type.name === 'heading' && numbered()) {
        const number = numbering.headings.get(node.attrs.id as string);
        if (number) all.push(Decoration.node(pos, pos + node.nodeSize, { 'data-number': number }));
      }
      return !node.isTextblock || node.childCount > 0;
    });
    const only = isBlocks ? (doc.childCount === 1 ? doc.firstChild : null) : doc;
    const text = placeholder();
    if (text && only?.inlineContent && !only.content.size && isBlocks) all.push(Decoration.node(0, only.nodeSize, { class: 'is-empty', 'data-placeholder': text }));
    return DecorationSet.create(doc, all);
  };
  const plugin: Plugin<DecorationSet> = new Plugin<DecorationSet>({
    state: {
      init: (_, state) => build(state.doc),
      apply: (tr, old) => (tr.docChanged || tr.getMeta('labels') ? build(tr.doc) : old),
    },
    props: { decorations: (state) => plugin.getState(state) },
  });
  return plugin;
}

/** Enter at the end of a heading or quote starts a plain paragraph; in an empty list item it ends the list. */
const enter: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const { parent } = $from;
  const name = parent.type.name;
  if (!empty || name === 'paragraph' || !$from.depth) return false;
  if (parent.content.size === 0) {
    if (name === 'listItem' && (parent.attrs.level as number) > 1) return indent(-1)(state, dispatch);
    return setBlockType(schema.nodes.paragraph!, { id: parent.attrs.id as string })(state, dispatch);
  }
  // The next item is of the same kind; only the first keeps a number set by hand.
  if (name === 'listItem') return splitBlockAs((node) => ({ type: node.type, attrs: { ...node.attrs, start: null } }))(state, dispatch);
  if ($from.parentOffset < parent.content.size) return false;
  if (dispatch) {
    const pos = $from.after();
    const tr = state.tr.insert(pos, schema.node('paragraph', { id: newId() }));
    dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView());
  }
  return true;
};

/** Backspace at the start of a list item, heading or quote first makes it a paragraph. */
const backspace: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset > 0 || !$from.depth || $from.parent.type.name === 'paragraph') return false;
  if ($from.parent.type.name === 'listItem' && ($from.parent.attrs.level as number) > 1) return indent(-1)(state, dispatch);
  return setBlockType(schema.nodes.paragraph!, { id: $from.parent.attrs.id as string })(state, dispatch);
};

const marks = { 'Mod-b': toggle('bold'), 'Mod-i': toggle('italic'), 'Mod-u': toggle('underline'), 'Mod-.': toggle('sup'), 'Mod-,': toggle('sub') };

/** `open` answers Enter or a double click on a mention, or on a figure, table or equation. */
export type OpenNode = (node: Node, pos: number, view: EditorView) => boolean;

const openSelected =
  (open: OpenNode): Command =>
  (state, _dispatch, view) =>
    state.selection instanceof NodeSelection && view ? open(state.selection.node, state.selection.from, view) : false;

export const blockKeys = (open: OpenNode): Plugin[] => [
  keymap({
    ...marks,
    'Mod-Alt-0': setBlock('paragraph'),
    'Mod-Alt-1': setBlock('heading1'),
    'Mod-Alt-2': setBlock('heading2'),
    'Mod-Alt-3': setBlock('heading3'),
    'Mod-Alt-4': setBlock('quote'),
    Enter: chainCommands(openSelected(open), enter),
    Backspace: backspace,
    Tab: indent(1),
    'Shift-Tab': indent(-1),
    'Shift-Enter': insertBreak,
  }),
  keymap(baseKeymap),
];

/** Fields of one line: Enter goes on to the next field unless `breaks` allows more lines. */
export const lineKeys = (open: OpenNode, breaks: boolean): Plugin[] => [
  keymap({ ...marks, Enter: chainCommands(openSelected(open), breaks ? insertBreak : () => true), 'Shift-Enter': breaks ? insertBreak : () => true }),
  keymap(baseKeymap),
];

export const openOnDoubleClick = (open: OpenNode) => new Plugin({ props: { handleDoubleClickOn: (view, _pos, node, nodePos) => open(node, nodePos, view) } });

/** Pasting blocks into a field of one line joins them with spaces. */
export const pasteAsLine = new Plugin({
  props: {
    transformPasted: (slice, view) => {
      if (view.state.doc.type.name !== 'line') return slice;
      const parts: Node[] = [];
      slice.content.forEach((node) => {
        if (node.isInline) parts.push(node);
        else if (node.isTextblock) {
          if (parts.length) parts.push(schema.text(' '));
          node.forEach((child) => parts.push(child));
        }
      });
      return new (slice.constructor as typeof import('prosemirror-model').Slice)(schema.node('line', null, parts).content, 0, 0);
    },
  },
});

/** Replaces only what differs, so the caret stays where it is when an outside change touches another place. */
export function replaceDifference(state: EditorState, next: Node) {
  const { tr, doc } = state;
  const start = doc.content.findDiffStart(next.content);
  if (start === null) return tr;
  const end = doc.content.findDiffEnd(next.content)!;
  const shift = Math.max(0, start - Math.min(end.a, end.b));
  return tr.replace(start, end.a + shift, next.slice(start, end.b + shift));
}
