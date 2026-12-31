import { describe, expect, it } from 'vitest';
import { sampleArticle } from '../src/document/sample';
import { toBody, toDoc } from '../src/editor/convert';
import { schema } from '../src/editor/schema';
import { DOMParser } from 'prosemirror-model';

describe('body editor conversion', () => {
  it('round-trips every kind of block and mark', () => {
    const { body } = sampleArticle('en');
    expect(toBody(toDoc(body))).toEqual(body);
    // Rebuilt from JSON, so nothing can come from the cache.
    expect(toBody(schema.nodeFromJSON(toDoc(body).toJSON()))).toEqual(body);
  });

  it('keeps the identity of untouched blocks', () => {
    const { body } = sampleArticle('ko');
    toBody(toDoc(body)).forEach((block, i) => expect(block).toBe(body[i]));
  });

  it('gives an empty body one paragraph', () => {
    expect(toBody(toDoc([]))).toMatchObject([{ type: 'paragraph', content: [] }]);
  });

  it('reads pasted word-processor HTML', () => {
    const host = document.createElement('div');
    host.innerHTML = '<h1>Title</h1><h2>Part</h2><h3>Sub</h3><p>Plain <b>bold</b> <i>it</i><sup>2</sup></p><ul><li>One</li><li>Two</li></ul><blockquote><p>Quoted</p></blockquote><script>alert(1)</script>';
    const body = toBody(DOMParser.fromSchema(schema).parse(host));
    expect(body.map((b) => [b.type, 'level' in b ? b.level : 0, b.content.map((r) => r.text).join('')])).toEqual([
      ['heading', 1, 'Title'],
      ['heading', 1, 'Part'],
      ['heading', 2, 'Sub'],
      ['paragraph', 0, 'Plain bold it2'],
      ['paragraph', 0, 'One'],
      ['paragraph', 0, 'Two'],
      ['quote', 0, 'Quoted'],
    ]);
    expect(body[3]!.content.find((r) => r.text === 'bold')!.marks).toEqual(['bold']);
  });
});
