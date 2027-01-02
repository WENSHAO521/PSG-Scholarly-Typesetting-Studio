import type { EditorView } from 'prosemirror-view';
import { useMemo } from 'react';
import { LIST_MARKERS, MARKS } from '../document/model';
import { BLOCK_KINDS, indent, run, setAppendix, setBlock, setMarker, setNumbered, toggle, useActiveEditor, type BlockKind } from '../editor/commands';
import { LOCALES, LOCALE_IDS, setLocale, t as translate, useLocale, useT } from '../i18n';
import { openDesigner, saveBoard, useDesigner } from '../state/designer';
import { importMasterFile } from '../state/masters';
import { chooseManuscript, useImport } from '../state/manuscript';
import { closeProject, exportProject, pickAndOpen, saveNow } from '../state/session';
import { useEditor } from '../state/store';
import { setTheme, THEMES, useTheme } from '../state/theme';
import { useUi } from '../state/ui';
import { useView } from '../state/view';
import { insertCitation, insertCrossReference, insertEquation, insertFigure, insertFormula, insertLink, insertNote, insertTable } from './insert';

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
  id: 'file' | 'edit' | 'insert' | 'format' | 'view' | 'help';
  label: string;
  entries: MenuEntry[];
}

export const blockKeys: Partial<Record<BlockKind, string>> = { paragraph: 'Mod+Alt+0', heading1: 'Mod+Alt+1', heading2: 'Mod+Alt+2', heading3: 'Mod+Alt+3', quote: 'Mod+Alt+4' };
export const markKeys: Partial<Record<(typeof MARKS)[number], string>> = { bold: 'Mod+B', italic: 'Mod+I', underline: 'Mod+U', sup: 'Mod+.', sub: 'Mod+,' };

/** Saving while a master is on the drawing board. */
export async function saveMaster(): Promise<void> {
  const { notify, show } = useUi.getState();
  try {
    const made = await saveBoard();
    notify(made ? translate('designer.saved', { name: made.name, n: made.version }) : translate('designer.standard.saved'));
  } catch (error) {
    console.error('The master could not be stored', error);
    show({ kind: 'error', message: translate('error.storage'), untouched: false });
  }
}

