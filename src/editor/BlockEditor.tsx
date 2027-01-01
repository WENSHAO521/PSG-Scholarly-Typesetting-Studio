import type { Node } from 'prosemirror-model';
import { EditorState, NodeSelection, TextSelection } from 'prosemirror-state';
import { EditorView, type NodeView } from 'prosemirror-view';
import { useEffect, useRef } from 'react';
import type { ArticleLanguage, Block } from '../document/model';
import { activate, deactivate } from './commands';
import { toBlocks, toDoc } from './convert';
import type { Labels } from './labels';
import { blockKeys, decorate, identity, openOnDoubleClick, pasteAsLine, replaceDifference, type OpenNode } from './plugins';

interface Props {
  blocks: Block[];
  language: ArticleLanguage;
  label: string;
  placeholder: string;
  labels: Labels;
  /** Changes when labels may read differently. */
  labelsKey: string;
  numbered: boolean;
  /** One line that stands for a figure, table or equation. */
  describeObject: (block: Block) => string;
  onChange: (blocks: Block[]) => void;
  onOpen: OpenNode;
  /** Only for the body: the selected block, and the one the caret moves to. */
  selected?: string | null;
  onSelect?: (id: string) => void;
}

/** The editor for text made of blocks: the body, an abstract or a statement. */
export function BlockEditor(props: Props) {
  const { blocks, language, label, labelsKey, numbered, selected } = props;
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  /** What this editor last sent or received; anything else arriving is an outside change such as undo. */
  const known = useRef(blocks);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    const open: OpenNode = (...args) => latest.current.onOpen(...args);
    const editor: EditorView = new EditorView(host.current!, {
      state: EditorState.create({
        doc: toDoc(known.current),
        // There is no history plugin: the project store owns undo, so text and layout share one history.
        plugins: [
          ...blockKeys(open),
          identity,
          pasteAsLine,
          openOnDoubleClick(open),
          decorate(
            () => latest.current.labels,
            () => latest.current.numbered,
            () => latest.current.placeholder,
          ),
        ],
      }),
      nodeViews: { object: (node) => objectView(node, (block) => latest.current.describeObject(block)) },
      handleDOMEvents: {
        focus: () => {
          activate(editor);
        },
      },
      dispatchTransaction(transaction) {
        const { state, transactions } = editor.state.applyTransaction(transaction);
        editor.updateState(state);
        if (editor.hasFocus()) activate(editor);
        if (transactions.some((t) => t.getMeta('outside') || t.getMeta('labels'))) return;
        if (transactions.some((t) => t.docChanged)) {
          known.current = toBlocks(state.doc);
          latest.current.onChange(known.current);
        }
        if (editor.hasFocus() || transactions.some((t) => t.docChanged)) latest.current.onSelect?.(String(state.doc.child(state.selection.$from.index(0)).attrs.id));
      },
    });
    view.current = editor;
    // The body is ready for the toolbar at once; other editors once they are clicked.
    if (latest.current.onSelect) activate(editor);
    return () => {
      deactivate(editor);
      view.current = null;
      editor.destroy();
    };
  }, []);

  useEffect(() => {
    const editor = view.current;
    if (!editor || blocks === known.current) return;
    known.current = blocks;
    editor.dispatch(replaceDifference(editor.state, toDoc(blocks)).setMeta('outside', true));
  }, [blocks]);

  useEffect(() => {
    const editor = view.current;
    editor?.dispatch(editor.state.tr.setMeta('labels', true));
  }, [labelsKey, numbered]);

  useEffect(() => {
    view.current?.setProps({ attributes: { class: 'body-text', lang: language, role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, spellcheck: 'false' } });
  }, [language, label]);

  // Selecting a block elsewhere brings the caret to it.
  useEffect(() => {
    const editor = view.current;
    if (!editor || !selected) return;
    const { doc, selection } = editor.state;
    if (doc.child(Math.min(selection.$from.index(0), doc.childCount - 1)).attrs.id === selected) return;
    let pos = -1;
    doc.forEach((node, at) => {
      if (node.attrs.id === selected) pos = at;
    });
    if (pos < 0) return;
    const next = doc.nodeAt(pos)!.isTextblock ? TextSelection.create(doc, pos + 1) : NodeSelection.create(doc, pos);
    editor.dispatch(editor.state.tr.setSelection(next).setMeta('outside', true));
    if (editor.hasFocus()) activate(editor);
    const dom = editor.nodeDOM(pos);
    if (dom instanceof HTMLElement) dom.scrollIntoView({ block: 'start' });
  }, [selected]);

  return <div className="body-editor" ref={host} />;
}

/** Figures, tables and equations as one line each; the form beside the editor holds their content. */
function objectView(node: Node, describe: (block: Block) => string): NodeView {
  const dom = document.createElement('div');
  const show = (current: Node) => {
    const block = JSON.parse(current.attrs.block as string) as Block;
    dom.className = `object is-${block.type}`;
    dom.textContent = describe(block);
  };
  show(node);
  return {
    dom,
    update: (next) => {
      if (next.type !== node.type) return false;
      show(next);
      return true;
    },
  };
}
