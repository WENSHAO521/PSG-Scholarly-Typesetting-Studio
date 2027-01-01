import { EditorState, Selection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { create } from 'zustand';
import type { ArticleLanguage, Inline } from '../document/model';
import { activate, deactivate } from './commands';
import { toInlines, toLine } from './convert';
import { InlineView } from './InlineView';
import type { Labels } from './labels';
import { decorate, lineKeys, openOnDoubleClick, pasteAsLine, replaceDifference, type OpenNode } from './plugins';

interface Props {
  value: Inline[];
  language: ArticleLanguage;
  label: string;
  labels: Labels;
  labelsKey: string;
  /** Shift-Enter and Enter start a new line. */
  breaks?: boolean;
  className?: string;
  placeholder?: string;
  onChange: (value: Inline[]) => void;
  onOpen: OpenNode;
}

/** One field at a time is a live editor; the others are plain text until they are entered, so a list of 300 references costs little. */
const useLiveField = create<{ id: string | null }>(() => ({ id: null }));

/** A field with formatting, citations and formulas but no paragraphs: a title, a caption, a reference, a table cell. */
export function LineField(props: Props) {
  const id = useId();
  const live = useLiveField((s) => s.id === id);
  const point = useRef<{ left: number; top: number } | null>(null);
  useEffect(
    () => () => {
      if (useLiveField.getState().id === id) useLiveField.setState({ id: null });
    },
    [id],
  );
  const classes = `line-field${props.className ? ` ${props.className}` : ''}`;
  if (live) return <LiveLine {...props} className={classes} point={point} />;
  const empty = props.value.length === 0;
  return (
    <div
      className={classes}
      role="textbox"
      aria-label={props.label}
      tabIndex={0}
      lang={props.language}
      onPointerDown={(e) => {
        point.current = { left: e.clientX, top: e.clientY };
      }}
      onFocus={() => useLiveField.setState({ id })}
    >
      <div className={`line-text${empty ? ' is-empty' : ''}`} data-placeholder={props.placeholder}>
        {empty ? '\u200b' : ((<InlineView content={props.value} labels={props.labels} />) as ReactNode)}
      </div>
    </div>
  );
}

function LiveLine(props: Props & { point: { current: { left: number; top: number } | null } }) {
  const { value, language, label, labelsKey, className, placeholder, point } = props;
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const known = useRef(value);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });
  useEffect(() => {
    const open: OpenNode = (...args) => latest.current.onOpen(...args);
    const editor: EditorView = new EditorView(host.current!, {
      state: EditorState.create({
        doc: toLine(known.current),
        plugins: [
          ...lineKeys(open, latest.current.breaks ?? false),
          pasteAsLine,
          openOnDoubleClick(open),
          decorate(
            () => latest.current.labels,
            () => false,
            () => '',
          ),
        ],
      }),
      handleDOMEvents: { focus: () => activate(editor) },
      dispatchTransaction(transaction) {
        const { state, transactions } = editor.state.applyTransaction(transaction);
        editor.updateState(state);
        activate(editor);
        if (!transactions.some((t) => t.docChanged) || transactions.some((t) => t.getMeta('outside'))) return;
        known.current = toInlines(state.doc);
        latest.current.onChange(known.current);
      },
    });
    view.current = editor;
    const at = point.current && editor.posAtCoords(point.current);
    point.current = null;
    editor.dispatch(editor.state.tr.setSelection(at ? Selection.near(editor.state.doc.resolve(at.pos)) : Selection.atEnd(editor.state.doc)));
    editor.focus();
    return () => {
      deactivate(editor);
      view.current = null;
      editor.destroy();
    };
  }, [point]);
  useEffect(() => {
    const editor = view.current;
    if (!editor || value === known.current) return;
    known.current = value;
    editor.dispatch(replaceDifference(editor.state, toLine(value)).setMeta('outside', true));
  }, [value]);
  useEffect(() => {
    const editor = view.current;
    editor?.dispatch(editor.state.tr.setMeta('labels', true));
  }, [labelsKey]);
  const empty = value.length === 0;
  useEffect(() => {
    view.current?.setProps({ attributes: { class: `line-text${empty ? ' is-empty' : ''}`, 'data-placeholder': placeholder ?? '', lang: language, role: 'textbox', 'aria-label': label, spellcheck: 'false' } });
  }, [language, label, placeholder, empty]);
  return <div className={`${className} is-live`} ref={host} />;
}
