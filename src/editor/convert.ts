import type { Node, Mark as EditorMark } from 'prosemirror-model';
import { blockSchema, citationExtraSchema, MARKS, newId, type Block, type HeadingLevel, type Inline, type ListMarker, type Mark, type TextRun } from '../document/model';
import { schema } from './schema';

/** Editor nodes already converted: an untouched paragraph keeps its Block object, and with it its cached layout. */
const blockOf = new WeakMap<Node, Block>();
const nodeOf = new WeakMap<Block, Node>();

export function toDoc(blocks: readonly Block[]): Node {
  const nodes = blocks.map(toNode);
  return schema.node('doc', null, nodes.length ? nodes : [schema.node('paragraph', { id: newId() })]);
}

/** Expects every block node to carry a unique id, which the identity plugin guarantees. */
export function toBlocks(doc: Node): Block[] {
  return doc.children.map((node) => {
    let block = blockOf.get(node);
    if (!block) blockOf.set(node, (block = toBlock(node)));
    return block;
  });
}

export const toLine = (content: readonly Inline[]): Node => schema.node('line', null, toInlineNodes(content));

export function toNode(block: Block): Node {
  const known = nodeOf.get(block);
  if (known) return known;
  const node = createNode(block);
  blockOf.set(node, block);
  nodeOf.set(block, node);
  return node;
}

function createNode(block: Block): Node {
  const { id } = block;
  switch (block.type) {
    case 'paragraph':
    case 'quote':
      return schema.node(block.type, { id }, toInlineNodes(block.content));
    case 'heading':
      return schema.node('heading', { id, level: block.level, unnumbered: Boolean(block.unnumbered), appendix: Boolean(block.appendix) }, toInlineNodes(block.content));
    case 'listItem':
      return schema.node('listItem', { id, marker: block.marker, level: block.level, start: block.start ?? null }, toInlineNodes(block.content));
    default:
      return schema.node('object', { id, block: JSON.stringify(block) });
  }
}

function toBlock(node: Node): Block {
  const id = String(node.attrs.id);
  const content = toInlines(node);
  switch (node.type.name) {
    case 'heading': {
      const { level, unnumbered, appendix } = node.attrs as { level: HeadingLevel; unnumbered: boolean; appendix: boolean };
      return { id, type: 'heading', level, content, ...(unnumbered && { unnumbered }), ...(appendix && { appendix }) };
    }
    case 'listItem': {
      const { marker, level, start } = node.attrs as { marker: ListMarker; level: number; start: number | null };
      return { id, type: 'listItem', marker, level, ...(start !== null && { start }), content };
    }
    case 'object': {
      // Pasted objects come from outside and are checked like any file.
      const parsed = blockSchema.safeParse(readJson(node.attrs.block as string));
      return parsed.success ? { ...parsed.data, id } : { id, type: 'paragraph', content: [] };
    }
    default:
      return { id, type: node.type.name === 'quote' ? 'quote' : 'paragraph', content };
  }
}

function readJson(text: string | null): unknown {
  try {
    return JSON.parse(text ?? '');
  } catch {
    return null;
  }
}

// ----------------------------------------------------------------- inline

type Cite = Extract<Inline, { cite: string[] }>;
export const moreOf = ({ details, mode }: Pick<Cite, 'details' | 'mode'>) => (details || mode ? JSON.stringify({ ...(details && { details }), ...(mode && { mode }) }) : null);
/** Pasted citations come from outside and are checked like any file. */
export function readMore(more: string | null): Pick<Cite, 'details' | 'mode'> {
  const parsed = more === null ? null : citationExtraSchema.safeParse(readJson(more));
  return parsed?.success ? { ...(parsed.data.details && { details: parsed.data.details }), ...(parsed.data.mode && { mode: parsed.data.mode }) } : {};
}

export function toInlineNodes(content: readonly Inline[]): Node[] {
  return content.flatMap((run): Node[] => {
    if ('math' in run) return [schema.node('math', { tex: run.math })];
    if ('note' in run) return [schema.node('note', { note: run.note })];
    const marks = (run.marks ?? []).map((m) => schema.mark(m));
    if ('cite' in run) return [schema.node('cite', { cite: run.cite, text: run.text ?? null, more: moreOf(run) }, undefined, marks)];
    if ('xref' in run) return [schema.node('xref', { xref: run.xref, part: run.part ?? null, text: run.text ?? null }, undefined, marks)];
    if (run.href) marks.push(schema.mark('link', { href: run.href }));
    return run.text.split(/(\n)/).flatMap((part) => (part === '\n' ? [schema.node('break', null, undefined, marks)] : part ? [schema.text(part, marks)] : []));
  });
}

const sameLook = (a: TextRun, b: TextRun) => a.href === b.href && (a.marks ?? []).join() === (b.marks ?? []).join();

export function toInlines(parent: Node): Inline[] {
  const out: Inline[] = [];
  parent.forEach((node) => {
    const marks = MARKS.filter((m) => node.marks.some((mark: EditorMark) => mark.type.name === m)) as Mark[];
    const look = marks.length ? { marks } : {};
    switch (node.type.name) {
      case 'math':
        if (node.attrs.tex) out.push({ math: node.attrs.tex as string });
        return;
      case 'note':
        if (node.attrs.note) out.push({ note: node.attrs.note as string });
        return;
      case 'cite':
      case 'xref': {
        const text = (node.attrs.text as string | null) ? { text: node.attrs.text as string } : {};
        if (node.type.name === 'cite') {
          const cite = node.attrs.cite as string[];
          if (cite.length) out.push({ cite, ...text, ...readMore(node.attrs.more as string | null), ...look });
        } else if (node.attrs.xref) out.push({ xref: node.attrs.xref as string, ...((node.attrs.part as string | null) && { part: node.attrs.part as string }), ...text, ...look });
        return;
      }
      default: {
        const href = node.marks.find((m) => m.type.name === 'link')?.attrs.href as string | undefined;
        const run: TextRun = { text: node.type.name === 'break' ? '\n' : (node.text ?? ''), ...look, ...(href && { href }) };
        const last = out.at(-1);
        // A line break splits the text node, not the run.
        if (last && isRun(last) && sameLook(last, run)) out[out.length - 1] = { ...last, text: last.text + run.text };
        else out.push(run);
      }
    }
  });
  return out;
}

const isRun = (run: Inline): run is TextRun => 'text' in run && !('cite' in run) && !('xref' in run);
