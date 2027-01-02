import type { Node } from 'prosemirror-model';
import type { EditorView } from 'prosemirror-view';
import { useMemo, type ReactNode } from 'react';
import { blockText, type Article, type Block, type Inline } from '../../document/model';
import { BlockEditor } from '../../editor/BlockEditor';
import { activate } from '../../editor/commands';
import { labelsFor, labelsKey } from '../../editor/labels';
import { readMore } from '../../editor/convert';
import { LineField } from '../../editor/LineField';
import { useT } from '../../i18n';
import { useResult } from '../../state/result';
import { useEditor } from '../../state/store';
import { useUi } from '../../state/ui';

/** Editors for rich text, wired to the open project: numbers, citations and the dialogs that change them. */

export const editArticle = (key: string, recipe: (article: Article) => void) => useEditor.getState().edit(`article.${key}`, (draft) => recipe(draft.article));

/** The labels of the open project. Only used where a project is open. */
export function useLabels() {
  const article = useEditor((s) => s.project!.article);
  const master = useEditor((s) => s.project!.master);
  const id = useEditor((s) => s.project!.id);
  // The pages on screen can also be those of a master on the drawing board.
  const styled = useResult((s) => (s.project?.id === id && master.style.references.csl ? (s.result?.styled ?? null) : null));
  const labels = labelsFor(article, master, styled);
  const key = useMemo(() => labelsKey(labels, article), [labels, article]);
  return { labels, labelsKey: key, language: article.language };
}

/** Double click or Enter on a note, a citation, a cross-reference, a formula, or a figure, table or equation. */
export function openNode(node: Node, at: number, view: EditorView): boolean {
  const { show } = useUi.getState();
  const text = (node.attrs.text as string | null) ?? '';
  activate(view);
  switch (node.type.name) {
    case 'note':
      useEditor.getState().select({ note: node.attrs.note as string });
      return true;
    case 'cite':
      show({ kind: 'cite', at, ids: node.attrs.cite as string[], text, ...readMore(node.attrs.more as string | null) });
      return true;
    case 'xref':
      show({ kind: 'xref', at, id: node.attrs.xref as string, text, part: (node.attrs.part as string | null) ?? undefined });
      return true;
    case 'math':
      show({ kind: 'formula', at, tex: node.attrs.tex as string });
      return true;
    case 'object': {
      const block = JSON.parse(node.attrs.block as string) as Block;
      if (block.type === 'table') useUi.getState().editTable(node.attrs.id as string);
      return true;
    }
    default:
      return false;
  }
}

export function RichField({ label, hint, value, onChange, breaks, placeholder, bare }: { label: string; hint?: string; value: Inline[]; onChange: (value: Inline[]) => void; breaks?: boolean; placeholder?: string; /** Without the visible label. */ bare?: boolean }) {
  const labels = useLabels();
  const field = <LineField {...labels} label={label} value={value} onChange={onChange} onOpen={openNode} breaks={breaks} placeholder={placeholder} />;
  if (bare) return field;
  return (
    <div className="field">
      <span className="field-label" aria-hidden="true">
        {label}
      </span>
      {field}
      {hint && <p className="field-note">{hint}</p>}
    </div>
  );
}

export function RichBlocks({ label, hint, blocks, onChange, placeholder, selected, onSelect, numbered = false }: { label: string; hint?: string; blocks: Block[]; onChange: (blocks: Block[]) => void; placeholder: string; selected?: string | null; onSelect?: (id: string) => void; numbered?: boolean }) {
  const labels = useLabels();
  const describe = useDescribeObject();
  const editor: ReactNode = <BlockEditor {...labels} label={label} blocks={blocks} placeholder={placeholder} numbered={numbered} describeObject={describe} onChange={onChange} onOpen={openNode} selected={selected} onSelect={onSelect} />;
  if (onSelect) return editor;
  return (
    <div className="field">
      <span className="field-label" aria-hidden="true">
        {label}
      </span>
      {editor}
      {hint && <p className="field-note">{hint}</p>}
    </div>
  );
}

/** `Figure 2 · Caption`: how a figure, table or equation is named in lists and in the text editor. */
export function useDescribeObject(): (block: Block) => string {
  const t = useT();
  const { labels } = useLabels();
  return (block) => {
    const { numbering } = labels;
    const text = block.type === 'equation' ? block.tex : block.type === 'table' || block.type === 'figure' ? blockText({ id: '', type: 'paragraph', content: block.caption }) : blockText(block);
    const label = block.type === 'equation' ? [t('object.equation'), numbering.labels.get(block.id)].filter(Boolean).join(' ') : (numbering.labels.get(block.id) ?? t(block.type === 'table' ? 'object.table' : 'object.figure'));
    return [label, text.replace(/\s+/g, ' ').trim() || (block.type === 'equation' ? t('object.noFormula') : t('object.noCaption'))].join(' · ');
  };
}
