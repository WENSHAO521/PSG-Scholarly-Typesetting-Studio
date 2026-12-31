import { Schema, type MarkSpec, type NodeSpec } from 'prosemirror-model';

/** The editing schema mirrors the body blocks of the document model; convert.ts maps between the two. */
const id = { id: { default: null as string | null } };

const nodes: Record<string, NodeSpec> = {
  doc: { content: 'block+' },
  paragraph: { group: 'block', content: 'text*', attrs: id, parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0] },
  quote: { group: 'block', content: 'text*', attrs: id, parseDOM: [
      { tag: 'blockquote p', priority: 60 },
      // A quotation holding paragraphs becomes one quote per paragraph, not an empty one around them.
      { tag: 'blockquote', getAttrs: (node) => !node.querySelector('p') && null },
    ], toDOM: () => ['blockquote', 0] },
  heading: {
    group: 'block',
    content: 'text*',
    attrs: { ...id, level: { default: 1 } },
    defining: true,
    // Pasted documents use h1 for their title, so h1 and h2 both become first-level headings.
    parseDOM: [1, 2, 3, 4, 5, 6].map((n) => ({ tag: `h${n}`, attrs: { level: Math.min(3, Math.max(1, n - 1)) } })),
    toDOM: (node) => [`h${Number(node.attrs.level) + 1}`, 0],
  },
  text: {},
};

const marks: Record<string, MarkSpec> = {
  bold: { parseDOM: [{ tag: 'strong' }, { tag: 'b' }, { style: 'font-weight', getAttrs: (v) => /^(?:bold|[6-9]\d\d)$/.test(v) && null }], toDOM: () => ['strong', 0] },
  italic: { parseDOM: [{ tag: 'em' }, { tag: 'i' }, { style: 'font-style=italic' }], toDOM: () => ['em', 0] },
  sup: { excludes: 'sub', parseDOM: [{ tag: 'sup' }], toDOM: () => ['sup', 0] },
  sub: { excludes: 'sup', parseDOM: [{ tag: 'sub' }], toDOM: () => ['sub', 0] },
};

export const schema = new Schema({ nodes, marks });
