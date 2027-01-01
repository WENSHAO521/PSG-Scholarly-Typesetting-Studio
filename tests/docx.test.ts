// @vitest-environment node
import { strToU8, zipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { blockSourceText, ManuscriptError } from '../src/docx/manuscript';
import { ommlToTex } from '../src/docx/omml';
import { readDocx } from '../src/docx/read';
import { parseXml } from '../src/docx/xml';
import { field, frac, index, m, p, picture, png, power, t, writeDocx } from './docx-writer';

const problem = (bytes: Uint8Array) =>
  readDocx(bytes).then(
    () => 'read',
    (error: unknown) => (error instanceof ManuscriptError ? error.problem : `not handled: ${String(error)}`),
  );
const document = (body: string, prolog = '') => writeDocx({ body: [], parts: { 'word/document.xml': `<?xml version="1.0"?>${prolog}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>` } });

afterEach(() => vi.restoreAllMocks());

describe('files that are not what they seem', () => {
  it('names the reason', async () => {
    expect(await problem(strToU8('just text'))).toBe('not-docx');
    expect(await problem(zipSync({ 'xl/workbook.xml': strToU8('<workbook/>') }))).toBe('not-docx');
    expect(await problem(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))).toBe('old-word');
    expect(await problem(writeDocx({ body: [p('text')] }).slice(0, 400))).toBe('damaged');
    expect(await problem(document('<w:p><w:r></w:p>'))).toBe('damaged');
    expect(await problem(new Uint8Array())).toBe('not-docx');
  });

  it('refuses document types, so entities can neither expand nor fetch', async () => {
    const laughs = '<!DOCTYPE lolz [<!ENTITY a "ha"><!ENTITY b "&a;&a;&a;&a;">]>';
    expect(await problem(document('<w:p><w:r><w:t>&b;</w:t></w:r></w:p>', laughs))).toBe('unsafe');
    expect(await problem(document('<w:p/>', '<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]>'))).toBe('unsafe');
    expect(await problem(document('<w:p><w:r><w:t>&unknown;</w:t></w:r></w:p>'))).toBe('damaged');
  });

  it('refuses parts that unpack beyond any sensible size', async () => {
    const bomb = writeDocx({ body: [p('small')], parts: { 'word/styles.xml': new Uint8Array(110 * 1024 * 1024) } });
    expect(bomb.byteLength).toBeLessThan(200_000);
    expect(await problem(bomb)).toBe('too-large');
  });

  it('refuses nesting made to exhaust the stack', async () => {
    expect(await problem(document('<w:sdt><w:sdtContent>'.repeat(100_000)))).toBe('damaged');
    expect(await problem(document(`${'<w:sdt><w:sdtContent>'.repeat(20_000)}${'</w:sdtContent></w:sdt>'.repeat(20_000)}`))).toBe('damaged');
  });

  it('ignores parts that Word does not refer to, whatever they are called', async () => {
    const { manuscript } = await readDocx(writeDocx({ body: [p('text')], parts: { '../../etc/passwd': 'x', 'word/vbaProject.bin': 'macro' } }));
    expect(manuscript.blocks.map(blockSourceText)).toEqual(['text']);
  });
});

it('never asks the network for anything', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const { manuscript, images } = await readDocx(writeDocx({ body: [p(['Before ', picture('rIdRemote', 10, 10), ' after'])], links: { rIdRemote: 'image:https://tracker.example.com/pixel.png' } }));
  expect(fetch).not.toHaveBeenCalled();
  expect(images).toEqual([]);
  expect(manuscript.pictures).toMatchObject([{ resource: null }]);
  expect(manuscript.warnings).toMatchObject([{ code: 'image-external', detail: 'https://tracker.example.com/pixel.png' }]);
  vi.unstubAllGlobals();
});

it('markup in text stays text', async () => {
  const text = '<script>alert("1 < 2 && 3 > 2")</script> ]]> &amp;';
  const { manuscript } = await readDocx(writeDocx({ body: [p([t(text)])] }));
  expect(blockSourceText(manuscript.blocks[0]!)).toBe(text);
});

it('reads fields, breaks and the size of pictures', async () => {
  const { manuscript, images } = await readDocx(writeDocx({ images: { rIdA: png(20, 10) }, body: [p(['one\ntwo\tthree ', field('PAGE', '7'), picture('rIdA', 40, 20, 'a <b>')])] }));
  expect(blockSourceText(manuscript.blocks[0]!)).toBe('one\ntwo\tthree 7');
  expect(images).toHaveLength(1);
  expect(manuscript.pictures).toMatchObject([{ resource: images[0]!.id, width: 40, height: 20, alt: 'a <b>' }]);
});

describe('formulas', () => {
  const tex = (inside: string) => {
    const root = parseXml(`<m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">${inside}</m:oMath>`);
    return ommlToTex(root).replace(/\s+/g, ' ');
  };
  it.each([
    [frac(m('a'), power(m('b'), m('2'))), '\\frac{a}{{b}^{2}}'],
    [index(m('x'), m('i')), '{x}_{i}'],
    [`<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${m('n')}</m:e></m:rad>`, '\\sqrt{n}'],
    [`<m:nary><m:naryPr><m:chr m:val="∫"/></m:naryPr><m:sub>${m('0')}</m:sub><m:sup>${m('1')}</m:sup><m:e>${m('f')}</m:e></m:nary>`, '∫_{0}^{1} {f}'],
  ])('reads %#', (omml, expected) => expect(tex(omml)).toBe(expected));
});
