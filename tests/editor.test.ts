import { DOMParser, DOMSerializer } from 'prosemirror-model';
import { EditorState, NodeSelection, TextSelection } from 'prosemirror-state';
import { describe, expect, it } from 'vitest';
import { blockSchema, blockText, inlineText, type Block, type Inline } from '../src/document/model';
import { sampleArticle } from '../src/document/sample';
import { indent, insertBlock, insertInline, setBlock, setLink, setMarker } from '../src/editor/commands';
import { toBlocks, toDoc, toInlines, toLine } from '../src/editor/convert';
import { labelsFor } from '../src/editor/labels';
import { blockKeys, identity, pasteAsLine } from '../src/editor/plugins';
import { schema } from '../src/editor/schema';
import { PRESETS } from '../src/master/presets';
import { instantiate } from '../src/master/template';

const p = (id: string, content: Inline[]): Block => ({ id, type: 'paragraph', content });
const rich: Inline[] = [
  { text: 'one\ntwo ', marks: ['bold'] },
  { math: 'x^2' },
  { text: ' link', marks: ['italic'], href: 'https://example.org/' },
  { note: 'n' },
  { cite: ['r', 's'] },
  { cite: ['r'], text: '(Lee, 2020)', marks: ['italic'] },
  { xref: 'f' },
  { xref: 'f', text: 'the map' },
  { text: 'H' },
  { text: '2', marks: ['sub'] },
];

