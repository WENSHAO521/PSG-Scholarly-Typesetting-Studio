// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
// First, so that everything after it talks to the engine directly.
import { article, engine, master, paragraph, producePdf, set } from './typesetting';
import { ownFont, read } from './own-font';
import { readPdf } from './poppler';
import { check } from '../src/checks/check';
import { ARTICLE_LANGUAGES } from '../src/document/model';
import { FILES, fontOrder, SCRIPTS, SLICES } from '../src/fonts/catalog';
import { addFont, embeddingOf, mayEmbed, removeFamily, useFonts } from '../src/fonts/local';
import { covers, parseUnicodeRange } from '../src/fonts/ranges';
import { joinSlices } from '../src/fonts/sfnt';
import { FONT_IDS } from '../src/master/model';
import type { FontFace } from '../src/typeset/protocol';

/** Two fonts in one file. */
function collection(fonts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const header = 12 + fonts.length * 4;
  const size = (n: number) => Math.ceil(n / 4) * 4;
  const out = new Uint8Array(header + fonts.reduce((sum, f) => sum + size(f.length), 0));
  const view = new DataView(out.buffer);
  out.set([0x74, 0x74, 0x63, 0x66, 0, 1, 0, 0]);
  view.setUint32(8, fonts.length);
  let at = header;
  fonts.forEach((font, i) => {
    view.setUint32(12 + i * 4, at);
    out.set(font, at);
    for (let t = 0; t < view.getUint16(at + 4); t += 1) view.setUint32(at + 20 + t * 16, view.getUint32(at + 20 + t * 16) + at);
    at += size(font.length);
  });
  return out;
}
const file = (name: string, bytes: Uint8Array<ArrayBuffer>) => new File([bytes], name);

describe('bundled fonts', () => {
  it('has a file for every family it can ask for', () => {
    for (const font of FONT_IDS) for (const language of ARTICLE_LANGUAGES) for (const f of fontOrder(font, language, new Map())) {
      const name = typeof f === 'string' ? f : f.name;
      expect(Boolean(FILES[name] ?? SLICES[name] ?? SCRIPTS.find((s) => s.family === name)), name).toBe(true);
    }
  });

  it('reads unicode-range descriptors', () => {
    expect(parseUnicodeRange('U+0-7F, U+4E2D, U+4??')).toEqual([[0, 0x7f], [0x4e2d, 0x4e2d], [0x400, 0x4ff]]);
    const ranges = [[0x20, 0x31], [0x4e00, 0x4e10]] as const;
    expect([0x1f, 0x20, 0x31, 0x32, 0x4e05, 0x4e11].map((c) => covers(ranges, c))).toEqual([false, true, true, false, true, false]);
  });

  it('may all be embedded', () => {
    for (const url of [...Object.values(FILES).flatMap((f) => [f.upright, ...(f.italic ? [f.italic] : [])]), ...SCRIPTS.map((s) => s.file)]) {
      const faces = engine({ type: 'fonts', data: new Uint8Array(readFileSync(new URL(url))) }) as FontFace[];
      for (const face of faces) expect(mayEmbed(embeddingOf(face)), face.fullName).toBe(true);
    }
  });
});

