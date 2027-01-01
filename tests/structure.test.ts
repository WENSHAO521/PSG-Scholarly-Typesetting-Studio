import { describe, expect, it } from 'vitest';
import { inlineText, type Block, type BlockOf } from '../src/document/model';
import { addSection, moveSection, removeSection, sectionOf, shiftSection } from '../src/document/sections';
import { insertColumn, insertRow, mergeCell, placed, removeColumn, removeRow, splitCell } from '../src/document/table';

const h = (id: string, level: 1 | 2 | 3 | 6, appendix?: true): Block => ({ id, type: 'heading', level, content: [{ text: id }], ...(appendix && { appendix }) });
const t = (id: string): Block => ({ id, type: 'paragraph', content: [{ text: id }] });
const ids = (body: readonly Block[] | null) => body?.map((b) => (b.type === 'heading' ? `${b.id}/${b.level}${b.appendix ? '*' : ''}` : b.id)).join(' ');
const body = [t('intro'), h('A', 1), t('a'), h('A1', 2), t('a1'), h('A2', 2), t('a2'), h('B', 1), t('b')];

describe('sections', () => {
  it('move with everything under them', () => {
    expect(ids(moveSection(body, 'A', 1))).toBe('intro B/1 b A/1 a A1/2 a1 A2/2 a2');
    expect(ids(moveSection(body, 'B', -1))).toBe('intro B/1 b A/1 a A1/2 a1 A2/2 a2');
    expect(ids(moveSection(body, 'A2', -1))).toBe('intro A/1 a A2/2 a2 A1/2 a1 B/1 b');
    expect(moveSection(body, 'A1', -1)).toBeNull();
    expect(moveSection(body, 'A2', 1)).toBeNull();
    expect(moveSection(body, 'a', 1)).toBeNull();
  });

  it('change level together', () => {
    expect(ids(shiftSection(body, 'A', 1))).toBe(undefined);
    expect(ids(shiftSection(body, 'B', 1))).toBe('intro A/1 a A1/2 a1 A2/2 a2 B/2 b');
    expect(ids(shiftSection(body, 'A1', -1))).toBe('intro A/1 a A1/1 a1 A2/2 a2 B/1 b');
    expect(shiftSection(body, 'A', -1)).toBeNull();
    expect(shiftSection([h('X', 1), h('Y', 6)], 'Y', 1)).toBeNull();
  });

  it('are removed and added', () => {
    expect(ids(removeSection(body, 'A'))).toBe('intro B/1 b');
    expect(removeSection([h('A', 1), t('a')], 'A')).toMatchObject([{ type: 'paragraph', content: [] }]);
    const added = addSection(body, 'a1');
    expect(added.body[5]).toMatchObject({ id: added.id, type: 'heading', level: 2 });
    expect(added.body).toHaveLength(body.length + 2);
    expect(sectionOf(body, 'a2')).toBe('A2');
    expect(sectionOf(body, 'intro')).toBeNull();
  });

  it('keep appendices at the end', () => {
    const with2 = [h('A', 1), h('B', 1), h('X', 1, true), h('Y', 1, true)];
    expect(moveSection(with2, 'B', 1)).toBeNull();
    expect(ids(moveSection(with2, 'X', 1))).toBe('A/1 B/1 Y/1* X/1*');
    expect(ids(addSection(with2, null).body.filter((b) => b.type === 'heading').slice(2))).toMatch(/\/1 X\/1\* Y\/1\*$/);
    expect(ids(shiftSection(with2, 'Y', 1))).toBe('A/1 B/1 X/1* Y/2');
  });
});

describe('tables', () => {
  const cell = (text: string, spans: { colSpan?: number; rowSpan?: number } = {}) => ({ content: [{ text }], ...spans });
  const table: BlockOf<'table'> = {
    id: 't',
    type: 'table',
    caption: [],
    columns: [1, 1, 1],
    headerRows: 1,
    rows: [[cell('a', { rowSpan: 2 }), cell('b', { colSpan: 2 })], [cell('c'), cell('d')], [cell('e'), cell('f'), cell('g')]],
    notes: [],
  };
  const show = (x: BlockOf<'table'> | null) => x?.rows.map((row) => row.map((c) => `${inlineText(c.content)}${c.colSpan ? `>${c.colSpan}` : ''}${c.rowSpan ? `v${c.rowSpan}` : ''}`).join('|'));
  /** Every place of the grid is covered exactly once. */
  const whole = (x: BlockOf<'table'>) => placed(x).reduce((sum, p) => sum + p.rows * p.columns, 0) === x.rows.length * x.columns.length;

  it.each([
    ['row through a span', () => insertRow(table, 1), ['av3|b>2', '|', 'c|d', 'e|f|g']],
    ['row at the end', () => insertRow(table, 3), ['av2|b>2', 'c|d', 'e|f|g', '||']],
    ['column through a span', () => insertColumn(table, 2), ['av2|b>3', 'c||d', 'e|f||g']],
    ['first column', () => insertColumn(table, 0), ['|av2|b>2', '|c|d', '|e|f|g']],
    ['without the first row', () => removeRow(table, 0), ['a|c|d', 'e|f|g']],
    ['without the second row', () => removeRow(table, 1), ['a|b>2', 'e|f|g']],
    ['without the last column', () => removeColumn(table, 2), ['av2|b', 'c', 'e|f']],
    ['joined to the right', () => mergeCell(table, 2, 0, 'right'), ['av2|b>2', 'c|d', 'e\nf>2|g']],
    ['joined downwards', () => mergeCell(table, 1, 1, 'down'), ['av2|b>2', 'c\nfv2|d', 'e|g']],
    ['split', () => splitCell(table, 0, 0), ['a|b>2', '|c|d', 'e|f|g']],
  ] as const)('%s', (_, change, expected) => {
    const next = change()!;
    expect(show(next)).toEqual(expected);
    expect(whole(next)).toBe(true);
    expect(next.columns.every((w) => w > 0)).toBe(true);
  });

  it('refuses joins whose edges do not line up, and never removes the last row or column', () => {
    expect(mergeCell(table, 0, 0, 'right')).toBeNull();
    expect(mergeCell(table, 0, 1, 'down')).toBeNull();
    expect(splitCell(table, 1, 1)).toBeNull();
    const one = { ...table, columns: [1], rows: [[cell('x')]] };
    expect([removeRow(one, 0), removeColumn(one, 0)]).toEqual([one, one]);
  });
});
