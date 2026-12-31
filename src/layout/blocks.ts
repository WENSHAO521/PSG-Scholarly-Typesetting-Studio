import { isEmpty, isTextBlock, type ArticlePart, type Block, type BlockOf, type Inline, type TextBlock } from '../document/model';
import { placed } from '../document/table';
import { listMarkers } from '../document/numbering';
import type { HeadingStyle } from '../master/model';
import { INK, MUTED, referencesIn, type Context, type FlowBlock, type FlowItem, type FlowLines } from './context';
import type { Line, PageItem } from './model';
import type { ParagraphOptions } from './paragraph';
import { PX_PER_PT } from './units';

/** How a run of blocks is set. The body, the abstract and the statements differ only in this. */
export interface FlowLook {
  size: number;
  leading: number;
  align: ParagraphOptions['align'];
  x: number;
  width: number;
  /** First-line indent in points. */
  indent: number;
  indentAfterHeading: boolean;
  gap: number;
  headings: 'body' | 'run-in';
  source: (block: Block) => ArticlePart;
  imagePlaceholder: string;
}

export function flowBlocks(context: Context, blocks: readonly Block[], look: FlowLook): FlowItem[] {
  const markers = listMarkers(blocks);
  const items: FlowItem[] = [];
  blocks.forEach((block, i) => {
    switch (block.type) {
      case 'figure':
        items.push(...figure(context, block, look));
        break;
      case 'table':
        items.push(...table(context, block, look));
        break;
      case 'equation':
        if (block.tex.trim()) items.push(equation(context, block, look));
        break;
      case 'heading':
        if (!isEmpty(block.content)) items.push(look.headings === 'body' ? heading(context, block, look) : runInHeading(context, block, look));
        break;
      default:
        if (!isEmpty(block.content)) items.push(textBlock(context, block, blocks[i - 1], blocks[i + 1], markers.get(block.id), look));
    }
  });
  return items;
}

function heading(context: Context, block: BlockOf<'heading'>, look: FlowLook): FlowLines {
  const { style, numbering, words } = context;
  const { headings, fonts } = style;
  const shape: HeadingStyle = headings[`h${Math.min(3, block.level) as 1 | 2 | 3}`];
  const plainNumber = numbering.headings.get(block.id);
  // Appendices carry their letter whatever the numbering of sections.
  const number = plainNumber && /^[A-Z]/.test(plainNumber) ? (block.level === 1 ? words.appendix(plainNumber) : plainNumber) : headings.numbering === 'decimal' ? plainNumber : undefined;
  const base = { weight: shape.weight, italic: shape.italic };
  const lines = context.cache.get(block, context.cacheKey, `${number ?? ''}|${referencesIn(context, block.content)}`, () =>
    context.lines([...(number ? [{ text: `${number}\u2002`, style: context.text(fonts.heading, shape.size, { weight: shape.weight }) }] : []), ...context.runs(block.content, fonts.heading, shape.size, base)], { align: shape.align, width: look.width }),
  );
  return { type: 'lines', lines, leading: shape.size * 1.35, size: shape.size, x: look.x, color: block.level === 1 ? style.accent : INK, keepWithNext: true, before: shape.before, after: shape.after, source: look.source(block) };
}

function runInHeading(context: Context, block: BlockOf<'heading'>, look: FlowLook): FlowLines {
  const lines = context.lines(context.runs(block.content, context.style.fonts.heading, look.size, { weight: 700 }), { align: 'left', width: look.width });
  return { type: 'lines', lines, leading: look.size * look.leading, size: look.size, x: look.x, color: INK, keepWithNext: true, before: 4, after: 0, source: look.source(block) };
}

function textBlock(context: Context, block: Exclude<TextBlock, { type: 'heading' }>, previous: Block | undefined, next: Block | undefined, markerText: string | undefined, look: FlowLook): FlowLines {
  const { body } = context.style.fonts;
  const quote = block.type === 'quote';
  const size = quote ? look.size * 0.95 : look.size;
  const item = block.type === 'listItem' ? block : null;
  const inset = quote ? look.size * 2 : item ? look.size * (0.6 + 1.7 * item.level) : 0;
  const indented = block.type === 'paragraph' && (previous?.type === 'paragraph' || (look.indentAfterHeading && previous?.type !== 'equation'));
  const lines = context.cache.get(block, context.cacheKey, [look.size, look.width, indented, referencesIn(context, block.content)].join('|'), () =>
    context.lines(context.runs(block.content, body, size), { align: look.align, width: look.width - inset * (quote ? 2 : 1), indent: indented ? look.indent : 0 }),
  );
  const outside = Math.max(look.gap, size * (quote ? 0.6 : 0.35));
  const before = item ? (previous?.type === 'listItem' ? look.gap / 2 : outside) : quote ? outside : look.gap;
  const after = item ? (next?.type === 'listItem' ? look.gap / 2 : outside) : quote ? outside : look.gap;
  let marker: FlowLines['marker'];
  if (item && markerText) {
    const [line] = context.lines([{ text: markerText, style: context.text(body, size) }]);
    // Numbers end where the text begins, so 9. and 10. line up.
    if (line) marker = { line, x: look.x + inset - line.width - size * 0.45 };
  }
  return { type: 'lines', lines, leading: size * look.leading, size, x: look.x + inset, color: INK, before, after, source: look.source(block), marker };
}

