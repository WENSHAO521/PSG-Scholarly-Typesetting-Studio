import { Schema, type MarkSpec, type Node, type NodeSpec, type TagParseRule } from 'prosemirror-model';
import { HEADING_LEVELS, LIST_MARKERS, SAFE_LINK, type ListMarker } from '../document/model';

/**
 * The editing schema mirrors the blocks and inline content of the document model; convert.ts maps between the two.
 * `line` is the root of a field that holds inline content only, such as a title or a table cell.
 */
const id = { id: { default: null as string | null } };
const inline = 'inline*';

/**
 * Text cut or copied here carries its attributes along, so moving a section keeps its cross-references, numbering and list style.
 * Pasted markup can come from anywhere: every value is checked, and what does not fit is dropped.
 */
const VALID: Record<string, (value: unknown) => boolean> = {
  id: (v) => typeof v === 'string' && v.length > 0 && v.length <= 64,
  level: (v) => (HEADING_LEVELS as readonly unknown[]).includes(v),
  unnumbered: (v) => typeof v === 'boolean',
  appendix: (v) => typeof v === 'boolean',
  marker: (v) => (LIST_MARKERS as readonly unknown[]).includes(v),
  start: (v) => v === null || (Number.isInteger(v) && Number(v) >= 0 && Number(v) <= 99_999),
};
const carried = (node: Node) => ({ 'data-node': `${node.type.name} ${JSON.stringify(node.attrs)}` });
const own = (name: string): TagParseRule => ({
  tag: `[data-node^="${name} "]`,
  priority: 80,
  getAttrs: (element) => {
    try {
      const values = JSON.parse(element.dataset.node!.slice(name.length + 1)) as Record<string, unknown>;
      return Object.fromEntries(Object.entries(values).filter(([key, value]) => VALID[key]?.(value)));
    } catch {
      return false;
    }
  },
});

const dataset = (node: HTMLElement) => node.dataset;
const list = (value: string | undefined) => (value ?? '').split(' ').filter(Boolean);
/** Mentions are single units in the text. What they show depends on the whole article, so plugins.ts writes it in as `data-label`. */
const mention = (name: string, attrs: NodeSpec['attrs'], read: (data: DOMStringMap) => Record<string, unknown>, write: (node: Node) => Record<string, string>): NodeSpec => ({
  group: 'inline',
  inline: true,
  atom: true,
  attrs,
  parseDOM: [{ tag: `span[data-${name}]`, getAttrs: (node) => read(dataset(node)) }],
  toDOM: (node) => ['span', { class: `mention is-${name}`, [`data-${name}`]: '', ...write(node) }],
});

