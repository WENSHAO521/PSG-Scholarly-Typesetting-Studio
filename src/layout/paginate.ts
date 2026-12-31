import type { ArticlePart } from '../document/model';
import { lineBox, linesHeight } from './blocks';
import { MUTED, type Context, type FlowBlock, type FlowItem, type FlowLines } from './context';
import type { LayoutResult, Line, Page } from './model';
import { A4 } from './units';

/** Space above the footnotes, with the short rule in its middle. */
const NOTE_GAP = 14;
/** Footnotes carried over from the page before leave at least this much of a page to the text. */
const MAX_NOTE_SHARE = 0.6;

const idOf = (part: ArticlePart | undefined) => (typeof part === 'object' ? Object.values(part)[0] : part);

/**
 * Fills the flow into pages. Footnotes are placed with the line that refers to them; one that does not fit
 * begins there with at least two lines and goes on at the foot of the next page.
 */
export function paginate(flow: readonly FlowItem[], context: Context, note: (id: string) => FlowLines | null): LayoutResult {
  const { article, top, bottom } = context;
  const pages: Page[] = [];
  const pageOfBlock = new Map<string, number>();
  const placed = new Set<string>();
  let page!: Page;
  let y = 0;
  let pendingGap = 0;
  let empty = true;
  let foot: { item: FlowLines; line: Line; first: boolean }[] = [];
  let footHeight = 0;
  let carried: typeof foot = [];

  const footLine = (entry: (typeof foot)[number]) => lineBox(entry.line, entry.item).height;
  const addFoot = (entry: (typeof foot)[number]) => {
    footHeight += (foot.length ? 0 : NOTE_GAP) + footLine(entry);
    foot.push(entry);
  };
  const finish = () => {
    let at = bottom - footHeight + NOTE_GAP;
    if (foot.length) page.items.push({ type: 'rule', x: context.left, y: at - NOTE_GAP / 2, width: context.width / 4, thickness: 0.5, color: MUTED });
    for (const entry of foot) {
      const { item, line, first } = entry;
      const { up, height } = lineBox(line, item);
      if (first && item.marker) page.items.push({ type: 'text', x: item.marker.x, y: at + up, line: item.marker.line, color: item.color, source: item.source });
      page.items.push({ type: 'text', x: item.x, y: at + up, line, color: item.color, source: item.source });
      at += height;
    }
  };
  const newPage = () => {
    if (pages.length) finish();
    page = { number: article.publication.firstPage + pages.length, items: [] };
    pages.push(page);
    y = top;
    pendingGap = 0;
    empty = true;
    foot = [];
    footHeight = 0;
    const waiting = carried;
    carried = [];
    for (const entry of waiting) {
      // At least one line, however tall, so that the notes come to an end.
      if (!carried.length && (!foot.length || footHeight + NOTE_GAP + footLine(entry) <= (bottom - top) * MAX_NOTE_SHARE)) addFoot(entry);
      else carried.push(entry);
    }
  };

  const fresh = (ids: readonly string[] | undefined) => (ids ?? []).filter((id) => !placed.has(id));
  /** Room the notes of a line need at the very least. */
  const noteNeed = (ids: readonly string[] | undefined) => {
    if (carried.length) return 0;
    let need = 0;
    for (const id of fresh(ids)) {
      const item = note(id);
      if (item) need += linesHeight(item.lines.slice(0, 2), item);
    }
    return need && need + (foot.length ? 0 : NOTE_GAP);
  };
  /** Sets the notes of what has just been placed, with `y` already below it. */
  const placeNotes = (ids: readonly string[] | undefined) => {
    for (const id of fresh(ids)) {
      placed.add(id);
      const item = note(id);
      if (!item) continue;
      item.lines.forEach((line, i) => {
        const entry = { item, line, first: i === 0 };
        const fits = y + footHeight + (foot.length ? 0 : NOTE_GAP) + footLine(entry) <= bottom + 0.01;
        if (carried.length || (!fits && (i > 0 || foot.length || !empty))) carried.push(entry);
        else addFoot(entry);
      });
      pageOfBlock.set(id, pages.length - 1);
    }
  };
  const limit = () => bottom - footHeight + 0.01;
  const spaceBefore = (item: FlowItem) => (empty ? 0 : Math.max(pendingGap, item.before));
  const mark = (item: FlowItem) => {
    const id = idOf(item.source);
    if (id && !pageOfBlock.has(id)) pageOfBlock.set(id, pages.length - 1);
  };

  /** Height that must fit for an item to start here: headings take the first lines of what follows with them. */
  const needed = (index: number): number => {
    const item = flow[index]!;
    let own: number;
    if (item.type === 'rule') own = item.thickness;
    else if (item.type === 'block') own = item.height + noteNeed(item.notes);
    else {
      // Two or three lines cannot be divided without a widow or an orphan (see linesToTake).
      const first = item.keepWithNext ? item.lines : item.lines.slice(0, item.lines.length > 3 ? 2 : 3);
      own = linesHeight(first, item) + noteNeed(first.flatMap((l) => l.notes ?? []));
    }
    const next = flow[index + 1];
    return item.keepWithNext && next ? own + Math.max(item.after, next.before) + needed(index + 1) : own;
  };

  newPage();
  flow.forEach((item, index) => {
    if (!empty && y + spaceBefore(item) + needed(index) > limit()) newPage();
    y += spaceBefore(item);
    if (item.type === 'rule') {
      page.items.push({ type: 'rule', x: item.x, y, width: item.width, thickness: item.thickness, color: item.color, source: item.source });
      y += item.thickness;
      mark(item);
    } else if (item.type === 'block') placeBlock(item);
    else placeLines(item);
    empty = false;
    pendingGap = item.after;
  });
  // A new page finishes the one before it.
  while (carried.length) newPage();
  finish();
  return { size: A4, pages, pageOfBlock };

  function placeBlock(item: FlowBlock) {
    if (empty && item.repeat && pages.length > 1) {
      page.items.push(...item.repeat.draw(y));
      y += item.repeat.height;
    }
    const parts = y + item.height > limit() ? item.split?.(limit() - y) : null;
    const now = parts?.[0] ?? item;
    page.items.push(...now.draw(y));
    y += now.height;
    mark(item);
    placeNotes(now.notes);
    empty = false;
    if (!parts) return;
    newPage();
    placeBlock({ ...parts[1], repeat: item.repeat });
  }

  function placeLines(item: FlowLines) {
    for (let done = 0; done < item.lines.length; ) {
      let room = 0;
      let used = 0;
      let notes: string[] = [];
      for (const line of item.lines.slice(done)) {
        const height = lineBox(line, item).height;
        const together = [...notes, ...(line.notes ?? [])];
        if (y + used + height + noteNeed(together) > limit()) break;
        used += height;
        notes = together;
        room += 1;
      }
      if (empty) room = Math.max(1, room);
      const take = linesToTake(item.lines.length - done, room, done === 0, empty);
      if (take === 0) {
        newPage();
        continue;
      }
      if (done === 0) mark(item);
      item.lines.slice(done, done + take).forEach((line, i) => {
        const { up, height } = lineBox(line, item);
        if (done + i === 0 && item.marker) page.items.push({ type: 'text', x: item.marker.x, y: y + up, line: item.marker.line, color: item.color, source: item.source });
        page.items.push({ type: 'text', x: item.x, y: y + up, line, color: item.color, placeholder: item.placeholder, source: item.source });
        y += height;
      });
      placeNotes(item.lines.slice(done, done + take).flatMap((l) => l.notes ?? []));
      done += take;
      empty = false;
      if (done < item.lines.length) newPage();
    }
  }
}

/** How many of the remaining lines go on this page without leaving a widow or an orphan. */
export function linesToTake(remaining: number, room: number, atStart: boolean, emptyPage: boolean): number {
  if (room >= remaining) return remaining;
  let take = room;
  if (remaining - take === 1) take -= 1;
  if (atStart && take < 2 && !emptyPage) take = 0;
  return emptyPage ? Math.max(take, 1) : Math.max(take, 0);
}