describe('editor conversion', () => {
  it('round-trips every kind of block, mark and mention', () => {
    const { body, abstract } = sampleArticle('en');
    const all: Block[] = [
      ...body,
      ...abstract,
      p('rich', rich),
      { id: 'h', type: 'heading', level: 6, content: [{ text: 'Deep' }], unnumbered: true },
      { id: 'a', type: 'heading', level: 1, content: [], appendix: true },
      { id: 'l', type: 'listItem', marker: 'upper-roman', level: 3, start: 4, content: [{ text: 'four' }] },
    ];
    expect(toBlocks(toDoc(all))).toEqual(all);
    // Rebuilt from JSON, so nothing can come from the cache.
    expect(toBlocks(schema.nodeFromJSON(JSON.parse(JSON.stringify(toDoc(all).toJSON()))))).toEqual(all);
    expect(toInlines(toLine(rich))).toEqual(rich);
  });

  it('keeps the identity of untouched blocks', () => {
    const { body } = sampleArticle('ko');
    toBlocks(toDoc(body)).forEach((block, i) => expect(block).toBe(body[i]));
  });

  it('gives an empty body one paragraph', () => {
    expect(toBlocks(toDoc([]))).toMatchObject([{ type: 'paragraph', content: [] }]);
  });

  it('keeps attributes, identity and mentions through the clipboard', () => {
    const all: Block[] = [
      ...sampleArticle('en').body,
      p('rich', rich),
      { id: 'h', type: 'heading', level: 6, content: [{ text: 'Deep' }], unnumbered: true },
      { id: 'a', type: 'heading', level: 1, content: [{ text: 'A' }], appendix: true },
      { id: 'q', type: 'quote', content: [{ text: 'Q' }] },
      { id: 'l', type: 'listItem', marker: 'upper-roman', level: 3, start: 4, content: [{ text: 'four' }] },
    ];
    const host = document.createElement('div');
    host.append(DOMSerializer.fromSchema(schema).serializeFragment(toDoc(all).content));
    const copy = document.createElement('div');
    copy.innerHTML = host.innerHTML;
    expect(toBlocks(DOMParser.fromSchema(schema).parse(copy, { preserveWhitespace: 'full' }))).toEqual(all);
  });

  it('ignores forged attributes in pasted markup', () => {
    const host = document.createElement('div');
    host.innerHTML = `<h2 data-node='heading {"level":99,"id":7,"x":1}'>A</h2><p data-node="listItem {">B</p><p data-node='listItem {"marker":"skull","level":2}'>C</p><span data-href="javascript:alert(1)">D</span><div data-object='{"type":"table","rows":"no"}'></div>`;
    const blocks = toBlocks(DOMParser.fromSchema(schema).parse(host));
    for (const block of blocks.slice(0, 3)) expect(blockSchema.safeParse({ ...block, id: 'x' }).success).toBe(true);
    expect(JSON.stringify(blocks)).not.toContain('javascript');
    expect(blocks.map((b) => blockText(b)).slice(0, 4)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('reads pasted word-processor HTML', () => {
    const host = document.createElement('div');
    host.innerHTML =
      '<h1>Title</h1><h2>Part</h2><h3>Sub</h3><p>Plain <b>bold</b> <i>it</i><sup>2</sup> <a href="https://example.org/">web</a> <a href="javascript:alert(1)">bad</a></p><ul><li>One<ol type="a"><li>Inner</li></ol></li><li>Two</li></ul><blockquote><p>Quoted</p></blockquote><script>alert(1)</script>';
    const body = toBlocks(DOMParser.fromSchema(schema).parse(host));
    expect(body.map((b) => [b.type, 'level' in b ? b.level : 0, blockText(b)])).toEqual([
      ['heading', 1, 'Title'],
      ['heading', 1, 'Part'],
      ['heading', 2, 'Sub'],
      ['paragraph', 0, 'Plain bold it2 web bad'],
      ['listItem', 1, 'One'],
      ['listItem', 2, 'Inner'],
      ['listItem', 1, 'Two'],
      ['quote', 0, 'Quoted'],
    ]);
    expect(body[3]).toMatchObject({ content: expect.arrayContaining([{ text: 'bold', marks: ['bold'] }, { text: 'web', href: 'https://example.org/' }]) });
    expect(JSON.stringify(body)).not.toContain('javascript');
  });

  it('checks pasted figures and tables like any file', () => {
    const parse = (object: string) => {
      const host = document.createElement('div');
      host.innerHTML = '<div data-object></div>';
      (host.firstChild as HTMLElement).dataset.object = object;
      return toBlocks(DOMParser.fromSchema(schema).parse(host))[0];
    };
    expect(parse('{"id":"x","type":"equation","tex":"a"}')).toMatchObject({ type: 'equation', tex: 'a' });
    expect(parse('{"id":"x","type":"figure","images":[{"resource":"../../x"}]}')).toMatchObject({ type: 'paragraph' });
    expect(parse('nonsense')).toMatchObject({ type: 'paragraph' });
  });
});

describe('editing', () => {
  const start = (blocks: Block[], at: number, to = at) => {
    let state = EditorState.create({ doc: toDoc(blocks), plugins: [...blockKeys(() => false), identity, pasteAsLine] });
    state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, at, to)));
    return {
      get state() {
        return state;
      },
      get blocks() {
        return toBlocks(state.doc);
      },
      run: (command: ReturnType<typeof setBlock>) => command(state, (tr) => (state = state.applyTransaction(tr).state)),
      press: (key: string, options: KeyboardEventInit = {}) => {
        const view = { state, dispatch: (tr: typeof state.tr) => (state = state.applyTransaction(tr).state), composing: false } as never;
        return state.plugins.some((plugin) => plugin.props.handleKeyDown?.call(plugin, view, new KeyboardEvent('keydown', { key, ...options })));
      },
    };
  };

  it('makes, indents and ends lists', () => {
    const editor = start([p('a', [{ text: 'first' }])], 6);
    editor.run(setBlock('numbers'));
    editor.press('Enter');
    editor.run((s, d) => (d?.(s.tr.insertText('second')), true));
    editor.press('Tab');
    expect(editor.blocks).toMatchObject([
      { id: 'a', type: 'listItem', marker: 'decimal', level: 1 },
      { type: 'listItem', marker: 'decimal', level: 2, content: [{ text: 'second' }] },
    ]);
    expect(editor.blocks[1]!.id).not.toBe('a');
    editor.run(setMarker('lower-alpha'));
    editor.press('Enter');
    editor.press('Enter');
    editor.press('Enter');
    expect(editor.blocks.map((b) => [b.type, 'marker' in b ? b.marker : '', 'level' in b ? b.level : 0])).toEqual([
      ['listItem', 'decimal', 1],
      ['listItem', 'lower-alpha', 2],
      ['paragraph', '', 0],
    ]);
    expect(editor.run(indent(1))).toBe(false);
  });

  it('starts a plain paragraph after a heading, and turns a heading back at its start', () => {
    const editor = start([{ id: 'h', type: 'heading', level: 2, content: [{ text: 'Head' }] }], 5);
    editor.press('Enter');
    expect(editor.blocks.map((b) => b.type)).toEqual(['heading', 'paragraph']);
    const back = start([{ id: 'h', type: 'heading', level: 2, content: [{ text: 'Head' }] }], 1);
    back.press('Backspace');
    expect(back.blocks).toMatchObject([{ id: 'h', type: 'paragraph', content: [{ text: 'Head' }] }]);
  });

  it('inserts mentions, breaks and links at the caret', () => {
    const editor = start([p('a', [{ text: 'see here now' }])], 5);
    editor.run(insertInline({ cite: ['r'] }));
    editor.press('Enter', { shiftKey: true });
    expect(editor.blocks[0]).toMatchObject({ content: [{ text: 'see ' }, { cite: ['r'] }, { text: '\nhere now' }] });
    const linked = start([p('a', [{ text: 'see here now' }])], 5, 9);
    linked.run(setLink('https://example.org/'));
    expect(linked.blocks[0]).toMatchObject({ content: [{ text: 'see ' }, { text: 'here', href: 'https://example.org/' }, { text: ' now' }] });
    expect(linked.run(setLink('javascript:alert(1)'))).toBe(false);
    const inside = start(linked.blocks, 7);
    inside.run(setLink(''));
    expect(inside.blocks[0]).toMatchObject({ content: [{ text: 'see here now' }] });
  });

  it('puts figures after the paragraph with the caret, or in place of an empty one', () => {
    const figure: Block = { id: 'f', type: 'figure', images: [], caption: [] };
    const editor = start([p('a', [{ text: 'text' }]), p('b', [])], 2);
    editor.run(insertBlock(figure));
    expect(editor.blocks.map((b) => b.type)).toEqual(['paragraph', 'figure', 'paragraph']);
    expect(editor.state.selection).toBeInstanceOf(NodeSelection);
    const last = start([p('a', [])], 1);
    last.run(insertBlock(figure));
    expect(last.blocks.map((b) => b.type)).toEqual(['figure', 'paragraph']);
  });
});

it('labels mentions by their current number', () => {
  const article = sampleArticle('en');
  const { mention } = labelsFor(article, instantiate(PRESETS[0]!), null);
  const shown: string[] = [];
  toDoc(article.body).descendants((node) => {
    if (['note', 'cite', 'xref'].includes(node.type.name)) shown.push(`${node.type.name} ${mention(node)}`);
  });
  expect(shown).toContain('note 1');
  expect(shown.every((s) => !s.includes('??'))).toBe(true);
  expect(inlineText(article.title)).not.toBe('');
});
