import { useEffect, useMemo, useState } from 'react';
import { MAX_COLUMNS, type BlockOf, type Cell } from '../document/model';
import { fillTable, readDelimited, transpose, insertColumn, insertRow, mergeCell, placed, removeColumn, removeRow, splitCell } from '../document/table';
import { useActiveEditor } from '../editor/commands';
import { useT, type MessageKey } from '../i18n';
import { pickFile } from '../state/session';
import { useEditor } from '../state/store';
import { useUi } from '../state/ui';
import { editArticle, RichField } from './article/rich';
import { CancelButton, Dialog } from './dialog';
import { NumberField, SelectField, TextAreaField } from './fields';
import { Icon } from './Icon';
import { insertCitation, insertCrossReference, insertFormula, insertLink } from './insert';
import { ToolButton } from './Toolbar';

type Table = BlockOf<'table'>;
const LINES = { three: 'style.tables.three', rows: 'style.tables.rows', grid: 'style.tables.grid' } as const;
const ALIGN = ['left', 'center', 'right', 'decimal'] as const;

/** The cells of a table, as large as the window allows. Every change goes straight into the project, so Undo works as everywhere. */
export function TableDialog({ id }: { id: string }) {
  const t = useT();
  const table = useEditor((s) => s.project?.article.body.find((b) => b.id === id));
  const [at, setAt] = useState({ row: 0, column: 0 });
  const editor = useActiveEditor((s) => s.view);
  const close = () => useUi.getState().editTable(null);
  // Undo can take the table away while it is being edited.
  const gone = table?.type !== 'table';
  useEffect(() => {
    if (gone) useUi.getState().editTable(null);
  }, [gone]);
  if (gone) return null;
  const change = (key: string, recipe: (table: Table) => Table | null) =>
    editArticle(`body.${id}.${key}`, (a) => {
      const index = a.body.findIndex((b) => b.id === id);
      const next = recipe(a.body[index] as Table);
      if (next) a.body[index] = next;
    });
  const cells = placed(table);
  const active = cells.find((c) => c.row === at.row && c.column === at.column) ?? cells[0]!;
  const { row, column } = active;
  const now = () => `${Date.now()}`;
  const editCell = (key: string, place: { row: number; column: number }, edit: (cell: Cell) => Cell) =>
    change(key, (x) => {
      const target = placed(x).find((c) => c.row === place.row && c.column === place.column)?.cell;
      return target ? { ...x, rows: x.rows.map((r) => r.map((c) => (c === target ? edit(c) : c))) } : null;
    });
  const actions: { label: MessageKey; next: () => Table | null; disabled?: boolean }[] = [
    { label: 'table.rowAbove', next: () => insertRow(table, row) },
    { label: 'table.rowBelow', next: () => insertRow(table, row + active.rows) },
    { label: 'table.columnBefore', next: () => insertColumn(table, column), disabled: table.columns.length >= 64 },
    { label: 'table.columnAfter', next: () => insertColumn(table, column + active.columns), disabled: table.columns.length >= 64 },
    { label: 'table.removeRow', next: () => removeRow(table, row), disabled: table.rows.length < 2 },
    { label: 'table.removeColumn', next: () => removeColumn(table, column), disabled: table.columns.length < 2 },
    { label: 'table.mergeRight', next: () => mergeCell(table, row, column, 'right'), disabled: !mergeCell(table, row, column, 'right') },
    { label: 'table.mergeDown', next: () => mergeCell(table, row, column, 'down'), disabled: !mergeCell(table, row, column, 'down') },
    { label: 'table.transpose', next: () => transpose(table), disabled: table.rows.length > 64 },
    { label: 'table.split', next: () => splitCell(table, row, column), disabled: active.rows === 1 && active.columns === 1 },
  ];
  const total = table.columns.reduce((a, b) => a + b, 0);
  return (
    <Dialog size="full" title={t('table.title')} onClose={close}>
      <div className="table-tools" role="toolbar" aria-label={t('table.title')}>
        {actions.map(({ label, next, disabled }) => (
          <button key={label} type="button" className="btn btn-small" disabled={disabled} onClick={() => change(`grid.${now()}`, next)}>
            {t(label)}
          </button>
        ))}
        <button type="button" className="btn btn-small" onClick={() => useUi.getState().show({ kind: 'table-in', id })}>
          {t('table.import')}
        </button>
        <span className="tool-gap" />
        {ALIGN.map((align) => (
          <button key={align} type="button" className="tool" aria-label={t(`table.align.${align}`)} title={t(`table.align.${align}`)} aria-pressed={(active.cell.align ?? 'left') === align} onClick={() => editCell(`align.${now()}`, active, ({ align: _, ...cell }) => (align === 'left' ? cell : { ...cell, align }))} onDoubleClick={() => change(`align.column.${now()}`, (x) => alignColumn(x, column, align))}>
            <Icon name={`align-${align}`} />
          </button>
        ))}
        <span className="tool-gap" />
        <ToolButton label={t('insert.citation')} keys="Mod+Alt+C" icon="cite" disabled={!editor} onClick={insertCitation} />
        <ToolButton label={t('insert.crossReference')} keys="Mod+Alt+R" icon="xref" disabled={!editor} onClick={insertCrossReference} />
        <ToolButton label={t('insert.formula')} keys="Mod+Alt+M" icon="formula" disabled={!editor} onClick={insertFormula} />
        <ToolButton label={t('insert.link')} keys="Mod+K" icon="link" disabled={!editor} onClick={insertLink} />
      </div>
      <div className="table-options">
        <SelectField row label={t('table.headerRows')} value={table.headerRows} options={Array.from({ length: Math.min(4, table.rows.length) + 1 }, (_, n) => ({ value: n, label: String(n) }))} onChange={(v) => change('header', (x) => ({ ...x, headerRows: v }))} />
        <SelectField row label={t('table.lines')} value={table.lines ?? ''} options={[{ value: '', label: t('table.lines.master') }, ...(['three', 'rows', 'grid'] as const).map((value) => ({ value, label: t(LINES[value]) }))]} onChange={(v) => change('lines', ({ lines: _, ...x }) => (v ? { ...x, lines: v as 'three' } : x))} />
        <NumberField row label={t('table.columnWidth', { n: column + 1 })} unit="%" min={2} max={96} step={1} value={Math.round((table.columns[column]! / total) * 100)} onChange={(v) => change(`width.${column}`, (x) => setWidth(x, column, v / 100))} />
      </div>
      <div className="table-scroll">
        <table className="cells">
          <colgroup>
            {table.columns.map((width, i) => (
              <col key={i} style={{ width: `${(width / total) * 100}%` }} />
            ))}
          </colgroup>
          <tbody>
            {table.rows.map((_, y) => (
              <tr key={y} className={y < table.headerRows ? 'is-header' : undefined}>
                {cells
                  .filter((c) => c.row === y)
                  .map((c) => (
                    <td key={c.column} rowSpan={c.rows} colSpan={c.columns} className={c === active ? 'is-active' : undefined} style={{ textAlign: c.cell.align === 'decimal' ? 'center' : c.cell.align }} onFocus={() => setAt({ row: c.row, column: c.column })} onPointerDown={() => setAt({ row: c.row, column: c.column })}>
                      <RichField bare breaks label={t('table.cell', { row: c.row + 1, column: c.column + 1 })} value={c.cell.content} onChange={(content) => editCell(`cell.${c.row}.${c.column}`, c, (cell) => ({ ...cell, content }))} />
                    </td>
                  ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="field-note">{t('table.hint')}</p>
    </Dialog>
  );
}

/** Gives one column a share of the width; the others keep their proportions. */
function setWidth(table: Table, column: number, share: number): Table {
  if (table.columns.length < 2) return table;
  const rest = table.columns.reduce((sum, w, i) => (i === column ? sum : sum + w), 0);
  return { ...table, columns: table.columns.map((w, i) => (i === column ? (rest * share) / (1 - share) : w)) };
}

/** The same alignment for every cell of a column except the head. */
function alignColumn(table: Table, column: number, align: (typeof ALIGN)[number]): Table {
  const chosen = new Set(placed(table).filter((c) => c.column === column && c.row >= table.headerRows).map((c) => c.cell));
  return { ...table, rows: table.rows.map((row) => row.map((cell) => { if (!chosen.has(cell)) return cell; const { align: _, ...rest } = cell; return align === 'left' ? rest : { ...rest, align }; })) };
}

const MAX_TABLE_ROWS = 2_000;
export function TableImportDialog({ id }: { id: string }) {
  const t = useT();
  const [text, setText] = useState('');
  const rows = useMemo(() => readDelimited(text), [text]);
  const columns = Math.max(0, ...rows.map((r) => r.length));
  const usable = rows.length > 0 && rows.length <= MAX_TABLE_ROWS && columns <= MAX_COLUMNS;
  const open = async () => {
    const file = await pickFile('.csv,.tsv,.txt,text/csv');
    if (file) setText(await file.text());
  };
  const submit = () => {
    if (!usable) return;
    useUi.getState().show(null);
    editArticle(`body.${id}.import.${Date.now()}`, (a) => {
      const at = a.body.findIndex((b) => b.id === id);
      const table = a.body[at];
      if (table?.type === 'table') a.body[at] = fillTable(table, rows);
    });
  };
  return (
    <Dialog
      size="wide"
      title={t('table.import.title')}
      onSubmit={submit}
      actions={
        <>
          <CancelButton />
          <button type="submit" className="btn btn-primary" disabled={!usable}>
            {t('table.import.apply')}
          </button>
        </>
      }
    >
      <button type="button" className="btn" onClick={() => void open()}>
        <Icon name="open" />
        {t('table.import.file')}
      </button>
      <TextAreaField label={t('table.import.paste')} rows={10} maxLength={2_000_000} value={text} onChange={setText} />
      <p className={`field-note${text.trim() && !usable ? ' is-error' : ''}`} role="status">
        {!text.trim() ? '' : usable ? t('table.import.size', { rows: rows.length, columns }) : t('table.import.failed', { n: MAX_COLUMNS })}
      </p>
    </Dialog>
  );
}