describe('added fonts', () => {
  it('understands what a font allows', () => {
    const kinds = [0, 2, 4, 8, 6, 0x100, 0x200, null].map((embedding) => embeddingOf({ embedding }));
    expect(kinds).toEqual(['installable', 'restricted', 'preview', 'editable', 'preview', 'no-subsetting', 'bitmap-only', 'unknown']);
  });

  it('sets pages and PDF in a font the user added, and refuses others', async () => {
    expect(await addFont(file('no.ttf', new Uint8Array([1, 2, 3])))).toEqual({ problem: 'not-font' });
    expect(await addFont(file('own.ttf', read('EBGaramond') as Uint8Array<ArrayBuffer>))).toEqual({ problem: 'bundled' });
    expect(await addFont(file('ok.ttf', ownFont('EBGaramond', 'Garamond', 'Testfont', 0)))).toEqual({ families: ['EB Testfont'] });
    const m = master('builtin:classic', { fonts: { body: 'local:EB Testfont' } });
    const { project, produced } = await set(article([paragraph('p', 50)]), { master: m });
    expect(check(project, produced).some((f) => f.key.startsWith('font-'))).toBe(false);
    const italic = await set(article([{ id: 'i', type: 'paragraph', content: [{ text: 'Malus domestica', marks: ['italic'] }] }]), { master: m });
    expect(check(italic.project, italic.produced).find((f) => f.key === 'font-no-italic')).toMatchObject({ level: 'warning' });
    expect(produced.inspection.fonts.map((f) => f.family)).toContain('EB Testfont');
    const pdf = readPdf((await producePdf(project, produced, { watermark: null, pages: [], standards: [] })).data);
    expect(pdf.text).toContain('word49');
    await removeFamily('EB Testfont');
    expect(useFonts.getState().families.size).toBe(0);
    const without = await set(article([paragraph('p', 50)]), { master: m });
    expect(check(without.project, without.produced).map((f) => f.key)).toContain('font-missing');
  });

  it('sets and embeds an OpenType font with PostScript outlines', async () => {
    // Libertinus Serif, SIL Open Font License 1.1, https://github.com/alerque/libertinus
    const bytes = new Uint8Array(readFileSync('tests/fixtures/LibertinusSerif-Italic.otf'));
    expect(await addFont(file('italic.otf', bytes))).toEqual({ families: ['Libertinus Serif'] });
    const { project, produced } = await set(article([paragraph('p', 50)]), { master: master('builtin:classic', { fonts: { body: 'local:Libertinus Serif' } }) });
    const pdf = readPdf((await producePdf(project, produced, { watermark: null, pages: [], standards: [] })).data);
    expect(pdf.fonts.find((f) => f.name.includes('Libertinus'))).toMatchObject({ embedded: true, subset: true, unicode: true });
    expect(pdf.text).toContain('word49');
    // Only the italic was added: nothing upright is missing from the page, but bold is.
    expect(check(project, produced).map((f) => f.key)).toContain('font-no-bold');
    await removeFamily('Libertinus Serif');
  });

  it('reports a font whose licence forbids embedding', async () => {
    await addFont(file('no-embedding.ttf', ownFont('EBGaramond', 'Garamond', 'Lockfont', 2)));
    const { project, produced } = await set(article([paragraph('p', 10)]), { master: master('builtin:classic', { fonts: { body: 'local:EB Lockfont' } }) });
    expect(check(project, produced).find((f) => f.key === 'font-forbidden')).toMatchObject({ level: 'error' });
    await removeFamily('EB Lockfont');
  });

  it('takes every font of a collection, and embeds the right one', async () => {
    const ttc = collection([ownFont('EBGaramond', 'Garamond', 'Firstone', 0), ownFont('SourceSans3', 'Source', 'Secone', 0)]);
    const added = await addFont(file('both.ttc', ttc));
    expect(added).toMatchObject({ families: [expect.stringContaining('Firstone'), expect.stringContaining('Secone')] });
    const second = (added as { families: string[] }).families[1]!;
    const { project, produced } = await set(article([paragraph('p', 10)]), { master: master('builtin:classic', { fonts: { body: `local:${second}` } }) });
    const pdf = readPdf((await producePdf(project, produced, { watermark: null, pages: [], standards: [] })).data);
    expect(pdf.text).toContain('word9');
    expect(pdf.fonts.every((f) => f.embedded)).toBe(true);
    for (const family of (added as { families: string[] }).families) await removeFamily(family);
  });
});
vi.setConfig({ testTimeout: 30_000 });

describe('fonts in slices', () => {
  it.each(Object.keys(SLICES))('knows which characters %s lacks although its ranges name them', async (family) => {
    const { ranges, holes, files } = (await SLICES[family]!()).default;
    const claimed = Object.values(ranges).flatMap(parseUnicodeRange);
    const slices = Object.entries(files).filter(([path]) => path.endsWith('-400-normal.woff')).map(([path]) => new Uint8Array(readFileSync(`.${path}`)));
    const [face] = engine({ type: 'fonts', data: joinSlices(slices, { family, weight: 400 }) }) as FontFace[];
    const lacking = parseUnicodeRange(holes);
    const wrong = new Set<string>();
    for (const [from, to] of claimed) for (let c = from; c <= to; c += 1) if (covers(face!.coverage, c) && covers(lacking, c) ? /\p{Script=Han}/u.test(String.fromCodePoint(c)) : !covers(face!.coverage, c) && !covers(lacking, c)) wrong.add(c.toString(16));
    expect([...wrong]).toEqual([]);
  });
});