/** `Figure 1` in bold, then the caption. */
function captionLines(context: Context, label: string | undefined, caption: readonly Inline[], look: FlowLook): Line[] {
  const { fonts } = context.style;
  const size = captionSize(look);
  const runs = [...(label ? [{ text: `${label}${isEmpty(caption) ? '' : '\u2002'}`, style: context.text(fonts.heading, size, { weight: 700 }) }] : []), ...(isEmpty(caption) ? [] : context.runs(caption, fonts.body, size))];
  return context.lines(runs, { width: look.width, align: 'left' });
}
const captionSize = (look: FlowLook) => look.size * 0.88;

function linesAt(lines: readonly Line[], x: number, y: number, options: { size: number; leading: number; color?: string; source?: ArticlePart; centreIn?: number }): PageItem[] {
  let top = y;
  return lines.map((line) => {
    const { up, height } = lineBox(line, options);
    const item: PageItem = { type: 'text', x: options.centreIn ? x + (options.centreIn - line.width) / 2 : x, y: top + up, line, color: options.color ?? INK, source: options.source };
    top += height;
    return item;
  });
}

/** Distance from the top of a line to its baseline, and its height. Tall formulas push neighbouring lines apart. */
export function lineBox(line: Line, { leading, size }: { leading: number; size: number }): { up: number; height: number } {
  // Text is centred in its line spacing, taking ascent and descent as 0.8 and 0.2 of the size.
  const up = (leading - size) / 2 + size * 0.8;
  const above = Math.max(0, (line.ascent ?? 0) + 1 - up);
  const below = Math.max(0, (line.descent ?? 0) + 1 - (leading - up));
  return { up: up + above, height: leading + above + below };
}
export const linesHeight = (lines: readonly Line[], metrics: { leading: number; size: number }) => lines.reduce((sum, line) => sum + lineBox(line, metrics).height, 0);
const notesOf = (lines: readonly Line[]) => lines.flatMap((l) => l.notes ?? []);

// ----------------------------------------------------------------- figure

const IMAGE_GAP = 8;

function figure(context: Context, block: BlockOf<'figure'>, look: FlowLook): FlowItem[] {
  const source = look.source(block);
  const size = captionSize(look);
  const metrics = { size, leading: size * 1.4 };
  const caption = captionLines(context, context.numbering.labels.get(block.id), block.caption, look);
  const captionHeight = linesHeight(caption, metrics);
  const room = context.bottom - context.top - captionHeight - 12;
  // Pixels count as 1/96 inch, as in Word. Pictures are only ever made smaller.
  const natural = block.images.map((image) => {
    const width = image.width / PX_PER_PT;
    const scale = Math.min(1, look.width / width);
    return { image, width: width * scale, height: (image.height / PX_PER_PT) * scale };
  });
  const rows: (typeof natural)[] = [];
  for (const image of natural) {
    const row = rows.at(-1);
    if (row && row.reduce((sum, i) => sum + i.width + IMAGE_GAP, image.width) <= look.width) row.push(image);
    else rows.push([image]);
  }
  const rowHeight = (row: typeof natural) => Math.max(...row.map((i) => i.height));
  const total = rows.reduce((sum, row) => sum + rowHeight(row), IMAGE_GAP * Math.max(0, rows.length - 1));
  const shrink = Math.min(1, room / Math.max(1, total));
  const imagesHeight = block.images.length ? total * shrink : 64;
  const [placeholder] = context.lines([{ text: look.imagePlaceholder, style: context.text(context.style.fonts.body, size) }]);
  const single = caption.length === 1;
  return [
    {
      type: 'block',
      before: look.size,
      after: look.size,
      height: imagesHeight + (caption.length ? 6 + captionHeight : 0),
      source,
      notes: notesOf(caption),
      draw: (y) => {
        const items: PageItem[] = [];
        let top = y;
        for (const row of rows) {
          let x = look.x + (look.width - (row.reduce((sum, i) => sum + i.width, 0) * shrink + IMAGE_GAP * (row.length - 1))) / 2;
          const height = rowHeight(row) * shrink;
          for (const { image, ...at } of row) {
            items.push({ type: 'image', x, y: top + height - at.height * shrink, width: at.width * shrink, height: at.height * shrink, resource: image.resource, source });
            x += at.width * shrink + IMAGE_GAP;
          }
          top += height + IMAGE_GAP * shrink;
        }
        if (!rows.length) {
          items.push({ type: 'frame', x: look.x, y, width: look.width, height: imagesHeight, color: MUTED, source });
          if (placeholder) items.push({ type: 'text', x: look.x + (look.width - placeholder.width) / 2, y: y + imagesHeight / 2 + size * 0.3, line: placeholder, color: MUTED, placeholder: true, source });
        }
        return [...items, ...linesAt(caption, look.x, y + imagesHeight + 6, { ...metrics, source, centreIn: single ? look.width : undefined })];
      },
    },
  ];
}