/** Every menu command in one place; the toolbar and the shortcut list reuse the same definitions. */
export function useMenus(): Menu[] {
  const t = useT();
  const locale = useLocale();
  const theme = useTheme();
  const hasProject = useEditor((s) => s.project !== null);
  // While a manuscript is being imported the open project is out of sight, so nothing may change it.
  const importing = useImport((s) => s.current !== null);
  // On the drawing board, undo and save belong to the master.
  const designing = useDesigner((s) => s.open);
  const undoable = useEditor((s) => s.past.length > 0);
  const redoable = useEditor((s) => s.future.length > 0);
  const boardUndo = useDesigner((s) => s.past.length > 0);
  const boardRedo = useDesigner((s) => s.future.length > 0);
  const canUndo = (designing ? boardUndo : undoable) && !importing;
  const canRedo = (designing ? boardRedo : redoable) && !importing;
  const { view: editor, kind, marks, list, heading } = useActiveEditor();
  const leftOpen = useView((s) => s.leftOpen);
  const rightOpen = useView((s) => s.rightOpen);
  const zoom = useView((s) => s.zoom);
  const { spread, thumbnails, guides } = useView();
  return useMemo((): Menu[] => {
    const { show } = useUi.getState();
    const { toggle: togglePanel, setZoom, zoomBy, switchOn } = useView.getState();
    const needsProject = !hasProject;
    return [
      {
        id: 'file',
        label: t('menu.file'),
        entries: [
          { label: t('file.new'), disabled: designing, run: () => show({ kind: 'new' }) },
          { label: t('file.open'), keys: 'Mod+O', disabled: designing, run: () => show({ kind: 'open' }) },
          'separator',
          { label: t('file.save'), keys: 'Mod+S', disabled: needsProject && !designing, run: () => void (designing ? saveMaster() : saveNow()) },
          { label: t('file.export'), keys: 'Mod+Shift+S', disabled: needsProject, run: () => void exportProject() },
          { label: t('file.pdf'), keys: 'Mod+Shift+E', disabled: needsProject || importing || designing, run: () => show({ kind: 'pdf' }) },
          { label: t('file.versions'), disabled: needsProject || designing, run: () => show({ kind: 'versions' }) },
          'separator',
          { label: t('file.manuscript'), disabled: importing || designing, run: chooseManuscript },
          { label: t('file.import'), disabled: designing, run: () => void pickAndOpen('import') },
          'separator',
          { label: t('library.open'), disabled: designing || importing, run: () => show({ kind: 'library' }) },
          { label: t('designer.open'), disabled: designing || importing, run: () => void openDesigner() },
          { label: t('designer.import'), disabled: importing, run: () => void importMasterFile() },
          { label: t('journal.manage'), disabled: importing, run: () => show({ kind: 'journals', id: null }) },
          'separator',
          { label: t('file.close'), disabled: needsProject || designing, run: () => void closeProject() },
        ],
      },
      {
        id: 'edit',
        label: t('menu.edit'),
        entries: [
          { label: t('edit.undo'), keys: 'Mod+Z', disabled: !canUndo, run: () => (designing ? useDesigner : useEditor).getState().undo() },
          { label: t('edit.redo'), keys: 'Mod+Shift+Z', disabled: !canRedo, run: () => (designing ? useDesigner : useEditor).getState().redo() },
        ],
      },
      {
        id: 'insert',
        label: t('menu.insert'),
        entries: [
          { label: t('insert.footnote'), keys: 'Mod+Alt+F', disabled: !canInsertNote(editor), run: () => insertNote('footnote') },
          { label: t('insert.endnote'), disabled: !canInsertNote(editor), run: () => insertNote('endnote') },
          { label: t('insert.citation'), keys: 'Mod+Alt+C', disabled: !editor, run: insertCitation },
          { label: t('insert.crossReference'), keys: 'Mod+Alt+R', disabled: !editor, run: insertCrossReference },
          { label: t('insert.formula'), keys: 'Mod+Alt+M', disabled: !editor, run: insertFormula },
          { label: t('insert.link'), keys: 'Mod+K', disabled: !editor, run: insertLink },
          'separator',
          { label: t('insert.figure'), disabled: !inBlocks(editor), run: () => void insertFigure() },
          { label: t('insert.table'), disabled: !inBlocks(editor), run: insertTable },
          { label: t('insert.equation'), disabled: !inBlocks(editor), run: insertEquation },
        ],
      },
      {
        id: 'format',
        label: t('menu.format'),
        entries: [
          ...BLOCK_KINDS.map((k): MenuEntry => ({ label: t(`format.${k}`), keys: blockKeys[k], disabled: !inBlocks(editor), checked: kind === k, choice: true, run: () => run(setBlock(k)) })),
          'separator',
          ...MARKS.map((m): MenuEntry => ({ label: t(`format.${m}`), keys: markKeys[m], disabled: !editor, checked: marks.includes(m), run: () => run(toggle(m)) })),
          { heading: t('format.list') },
          ...LIST_MARKERS.map((m): MenuEntry => ({ label: t(`list.${m}`), disabled: list === null, checked: list === m, choice: true, run: () => run(setMarker(m)) })),
          { label: t('format.indent'), keys: 'Tab', disabled: list === null, run: () => run(indent(1)) },
          { label: t('format.outdent'), keys: 'Shift+Tab', disabled: list === null, run: () => run(indent(-1)) },
          { heading: t('props.headings') },
          { label: t('format.numbered'), disabled: !heading, checked: heading?.numbered ?? false, run: () => run(setNumbered(!heading?.numbered)) },
          { label: t('format.appendix'), disabled: heading?.appendix == null, checked: heading?.appendix ?? false, run: () => run(setAppendix(!heading?.appendix)) },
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
          { label: t('view.spread'), disabled: needsProject, checked: spread, run: () => switchOn('spread') },
          { label: t('view.thumbnails'), disabled: needsProject, checked: thumbnails, run: () => switchOn('thumbnails') },
          { label: t('view.guides'), disabled: needsProject, checked: guides, run: () => switchOn('guides') },
          { label: t('view.check'), disabled: needsProject, run: () => useView.getState().showTab('check') },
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
  }, [t, locale, theme, hasProject, canUndo, canRedo, editor, kind, marks, list, heading, importing, designing, leftOpen, rightOpen, zoom, spread, thumbnails, guides]);
}

/** Figures, tables and equations stand in the body; notes do not carry notes of their own. */
const inBlocks = (view: EditorView | null) => view?.dom.closest('.is-body') != null;
const canInsertNote = (view: EditorView | null) => view !== null && !view.dom.closest('[data-part="notes"]');

/** Application-wide keys. Text formatting keys belong to the body editor itself. */
export function handleShortcut(event: KeyboardEvent) {
  const mod = isMac ? event.metaKey : event.ctrlKey;
  if (!mod || event.isComposing || useImport.getState().current) return;
  // On the drawing board these keys belong to the master, as their menu entries do.
  const designing = useDesigner.getState().open;
  const { undo, redo } = (designing ? useDesigner : useEditor).getState();
  const { view } = useActiveEditor.getState();
  const key = event.key.toLowerCase();
  // Cells are edited in the table window as elsewhere; other dialogs keep their keys to themselves.
  const { dialog, table } = useUi.getState();
  if (dialog || (table && !(event.altKey ? ['KeyC', 'KeyR', 'KeyM'].includes(event.code) : ['z', 'y', 'k', 's'].includes(key)))) return;
  const actions: Record<string, () => void> = event.altKey
    ? {
        Equal: () => useView.getState().zoomBy(1),
        Minus: () => useView.getState().zoomBy(-1),
        ...(view && { KeyC: insertCitation, KeyR: insertCrossReference, KeyM: insertFormula }),
        ...(canInsertNote(view) && { KeyF: () => insertNote('footnote') }),
      }
    : { ...(view && { k: insertLink }), z: event.shiftKey ? redo : undo, y: redo, ...(!designing && { o: () => useUi.getState().show({ kind: 'open' }) }), s: () => void (event.shiftKey ? exportProject() : designing ? saveMaster() : saveNow()), ...(event.shiftKey && !designing && useEditor.getState().project && { e: () => useUi.getState().show({ kind: 'pdf' }) }) };
  const action = actions[event.altKey ? event.code : key];
  if (!action) return;
  event.preventDefault();
  action();
}
