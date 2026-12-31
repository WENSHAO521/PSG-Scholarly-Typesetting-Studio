import type { Mark as EditorMark, Node } from 'prosemirror-model';
import { MARKS, newId, type Block, type HeadingLevel, type Inline, type Mark } from '../document/model';
import { schema } from './schema';

/** Editor nodes already converted: an untouched paragraph keeps its Block object, and with it its cached layout. */
const blockOf = new WeakMap<Node, Block>();

export function toDoc(body: readonly Block[]): Node {
  const blocks = body.map(toNode);
  return schema.node('doc', null, blocks.length ? blocks : [schema.node('paragraph', { id: newId() })]);
}

export function toNode(block: Block): Node {
  const text = block.content.map((run) => schema.text(run.text, run.marks?.map((m) => schema.mark(m))));
  const attrs = block.type === 'heading' ? { id: block.id, level: block.level } : { id: block.id };
  const node = schema.node(block.type, attrs, text);
  blockOf.set(node, block);
  return node;
}

/** Expects every block node to carry a unique id, which the identity plugin in BodyEditor guarantees. */
export function toBody(doc: Node): Block[] {
  return doc.children.map((node) => {
    let block = blockOf.get(node);
    if (!block) blockOf.set(node, (block = toBlock(node)));
    return block;
  });
}

function toBlock(node: Node): Block {
  const id = String(node.attrs.id);
  const content = node.children.map(toInline);
  if (node.type.name === 'heading') return { id, type: 'heading', level: node.attrs.level as HeadingLevel, content };
  return { id, type: node.type.name === 'quote' ? 'quote' : 'paragraph', content };
}

function toInline(node: Node): Inline {
  const names = node.marks.map((mark: EditorMark) => mark.type.name);
  const marks: Mark[] = MARKS.filter((m) => names.includes(m));
  return marks.length ? { text: node.text ?? '', marks } : { text: node.text ?? '' };
}
