import { baseKeymap, chainCommands, setBlockType } from 'prosemirror-commands';
import { keymap } from 'prosemirror-keymap';
import type { Node } from 'prosemirror-model';
import { EditorState, Plugin, TextSelection } from 'prosemirror-state';
import { Decoration, DecorationSet, EditorView } from 'prosemirror-view';
import { useEffect, useRef } from 'react';
import { newId, type ArticleLanguage, type ArticlePart, type Block } from '../document/model';
import { describe, setBlock, toggle, useActiveEditor } from './commands';
import { toBody, toDoc } from './convert';
import { schema } from './schema';

/** Every block needs its own id. Splitting or pasting copies ids, so the later copy gets a new one. */
const identity = new Plugin({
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

const placeholder = (text: () => string) =>
  new Plugin({
    props: {
      decorations(state) {
        const only = state.doc.childCount === 1 ? state.doc.firstChild : null;
        if (!only || only.content.size) return null;
        return DecorationSet.create(state.doc, [Decoration.node(0, only.nodeSize, { class: 'is-empty', 'data-placeholder': text() })]);
      },
    },
  });

/** Enter at the end of a heading or quote starts a plain paragraph. */
const paragraphAfterHeading = keymap({
  Enter: (state, dispatch) => {
    const { $from, empty } = state.selection;
    if (!empty || $from.parent.type.name === 'paragraph' || $from.parentOffset < $from.parent.content.size) return false;
    if ($from.parent.content.size === 0) return setBlockType(schema.nodes.paragraph!, { id: $from.parent.attrs.id as string })(state, dispatch);
    if (dispatch) {
      const pos = $from.after();
      const tr = state.tr.insert(pos, schema.node('paragraph', { id: newId() }));
      dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView());
    }
    return true;
  },
});

const shortcuts = keymap({
  'Mod-b': toggle('bold'),
  'Mod-i': toggle('italic'),
  'Mod-.': toggle('sup'),
  'Mod-,': toggle('sub'),
  'Mod-Alt-0': setBlock('paragraph'),
  'Mod-Alt-1': setBlock('heading1'),
  'Mod-Alt-2': setBlock('heading2'),
  'Mod-Alt-3': setBlock('heading3'),
  'Mod-Alt-4': setBlock('quote'),
});

export function BodyEditor({ body, language, selection, label, placeholderText, onChange, onSelect }: { body: Block[]; language: ArticleLanguage; selection: ArticlePart; label: string; placeholderText: string; onChange: (body: Block[]) => void; onSelect: (part: ArticlePart) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  /** The body this editor last sent or received; anything else arriving is an outside change such as undo. */
  const known = useRef(body);
  const latest = useRef({ onChange, onSelect, placeholderText });
  useEffect(() => {
    latest.current = { onChange, onSelect, placeholderText };
  });

  useEffect(() => {
    const editor = new EditorView(host.current!, {
      state: EditorState.create({
        doc: toDoc(known.current),
        // There is no history plugin: the project store owns undo, so text and layout share one history.
        plugins: [shortcuts, paragraphAfterHeading, keymap({ ...baseKeymap, 'Shift-Enter': chainCommands(baseKeymap.Enter!) }), identity, placeholder(() => latest.current.placeholderText)],
      }),
      dispatchTransaction(transaction) {
        const { state, transactions } = editor.state.applyTransaction(transaction);
        editor.updateState(state);
        useActiveEditor.setState(describe(state));
        if (transactions.some((t) => t.getMeta('outside'))) return;
        if (transactions.some((t) => t.docChanged)) {
          known.current = toBody(state.doc);
          latest.current.onChange(known.current);
        }
        const { $from } = state.selection;
        if (editor.hasFocus() && $from.depth) latest.current.onSelect({ block: String($from.node(1).attrs.id) });
      },
    });
    view.current = editor;
    useActiveEditor.setState({ view: editor, ...describe(editor.state) });
    return () => {
      useActiveEditor.setState({ view: null, kind: null, marks: [] });
      view.current = null;
      editor.destroy();
    };
  }, []);

  useEffect(() => {
    const editor = view.current;
    if (!editor || body === known.current) return;
    known.current = body;
    const next = toDoc(body);
    const tr = replaceDifference(editor.state, next);
    editor.dispatch(tr.setMeta('outside', true));
  }, [body]);

  useEffect(() => {
    view.current?.setProps({ attributes: { class: 'body-text', lang: language, role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, spellcheck: 'false' } });
  }, [language, label]);

  // Selecting a block elsewhere brings the caret to it.
  useEffect(() => {
    const editor = view.current;
    if (!editor || typeof selection !== 'object') return;
    if (editor.state.selection.$from.depth && editor.state.selection.$from.node(1).attrs.id === selection.block) return;
    const pos = positionOf(editor.state.doc, selection.block);
    if (pos === null) return;
    editor.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos + 1)).setMeta('outside', true));
    const dom = editor.nodeDOM(pos);
    if (dom instanceof HTMLElement) dom.scrollIntoView({ block: 'start' });
  }, [selection]);

  return <div className="body-editor" ref={host} />;
}

function positionOf(doc: Node, id: string): number | null {
  let found: number | null = null;
  doc.forEach((node, pos) => {
    if (node.attrs.id === id) found = pos;
  });
  return found;
}

/** Replaces only what differs, so the caret stays where it is when an outside change touches another paragraph. */
function replaceDifference(state: EditorState, next: Node) {
  const { tr, doc } = state;
  const start = doc.content.findDiffStart(next.content);
  if (start === null) return tr;
  const end = doc.content.findDiffEnd(next.content)!;
  const overlap = start - Math.min(end.a, end.b);
  const shift = Math.max(0, overlap);
  return tr.replace(start, end.a + shift, next.slice(start, end.b + shift));
}
