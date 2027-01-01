import type { BlockOf, Cell } from './model';

/** The grid of a table and changes to it. Cells that reach beyond a removed row or column only shrink. */

type Table = BlockOf<'table'>;
interface Placed {
  cell: Cell;
  row: number;
  column: number;
  rows: number;
  columns: number;
}

/** Every cell with its place in the full grid, spans cut to what the grid has. */
export function placed({ rows, columns }: Pick<Table, 'rows' | 'columns'>): Placed[] {
  const taken = new Set<string>();
  return rows.flatMap((cells, row) => {
    let column = 0;
    return cells.map((cell) => {
      while (taken.has(`${row}:${column}`)) column += 1;
      const place = { cell, row, column, rows: Math.min(cell.rowSpan ?? 1, rows.length - row), columns: Math.max(1, Math.min(cell.colSpan ?? 1, columns.length - column)) };
      for (let y = 0; y < place.rows; y++) for (let x = 0; x < place.columns; x++) taken.add(`${row + y}:${column + x}`);
      column += place.columns;
      return place;
    });
  });
}

function rebuild(table: Table, cells: Placed[], rowCount: number, columns: number[]): Table {
  const rows: Cell[][] = Array.from({ length: rowCount }, () => []);
  const sorted = [...cells].sort((a, b) => a.row - b.row || a.column - b.column);
  for (const { cell, row, rows: rowSpan, columns: colSpan } of sorted) {
    const { colSpan: _c, rowSpan: _r, ...rest } = cell;
    rows[row]!.push({ ...rest, ...(colSpan > 1 && { colSpan }), ...(rowSpan > 1 && { rowSpan }) });
  }
  return { ...table, columns, rows, headerRows: Math.min(table.headerRows, rowCount) };
}

/** A new empty row before `at`, or at the end. Cells that span across the place grow. */
export function insertRow(table: Table, at: number): Table {
  const width = table.columns.length;
  const cells = placed(table).map((p) => (p.row >= at ? { ...p, row: p.row + 1 } : p.row + p.rows > at ? { ...p, rows: p.rows + 1 } : p));
  const covered = new Set(cells.flatMap((p) => (p.row < at && p.row + p.rows > at ? Array.from({ length: p.columns }, (_, x) => p.column + x) : [])));
  for (let column = 0; column < width; column++) if (!covered.has(column)) cells.push({ cell: { content: [] }, row: at, column, rows: 1, columns: 1 });
  const next = rebuild(table, cells, table.rows.length + 1, table.columns);
  return at < table.headerRows ? { ...next, headerRows: table.headerRows + 1 } : next;
}

export function insertColumn(table: Table, at: number): Table {
  const cells = placed(table).map((p) => (p.column >= at ? { ...p, column: p.column + 1 } : p.column + p.columns > at ? { ...p, columns: p.columns + 1 } : p));
  const covered = new Set(cells.flatMap((p) => (p.column < at && p.column + p.columns > at ? Array.from({ length: p.rows }, (_, y) => p.row + y) : [])));
  table.rows.forEach((_, row) => {
    if (!covered.has(row)) cells.push({ cell: { content: [] }, row, column: at, rows: 1, columns: 1 });
  });
  const average = table.columns.reduce((a, b) => a + b, 0) / table.columns.length;
  return rebuild(table, cells, table.rows.length, [...table.columns.slice(0, at), average, ...table.columns.slice(at)]);
}

export function removeRow(table: Table, at: number): Table {
  if (table.rows.length < 2) return table;
  const cells = placed(table).flatMap((p): Placed[] => {
    if (p.row > at) return [{ ...p, row: p.row - 1 }];
    if (p.row + p.rows <= at) return [p];
    return p.rows > 1 ? [{ ...p, rows: p.rows - 1 }] : [];
  });
  const next = rebuild(table, cells, table.rows.length - 1, table.columns);
  return at < table.headerRows ? { ...next, headerRows: table.headerRows - 1 } : next;
}

export function removeColumn(table: Table, at: number): Table {
  if (table.columns.length < 2) return table;
  const cells = placed(table).flatMap((p): Placed[] => {
    if (p.column > at) return [{ ...p, column: p.column - 1 }];
    if (p.column + p.columns <= at) return [p];
    return p.columns > 1 ? [{ ...p, columns: p.columns - 1 }] : [];
  });
  return rebuild(table, cells, table.rows.length, table.columns.filter((_, i) => i !== at));
}

/** Joins a cell with its neighbour to the right or below; both texts stay. Null when their edges do not line up. */
export function mergeCell(table: Table, row: number, column: number, direction: 'right' | 'down'): Table | null {
  const cells = placed(table);
  const own = cells.find((p) => p.row === row && p.column === column);
  if (!own) return null;
  const other = cells.find((p) => (direction === 'right' ? p.row === own.row && p.column === own.column + own.columns && p.rows === own.rows : p.column === own.column && p.row === own.row + own.rows && p.columns === own.columns));
  if (!other) return null;
  const content = [...own.cell.content, ...(own.cell.content.length && other.cell.content.length ? [{ text: '\n' }] : []), ...other.cell.content];
  const joined: Placed = { ...own, cell: { ...own.cell, content }, rows: own.rows + (direction === 'down' ? other.rows : 0), columns: own.columns + (direction === 'right' ? other.columns : 0) };
  return rebuild(table, [...cells.filter((p) => p !== own && p !== other), joined], table.rows.length, table.columns);
}

/** Undoes a span: the text stays in the first cell. */
export function splitCell(table: Table, row: number, column: number): Table | null {
  const cells = placed(table);
  const own = cells.find((p) => p.row === row && p.column === column);
  if (!own || (own.rows === 1 && own.columns === 1)) return null;
  const parts = Array.from({ length: own.rows * own.columns }, (_, i): Placed => ({ cell: i ? { content: [] } : own.cell, row: own.row + Math.floor(i / own.columns), column: own.column + (i % own.columns), rows: 1, columns: 1 }));
  return rebuild(table, [...cells.filter((p) => p !== own), ...parts], table.rows.length, table.columns);
}
