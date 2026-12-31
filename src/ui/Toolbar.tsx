import type { ReactNode } from 'react';
import { MARKS } from '../document/model';
import { BLOCK_KINDS, run, setBlock, toggle, useActiveEditor, type BlockKind } from '../editor/commands';
import { useT } from '../i18n';
import { exportProject, saveNow } from '../state/session';
import { useEditor } from '../state/store';
import { useUi } from '../state/ui';
import { useView } from '../state/view';
import { keyLabel, markKeys } from './commands';
import { Icon, type IconName } from './Icon';

export function ToolButton({ label, keys, icon, pressed, disabled, onClick, children }: { label: string; keys?: string; icon?: IconName; pressed?: boolean; disabled?: boolean; onClick: () => void; children?: ReactNode }) {
  return (
    // Keeping focus where it is lets a formatting button act on the selected text.
    <button type="button" className="tool" aria-label={label} title={keys ? `${label} (${keyLabel(keys)})` : label} aria-pressed={pressed} disabled={disabled} onPointerDown={(e) => e.preventDefault()} onClick={onClick}>
      {icon ? <Icon name={icon} /> : children}
    </button>
  );
}

export function Toolbar() {
  const t = useT();
  const hasProject = useEditor((s) => s.project !== null);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const { view: editor, kind, marks } = useActiveEditor();
  const leftOpen = useView((s) => s.leftOpen);
  const rightOpen = useView((s) => s.rightOpen);
  const togglePanel = useView((s) => s.toggle);
  const show = useUi((s) => s.show);
  return (
    <div className="toolbar" role="toolbar" aria-label={t('toolbar.label')}>
      <ToolButton label={t('toolbar.new')} icon="new" onClick={() => show({ kind: 'new' })} />
      <ToolButton label={t('toolbar.open')} keys="Mod+O" icon="open" onClick={() => show({ kind: 'open' })} />
      <ToolButton label={t('file.save')} keys="Mod+S" icon="save" disabled={!hasProject} onClick={() => void saveNow()} />
      <ToolButton label={t('toolbar.export')} keys="Mod+Shift+S" icon="export" disabled={!hasProject} onClick={() => void exportProject()} />
      <i className="tool-gap" />
      <ToolButton label={t('edit.undo')} keys="Mod+Z" icon="undo" disabled={!canUndo} onClick={() => useEditor.getState().undo()} />
      <ToolButton label={t('edit.redo')} keys="Mod+Shift+Z" icon="redo" disabled={!canRedo} onClick={() => useEditor.getState().redo()} />
      <i className="tool-gap" />
      <select className="input tool-select" aria-label={t('format.style')} title={t('format.style')} disabled={!editor} value={kind ?? 'paragraph'} onChange={(e) => run(setBlock(e.target.value as BlockKind))}>
        {BLOCK_KINDS.map((k) => (
          <option key={k} value={k}>
            {t(`format.${k}`)}
          </option>
        ))}
      </select>
      {MARKS.map((mark) => (
        <ToolButton key={mark} label={t(`format.${mark}`)} keys={markKeys[mark]} pressed={marks.includes(mark)} disabled={!editor} onClick={() => run(toggle(mark))}>
          <span className={`tool-letter is-${mark}`} aria-hidden="true">
            {mark === 'bold' ? 'B' : mark === 'italic' ? 'I' : 'x'}
            {mark === 'sup' && <sup>2</sup>}
            {mark === 'sub' && <sub>2</sub>}
          </span>
        </ToolButton>
      ))}
      <span className="tool-space" />
      <ToolButton label={t('view.left')} icon="left" pressed={leftOpen} disabled={!hasProject} onClick={() => togglePanel('left')} />
      <ToolButton label={t('view.right')} icon="right" pressed={rightOpen} disabled={!hasProject} onClick={() => togglePanel('right')} />
    </div>
  );
}
