import { useMemo } from 'react';
import { BLOCK_KINDS, run, setBlock, toggle, useActiveEditor, type BlockKind } from '../editor/commands';
import { MARKS } from '../document/model';
import { LOCALES, LOCALE_IDS, setLocale, useLocale, useT } from '../i18n';
import { closeProject, exportProject, pickAndOpen, saveNow } from '../state/session';
import { useEditor } from '../state/store';
import { setTheme, THEMES, useTheme } from '../state/theme';
import { useUi } from '../state/ui';
import { useView } from '../state/view';

export const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);
/** `Mod` is Command on a Mac and Ctrl elsewhere. */
export const keyLabel = (keys: string) =>
  isMac ? keys.replace('Mod', '⌘').replace('Alt', '⌥').replace('Shift', '⇧').replaceAll('+', '') : keys.replace('Mod', 'Ctrl');

export interface Command {
  label: string;
  run: () => void;
  keys?: string;
  disabled?: boolean;
  /** Present on toggles and choices. */
  checked?: boolean;
  choice?: boolean;
}
export type MenuEntry = Command | 'separator' | { heading: string };
export interface Menu {
  id: 'file' | 'edit' | 'format' | 'view' | 'help';
  label: string;
  entries: MenuEntry[];
}

export const blockKeys: Record<BlockKind, string> = { paragraph: 'Mod+Alt+0', heading1: 'Mod+Alt+1', heading2: 'Mod+Alt+2', heading3: 'Mod+Alt+3', quote: 'Mod+Alt+4' };
export const markKeys = { bold: 'Mod+B', italic: 'Mod+I', sup: 'Mod+.', sub: 'Mod+,' } as const;

/** Every menu command in one place; the toolbar and the shortcut list reuse the same definitions. */
export function useMenus(): Menu[] {
  const t = useT();
  const locale = useLocale();
  const theme = useTheme();
  const hasProject = useEditor((s) => s.project !== null);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const { view: editor, kind, marks } = useActiveEditor();
  const leftOpen = useView((s) => s.leftOpen);
  const rightOpen = useView((s) => s.rightOpen);
  const zoom = useView((s) => s.zoom);
  return useMemo((): Menu[] => {
    const { show } = useUi.getState();
    const { toggle: togglePanel, setZoom, zoomBy } = useView.getState();
    const needsProject = !hasProject;
    return [
      {
        id: 'file',
        label: t('menu.file'),
        entries: [
          { label: t('file.new'), run: () => show({ kind: 'new' }) },
          { label: t('file.open'), keys: 'Mod+O', run: () => show({ kind: 'open' }) },
          'separator',
          { label: t('file.save'), keys: 'Mod+S', disabled: needsProject, run: () => void saveNow() },
          { label: t('file.export'), keys: 'Mod+Shift+S', disabled: needsProject, run: () => void exportProject() },
          { label: t('file.import'), run: () => void pickAndOpen('import') },
          'separator',
          { label: t('file.close'), disabled: needsProject, run: () => void closeProject() },
        ],
      },
      {
        id: 'edit',
        label: t('menu.edit'),
        entries: [
          { label: t('edit.undo'), keys: 'Mod+Z', disabled: !canUndo, run: () => useEditor.getState().undo() },
          { label: t('edit.redo'), keys: 'Mod+Shift+Z', disabled: !canRedo, run: () => useEditor.getState().redo() },
        ],
      },
      {
        id: 'format',
        label: t('menu.format'),
        entries: [
          ...BLOCK_KINDS.map((k): MenuEntry => ({ label: t(`format.${k}`), keys: blockKeys[k], disabled: !editor, checked: kind === k, choice: true, run: () => run(setBlock(k)) })),
          'separator',
          ...MARKS.map((m): MenuEntry => ({ label: t(`format.${m}`), keys: markKeys[m], disabled: !editor, checked: marks.includes(m), run: () => run(toggle(m)) })),
        ],
      },
      {
        id: 'view',
        label: t('menu.view'),
        entries: [
          { label: t('view.zoomIn'), keys: 'Mod+Alt+=', disabled: needsProject, run: () => zoomBy(1) },
          { label: t('view.zoomOut'), keys: 'Mod+Alt+-', disabled: needsProject, run: () => zoomBy(-1) },
          { label: t('view.fitWidth'), disabled: needsProject, checked: zoom === 'width', choice: true, run: () => setZoom('width') },
          { label: t('view.fitPage'), disabled: needsProject, checked: zoom === 'page', choice: true, run: () => setZoom('page') },
          'separator',
          { label: t('view.left'), checked: leftOpen, run: () => togglePanel('left') },
          { label: t('view.right'), checked: rightOpen, run: () => togglePanel('right') },
          { heading: t('menu.theme') },
          ...THEMES.map((x): MenuEntry => ({ label: t(`theme.${x}`), checked: theme === x, choice: true, run: () => setTheme(x) })),
          { heading: t('menu.language') },
          ...LOCALE_IDS.map((x): MenuEntry => ({ label: LOCALES[x], checked: locale === x, choice: true, run: () => setLocale(x) })),
        ],
      },
      {
        id: 'help',
        label: t('menu.help'),
        entries: [
          { label: t('help.shortcuts'), run: () => show({ kind: 'shortcuts' }) },
          { label: t('help.about'), run: () => show({ kind: 'about' }) },
        ],
      },
    ];
  }, [t, locale, theme, hasProject, canUndo, canRedo, editor, kind, marks, leftOpen, rightOpen, zoom]);
}

/** Application-wide keys. Text formatting keys belong to the body editor itself. */
export function handleShortcut(event: KeyboardEvent) {
  const mod = isMac ? event.metaKey : event.ctrlKey;
  if (!mod || event.isComposing || document.querySelector('dialog[open]')) return;
  const { undo, redo } = useEditor.getState();
  const key = event.key.toLowerCase();
  const actions: Record<string, () => void> = event.altKey
    ? { Equal: () => useView.getState().zoomBy(1), Minus: () => useView.getState().zoomBy(-1) }
    : { z: event.shiftKey ? redo : undo, y: redo, o: () => useUi.getState().show({ kind: 'open' }), s: () => void (event.shiftKey ? exportProject() : saveNow()) };
  const action = actions[event.altKey ? event.code : key];
  if (!action) return;
  event.preventDefault();
  action();
}