// --------------------------------------------------------------- equation

function equation(context: Context, block: BlockOf<'equation'>, look: FlowLook): FlowBlock {
  const { fonts } = context.style;
  const label = context.numbering.labels.get(block.id);
  const [number] = label ? context.lines([{ text: label, style: context.text(fonts.body, look.size) }]) : [];
  const box = context.cache.get(block, context.cacheKey, `${label}|${look.width}|${look.size}`, () => {
    const room = look.width - (number ? 2 * (number.width + 8) : 0);
    let size = look.size;
    let set = context.math(block.tex, fonts.body, size, true);
    // A long formula is set a little smaller rather than run into the margin.
    while (set.width > room && size > look.size * 0.6) set = context.math(block.tex, fonts.body, (size *= 0.92), true);
    return set;
  });
  const source = look.source(block);
  const { ascent, descent, width, fragments, shapes } = box;
  return {
    type: 'block',
    before: look.size * 0.7,
    after: look.size * 0.7,
    height: ascent + descent,
    source,
    draw: (y) => [
      { type: 'text', x: look.x + Math.max(0, (look.width - width) / 2), y: y + ascent, line: { fragments, shapes, width }, color: INK, source },
      ...(number ? [{ type: 'text' as const, x: look.x + look.width - number.width, y: y + ascent, line: number, color: INK, source }] : []),
    ],
  };
}

// ------------------------------------------------------------------ table

interface SetCell {
  x: number;
  width: number;
  row: number;
  rows: number;
  lines: Line[];
}

const CELL = { x: 4, y: 3 };

