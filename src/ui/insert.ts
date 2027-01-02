import { newId, type Block, type Note } from '../document/model';
import { insertBlock, insertInline, linkAt, run, useActiveEditor } from '../editor/commands';
import { t } from '../i18n';
import { useEditor } from '../state/store';
import { useUi } from '../state/ui';
import { pickImage } from './article/ObjectForm';
import { editArticle } from './article/rich';

/** What the Insert menu and the toolbar put at the caret. */

export function insertNote(kind: Note['kind']) {
  const id = newId();
  const { together, select } = useEditor.getState();
  let done = false;
  together(() => {
    editArticle('insert.note', (a) => void a.notes.push({ id, kind, content: [] }));
    done = run(insertInline({ note: id }));
    // Nowhere to put the mark: take the note back as well.
    if (!done) editArticle('insert.note', (a) => void a.notes.pop());
  });
  if (done) select({ note: id });
}

export const insertCitation = () => useUi.getState().show({ kind: 'cite', at: null, ids: [], text: '' });
export const insertCrossReference = () => useUi.getState().show({ kind: 'xref', at: null, id: '', text: '' });
export const insertFormula = () => useUi.getState().show({ kind: 'formula', at: null, tex: '' });
export function insertLink() {
  const { view } = useActiveEditor.getState();
  if (view) useUi.getState().show({ kind: 'link', href: linkAt(view.state) });
}

const place = (block: Block) => run(insertBlock(block));

export async function insertFigure() {
  const { view } = useActiveEditor.getState();
  try {
    const image = await pickImage();
    if (image === undefined) return;
    if (image === 'unsafe') return useUi.getState().notify(t('figure.unsafe'));
    if (image === null) return useUi.getState().notify(t('figure.invalid'));
    // The editor may have gone while the file was being chosen.
    if (view && useActiveEditor.getState().view === view) place({ id: newId(), type: 'figure', images: [image], caption: [] });
  } catch {
    useUi.getState().show({ kind: 'error', message: t('error.storage'), untouched: true });
  }
}

export function insertTable() {
  const cells = () => Array.from({ length: 3 }, () => ({ content: [] }));
  const id = newId();
  if (place({ id, type: 'table', caption: [], columns: [1, 1, 1], headerRows: 1, rows: [cells(), cells(), cells()], notes: [] })) useUi.getState().editTable(id);
}

export const insertEquation = () => void place({ id: newId(), type: 'equation', tex: '' });