const nodes: Record<string, NodeSpec> = {
  doc: { content: 'block+' },
  line: { content: inline },
  paragraph: { group: 'block', content: inline, attrs: id, parseDOM: [own('paragraph'), { tag: 'p' }], toDOM: (node) => ['p', carried(node), 0] },
  quote: {
    group: 'block',
    content: inline,
    attrs: id,
    parseDOM: [
      own('quote'),
      { tag: 'blockquote p', priority: 60 },
      // A quotation holding paragraphs becomes one quote per paragraph, not an empty one around them.
      { tag: 'blockquote', getAttrs: (node) => !node.querySelector('p') && null },
    ],
    toDOM: (node) => ['blockquote', carried(node), 0],
  },
  heading: {
    group: 'block',
    content: inline,
    attrs: { ...id, level: { default: 1 }, unnumbered: { default: false }, appendix: { default: false } },
    defining: true,
    // Pasted documents use h1 for their title, so h1 and h2 both become first-level headings.
    parseDOM: [own('heading'), ...[1, 2, 3, 4, 5, 6].map((n) => ({ tag: `h${n}`, attrs: { level: Math.max(1, n - 1) } }))],
    toDOM: (node) => [`h${Math.min(6, Number(node.attrs.level) + 1)}`, { 'data-level': String(node.attrs.level), ...carried(node) }, 0],
  },
  listItem: {
    group: 'block',
    content: inline,
    attrs: { ...id, marker: { default: 'bullet' as ListMarker }, level: { default: 1 }, start: { default: null as number | null } },
    parseDOM: [
      own('listItem'),
      { tag: 'li p', priority: 60, getAttrs: listAttrs },
      { tag: 'li', getAttrs: (node) => !node.querySelector(':scope > p') && listAttrs(node) },
    ],
    toDOM: (node) => ['p', { class: `list-item is-level-${node.attrs.level as number}`, ...carried(node) }, 0],
  },
  /** Figures, tables and displayed equations are edited in forms of their own; here they hold their place in the text. */
  object: {
    group: 'block',
    atom: true,
    attrs: { ...id, block: { default: null as string | null } },
    parseDOM: [{ tag: 'div[data-object]', getAttrs: (node) => ({ block: dataset(node).object, id: dataset(node).id }) }],
    toDOM: (node) => ['div', { class: 'object', 'data-object': node.attrs.block as string, 'data-id': node.attrs.id as string }],
  },
  text: { group: 'inline' },
  break: { group: 'inline', inline: true, selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'], leafText: () => '\n' },
  math: mention('math', { tex: { default: '' } }, ({ tex }) => ({ tex: tex ?? '' }), (n) => ({ 'data-tex': n.attrs.tex as string })),
  note: mention('note', { note: { default: '' } }, ({ target }) => ({ note: target ?? '' }), (n) => ({ 'data-target': n.attrs.note as string })),
  cite: mention(
    'cite',
    { cite: { default: [] as string[] }, text: { default: null as string | null }, /** JSON of `details` and `mode`. */ more: { default: null as string | null } },
    ({ target, text, more }) => ({ cite: list(target), text: text ?? null, more: more ?? null }),
    (n) => ({ 'data-target': (n.attrs.cite as string[]).join(' '), ...((n.attrs.text as string | null) !== null && { 'data-text': n.attrs.text as string }), ...((n.attrs.more as string | null) !== null && { 'data-more': n.attrs.more as string }) }),
  ),
  xref: mention(
    'xref',
    { xref: { default: '' }, part: { default: null as string | null }, text: { default: null as string | null } },
    ({ target, text, part }) => ({ xref: target ?? '', part: part ?? null, text: text ?? null }),
    (n) => ({ 'data-target': n.attrs.xref as string, ...((n.attrs.part as string | null) !== null && { 'data-part': n.attrs.part as string }), ...((n.attrs.text as string | null) !== null && { 'data-text': n.attrs.text as string }) }),
  ),
};

function listAttrs(node: HTMLElement) {
  const item = node.closest('li')!;
  let level = 0;
  for (let at: Element | null = item; at; at = at.parentElement) if (/^(?:UL|OL)$/.test(at.tagName)) level += 1;
  const type = item.parentElement?.getAttribute('type') ?? '1';
  const ordered: Record<string, ListMarker> = { '1': 'decimal', a: 'lower-alpha', A: 'upper-alpha', i: 'lower-roman', I: 'upper-roman' };
  const marker = item.parentElement?.tagName === 'OL' ? (ordered[type] ?? 'decimal') : LIST_MARKERS[0];
  return { marker, level: Math.min(9, Math.max(1, level)) };
}

const marks: Record<string, MarkSpec> = {
  link: { attrs: { href: {} }, inclusive: false, parseDOM: [{ tag: 'span[data-href]', getAttrs: (node) => SAFE_LINK.test(node.dataset.href ?? '') && { href: node.dataset.href } }, { tag: 'a[href]', getAttrs: (node) => SAFE_LINK.test(node.getAttribute('href') ?? '') && { href: node.getAttribute('href') } }], toDOM: (mark) => ['span', { class: 'link', title: mark.attrs.href as string, 'data-href': mark.attrs.href as string }, 0] },
  bold: { parseDOM: [{ tag: 'strong' }, { tag: 'b' }, { style: 'font-weight', getAttrs: (v) => /^(?:bold|[6-9]\d\d)$/.test(v) && null }], toDOM: () => ['strong', 0] },
  italic: { parseDOM: [{ tag: 'em' }, { tag: 'i' }, { style: 'font-style=italic' }], toDOM: () => ['em', 0] },
  underline: { parseDOM: [{ tag: 'u' }, { style: 'text-decoration', getAttrs: (v) => /underline/.test(v) && null }], toDOM: () => ['u', 0] },
  strike: { parseDOM: [{ tag: 's' }, { tag: 'del' }, { style: 'text-decoration', getAttrs: (v) => /line-through/.test(v) && null }], toDOM: () => ['s', 0] },
  sup: { excludes: 'sub', parseDOM: [{ tag: 'sup' }], toDOM: () => ['sup', 0] },
  sub: { excludes: 'sup', parseDOM: [{ tag: 'sub' }], toDOM: () => ['sub', 0] },
};

export const schema = new Schema({ nodes, marks });