function table(context: Context, block: BlockOf<'table'>, look: FlowLook): FlowItem[] {
  const { style } = context;
  const source = look.source(block);
  const size = look.size * (block.columns.length > 8 ? 0.74 : 0.86);
  const metrics = { size, leading: size * 1.32 };
  const variant = [look.width, look.size, block.rows.flat().map((c) => referencesIn(context, c.content)).join()].join('|');
  const { cells, heights } = context.cache.get(block, context.cacheKey, variant, () => {
    const sum = block.columns.reduce((a, b) => a + b, 0);
    const edges = [0];
    for (const column of block.columns) edges.push(edges.at(-1)! + (column / sum) * look.width);
    const set = placed(block).map(({ column, columns, row, rows, cell }): SetCell => {
      const width = (edges[column + columns] ?? look.width) - (edges[column] ?? look.width);
      const head = row < block.headerRows;
      const inner = Math.max(size, width - 2 * CELL.x);
      const lines = context.lines(context.runs(cell.content, style.fonts.body, size, { weight: head ? 700 : 400 }), { width: inner, align: cell.align === 'center' ? 'center' : 'left' });
      if (cell.align === 'right') for (const line of lines) shiftRight(line, inner);
      return { x: (edges[column] ?? look.width) + CELL.x, width, row, rows, lines };
    });
    const rowHeights = block.rows.map(() => metrics.leading + 2 * CELL.y);
    // Cells in one row first; then spanning cells stretch the last row they reach.
    for (const cell of set.toSorted((a, b) => a.rows - b.rows)) {
      const need = linesHeight(cell.lines, metrics) + 2 * CELL.y;
      const have = rowHeights.slice(cell.row, cell.row + cell.rows).reduce((a, b) => a + b, 0);
      if (need > have) rowHeights[cell.row + cell.rows - 1]! += need - have;
    }
    return { cells: set, heights: rowHeights };
  });

  const range = (from: number, to: number) => {
    const inside = cells.filter((c) => c.row >= from && c.row < to);
    return {
      height: heights.slice(from, to).reduce((a, b) => a + b, 0),
      notes: inside.flatMap((c) => notesOf(c.lines)),
      draw: (y: number): PageItem[] => inside.flatMap((c) => linesAt(c.lines, look.x + c.x, y + heights.slice(from, c.row).reduce((a, b) => a + b, 0) + CELL.y, { ...metrics, source })),
    };
  };
  const rule = (thickness: number, before = 0, after = 0): FlowItem => ({ type: 'rule', x: look.x, width: look.width, thickness, color: INK, before, after, source });

  // Rows joined by a spanning cell cannot be parted.
  const ends = heights.map((_, row) => !cells.some((c) => c.row <= row && c.row + c.rows - 1 > row));
  let head = Math.min(block.headerRows, block.rows.length);
  while (head > 0 && head < block.rows.length && !ends[head - 1]) head += 1;
  const header = head > 0 && head < block.rows.length ? range(0, head) : null;
  const items: FlowItem[] = [];
  const labelText = context.numbering.labels.get(block.id);
  const caption = captionLines(context, labelText, block.caption, look);
  const small = captionSize(look);
  if (caption.length) items.push({ type: 'lines', lines: caption, leading: small * 1.4, size: small, x: look.x, color: INK, before: look.size, after: 4, keepWithNext: true, source });
  items.push({ ...rule(0.9, caption.length ? 0 : look.size), keepWithNext: true });
  let from = 0;
  if (header) {
    items.push({ type: 'block', before: 0, after: 0, keepWithNext: true, source, ...header }, { ...rule(0.5), keepWithNext: true });
    from = head;
  }
  const repeat = header && {
    height: header.height + 1.4,
    draw: (y: number): PageItem[] => [
      { type: 'rule', x: look.x, y, width: look.width, thickness: 0.9, color: INK, source },
      ...header.draw(y + 0.9),
      { type: 'rule', x: look.x, y: y + 0.9 + header.height, width: look.width, thickness: 0.5, color: INK, source },
    ],
  };
  for (let row = from; row < block.rows.length; row++) {
    if (!ends[row] && row < block.rows.length - 1) continue;
    const part = range(from, row + 1);
    const inside = cells.filter((c) => c.row >= from && c.row <= row);
    items.push({ type: 'block', before: 0, after: 0, source, ...part, ...(repeat && { repeat }), ...(from === row && { split: splitRow(inside, metrics, look.x, source) }) });
    from = row + 1;
  }
  const notes = isEmpty(block.notes) ? [] : context.lines(context.runs(block.notes, style.fonts.body, small * 0.94), { width: look.width });
  items.push(rule(0.9, 0, notes.length ? 3 : look.size));
  if (notes.length) items.push({ type: 'lines', lines: notes, leading: small * 1.3, size: small * 0.94, x: look.x, color: INK, before: 0, after: look.size, source });
  return items;
}

/** Divides a row whose cells hold more than a page of text between lines. */
function splitRow(cells: readonly SetCell[], metrics: { size: number; leading: number }, left: number, source: ArticlePart): (room: number) => [FlowBlock, FlowBlock] | null {
  const block = (parts: readonly SetCell[]): FlowBlock => ({
    type: 'block',
    before: 0,
    after: 0,
    source,
    height: Math.max(...parts.map((c) => linesHeight(c.lines, metrics))) + 2 * CELL.y,
    notes: parts.flatMap((c) => notesOf(c.lines)),
    draw: (y) => parts.flatMap((c) => linesAt(c.lines, left + c.x, y + CELL.y, { ...metrics, source })),
    split: splitRow(parts, metrics, left, source),
  });
  return (room) => {
    const cut = cells.map((cell) => {
      let used = 2 * CELL.y;
      const at = cell.lines.findIndex((line) => (used += lineBox(line, metrics).height) > room);
      return at < 0 ? cell.lines.length : at;
    });
    if (!cut.some((n) => n > 0)) return null;
    return [block(cells.map((c, i) => ({ ...c, lines: c.lines.slice(0, cut[i]) }))), block(cells.map((c, i) => ({ ...c, lines: c.lines.slice(cut[i]) })))];
  };
}

function shiftRight(line: Line, width: number) {
  const by = width - line.width;
  if (by <= 0) return;
  for (const part of [...line.fragments, ...(line.shapes ?? [])]) part.x += by;
  line.width = width;
}

/** Text the block would show, to tell whether there is anything to set. */
export const hasBlocks = (blocks: readonly Block[]) => blocks.some((b) => (isTextBlock(b) ? !isEmpty(b.content) : b.type !== 'equation' || b.tex.trim() !== ''));
