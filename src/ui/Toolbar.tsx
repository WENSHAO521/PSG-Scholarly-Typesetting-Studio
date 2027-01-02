import type { ReactNode } from 'react';
import { MARKS } from '../document/model';
import { BLOCK_KINDS, run, setBlock, toggle, useActiveEditor, type BlockKind } from '../editor/commands';
import { useT } from '../i18n';
import { exportProject, saveNow } from '../state/session';
import { useDesigner } from '../state/designer';
import { chooseManuscript, useImport } from '../state/manuscript';
import { useEditor } from '../state/store';
import { useUi } from '../state/ui';
import { useView } from '../state/view';
import { keyLabel, markKeys, saveMaster } from './commands';
import { Icon, type IconName } from './Icon';
import { insertCitation, insertCrossReference, insertFigure, insertFormula, insertLink, insertNote, insertTable } from './insert';

export function ToolButton({ label, keys, icon, pressed, disabled, onClick, children }: { label: string; keys?: string; icon?: IconName; pressed?: boolean; disabled?: boolean; onClick: () => void; children?: ReactNode }) {
  return (
    // Keeping focus where it is lets a formatting button act on the selected text.
    <button type="button" className="tool" aria-label={label} title={keys ? `${label} (${keyLabel(keys)})` : label} aria-pressed={pressed} disabled={disabled} onPointerDown={(e) => e.preventDefault()} onClick={onClick}>
      {icon ? <Icon name={icon} /> : children}
    </button>
  );
}

const LETTERS = { bold: 'B', italic: 'I', underline: 'U', strike: 'S', sup: 'x', sub: 'x' } as const;

export function Toolbar() {
  const t = useT();
  const hasProject = useEditor((s) => s.project !== null);
  const importing = useImport((s) => s.current !== null);
  const designing = useDesigner((s) => s.open);
  const undoable = useEditor((s) => s.past.length > 0);
  const redoable = useEditor((s) => s.future.length > 0);
  const boardUndo = useDesigner((s) => s.past.length > 0);
  const boardRedo = useDesigner((s) => s.future.length > 0);
  const canUndo = (designing ? boardUndo : undoable) && !importing;
  const canRedo = (designing ? boardRedo : redoable) && !importing;
  const history = () => (designing ? useDesigner : useEditor).getState();
  const { view: editor, kind, marks } = useActiveEditor();
  const inBody = editor?.dom.closest('.is-body') != null;
  const leftOpen = useView((s) => s.leftOpen);
  const rightOpen = useView((s) => s.rightOpen);
  const togglePanel = useView((s) => s.toggle);
  const { thumbnails, spread, guides, switchOn } = useView();
  const show = useUi((s) => s.show);
  return (
    <div className="toolbar" role="toolbar" aria-label={t('toolbar.label')}>
      <ToolButton label={t('toolbar.new')} icon="new" disabled={designing} onClick={() => show({ kind: 'new' })} />
      <ToolButton label={t('toolbar.open')} keys="Mod+O" icon="open" disabled={designing} onClick={() => show({ kind: 'open' })} />
      <ToolButton label={t('file.save')} keys="Mod+S" icon="save" disabled={!hasProject && !designing} onClick={() => void (designing ? saveMaster() : saveNow())} />
      <ToolButton label={t('toolbar.export')} keys="Mod+Shift+S" icon="export" disabled={!hasProject} onClick={() => void exportProject()} />
      <ToolButton label={t('file.pdf')} keys="Mod+Shift+E" icon="pdf" disabled={!hasProject || importing || designing} onClick={() => show({ kind: 'pdf' })} />
      <ToolButton label={t('toolbar.manuscript')} icon="import" disabled={designing} onClick={chooseManuscript} />
      <i className="tool-gap" />
      <ToolButton label={t('edit.undo')} keys="Mod+Z" icon="undo" disabled={!canUndo} onClick={() => history().undo()} />
      <ToolButton label={t('edit.redo')} keys="Mod+Shift+Z" icon="redo" disabled={!canRedo} onClick={() => history().redo()} />
      <i className="tool-gap" />
      <select className="input tool-select" aria-label={t('format.style')} title={t('format.style')} disabled={!kind} value={kind ?? 'paragraph'} onChange={(e) => run(setBlock(e.target.value as BlockKind))}>
        {BLOCK_KINDS.map((k) => (
          <option key={k} value={k}>
            {t(`format.${k}`)}
          </option>
        ))}
      </select>
      {MARKS.map((mark) => (
        <ToolButton key={mark} label={t(`format.${mark}`)} keys={markKeys[mark]} pressed={marks.includes(mark)} disabled={!editor} onClick={() => run(toggle(mark))}>
          <span className={`tool-letter is-${mark}`} aria-hidden="true">
            {LETTERS[mark]}
            {mark === 'sup' && <sup>2</sup>}
            {mark === 'sub' && <sub>2</sub>}
          </span>
        </ToolButton>
      ))}
      <i className="tool-gap" />
      <ToolButton label={t('insert.footnote')} keys="Mod+Alt+F" icon="note" disabled={!editor || editor.dom.closest('[data-part="notes"]') !== null} onClick={() => insertNote('footnote')} />
      <ToolButton label={t('insert.citation')} keys="Mod+Alt+C" icon="cite" disabled={!editor} onClick={insertCitation} />
      <ToolButton label={t('insert.crossReference')} keys="Mod+Alt+R" icon="xref" disabled={!editor} onClick={insertCrossReference} />
      <ToolButton label={t('insert.formula')} keys="Mod+Alt+M" icon="formula" disabled={!editor} onClick={insertFormula} />
      <ToolButton label={t('insert.link')} keys="Mod+K" icon="link" disabled={!editor} onClick={insertLink} />
      <ToolButton label={t('insert.figure')} icon="image" disabled={!inBody} onClick={() => void insertFigure()} />
      <ToolButton label={t('insert.table')} icon="table" disabled={!inBody} onClick={insertTable} />
      <span className="tool-space" />
      <ToolButton label={t('view.thumbnails')} icon="thumbs" pressed={thumbnails} disabled={!hasProject} onClick={() => switchOn('thumbnails')} />
      <ToolButton label={t('view.spread')} icon="spread" pressed={spread} disabled={!hasProject} onClick={() => switchOn('spread')} />
      <ToolButton label={t('view.guides')} icon="guides" pressed={guides} disabled={!hasProject} onClick={() => switchOn('guides')} />
      <i className="tool-gap" />
      <ToolButton label={t('view.left')} icon="left" pressed={leftOpen} disabled={!hasProject} onClick={() => togglePanel('left')} />
      <ToolButton label={t('view.right')} icon="right" pressed={rightOpen} disabled={!hasProject} onClick={() => togglePanel('right')} />
    </div>
  );
}
