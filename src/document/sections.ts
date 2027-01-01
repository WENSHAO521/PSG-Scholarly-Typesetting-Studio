import { newId, paragraph, type Block, type HeadingLevel } from './model';

/** Sections are what lies between headings. They are never stored, so these work on the flat list of body blocks. */

/** From a heading to just before the next one of the same or a higher level. Null when `id` is no heading. */
export function sectionRange(body: readonly Block[], id: string): { from: number; to: number } | null {
  const from = body.findIndex((b) => b.id === id);
  const heading = body[from];
  if (heading?.type !== 'heading') return null;
  const next = body.findIndex((b, i) => i > from && b.type === 'heading' && b.level <= heading.level);
  return { from, to: next < 0 ? body.length : next };
}

/** The heading a block stands under, itself included. */
export function sectionOf(body: readonly Block[], id: string): string | null {
  const at = body.findIndex((b) => b.id === id);
  return body.slice(0, at + 1).findLast((b) => b.type === 'heading')?.id ?? null;
}

/** Changes places with the neighbouring section under the same parent. Null when there is none. */
export function moveSection(body: readonly Block[], id: string, direction: -1 | 1): Block[] | null {
  const own = sectionRange(body, id);
  if (!own) return null;
  const { level } = body[own.from] as Extract<Block, { type: 'heading' }>;
  let first = own;
  let second = own;
  if (direction > 0) {
    const next = body[own.to];
    if (next?.type !== 'heading' || next.level !== level) return null;
    second = sectionRange(body, next.id)!;
  } else {
    const before = body.slice(0, own.from).findLast((b) => b.type === 'heading' && b.level <= level);
    if (before?.type !== 'heading' || before.level !== level) return null;
    first = sectionRange(body, before.id)!;
  }
  // The first appendix marks where the appendices begin, so nothing changes places across it.
  const isAppendix = ({ from }: { from: number }) => body.slice(0, from + 1).some((b) => b.type === 'heading' && b.level === 1 && b.appendix);
  if (isAppendix(first) !== isAppendix(second)) return null;
  const appendices = level === 1 && isAppendix(first);
  const mark = (blocks: Block[]) => (appendices ? blocks.map((b) => (b.type === 'heading' && b.level === 1 ? { ...b, appendix: true as const } : b)) : blocks);
  return [...body.slice(0, first.from), ...mark(body.slice(second.from, second.to)), ...mark(body.slice(first.from, first.to)), ...body.slice(second.to)];
}

/** Moves a section and everything under it one level out (−1) or in (+1). Null when a heading would leave the six levels. */
export function shiftSection(body: readonly Block[], id: string, by: -1 | 1): Block[] | null {
  const range = sectionRange(body, id);
  if (!range) return null;
  const levels = body.slice(range.from, range.to).flatMap((b) => (b.type === 'heading' ? [b.level] : []));
  if (Math.min(...levels) + by < 1 || Math.max(...levels) + by > 6) return null;
  // A section can only go under one that stands before it.
  if (by > 0 && !body.slice(0, range.from).some((b) => b.type === 'heading')) return null;
  return body.map((b, i) => {
    if (i < range.from || i >= range.to || b.type !== 'heading') return b;
    const level = (b.level + by) as HeadingLevel;
    const { appendix, ...heading } = b;
    return { ...heading, level, ...(appendix && level === 1 && { appendix }) };
  });
}

export function removeSection(body: readonly Block[], id: string): Block[] | null {
  const range = sectionRange(body, id);
  if (!range) return null;
  const rest = body.filter((_, i) => i < range.from || i >= range.to);
  return rest.length ? rest : [paragraph()];
}

/** A new section after the one that holds `id`, on the same level; at the end when nothing is given. */
export function addSection(body: readonly Block[], id: string | null, options: { appendix?: boolean } = {}): { body: Block[]; id: string } {
  const current = id && !options.appendix ? sectionOf(body, id) : null;
  const range = current ? sectionRange(body, current) : null;
  const under = range ? (body[range.from] as Extract<Block, { type: 'heading' }>) : null;
  const heading: Block = { id: newId(), type: 'heading', level: under?.level ?? 1, content: [], ...((options.appendix || (under?.appendix && under.level === 1)) && { appendix: true }) };
  const firstAppendix = body.findIndex((b) => b.type === 'heading' && b.level === 1 && b.appendix);
  const at = range?.to ?? (firstAppendix >= 0 && !options.appendix ? firstAppendix : body.length);
  return { body: [...body.slice(0, at), heading, paragraph(), ...body.slice(at)], id: heading.id };
}
