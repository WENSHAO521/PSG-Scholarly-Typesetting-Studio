// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
// First, so that everything after it talks to the engine directly.
import { article, engine, master, paragraph, producePdf, readPdf, set } from './typesetting';
import { check } from '../src/checks/check';
import { ARTICLE_LANGUAGES } from '../src/document/model';
import { FILES, fontOrder, SCRIPTS, SLICES } from '../src/fonts/catalog';
import { addFont, embeddingOf, mayEmbed, removeFamily, useFonts } from '../src/fonts/local';
import { covers, parseUnicodeRange } from '../src/fonts/ranges';
import { FONT_IDS } from '../src/master/model';
import type { FontFace } from '../src/typeset/protocol';

const read = (name: string) => new Uint8Array(readFileSync(`src/fonts/files/${name}.ttf`));
const latin = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);

/** A bundled font under another name and with other permissions, as a font a user might add. */
function variant(source: string, from: string, to: string, fsType: number): Uint8Array<ArrayBuffer> {
  const bytes = read(source);
  const view = new DataView(bytes.buffer);
  const tables = new Map(Array.from({ length: view.getUint16(4) }, (_, i) => [latin(bytes.subarray(12 + i * 16, 16 + i * 16)), { at: view.getUint32(20 + i * 16), length: view.getUint32(24 + i * 16) }]));
  view.setUint16(tables.get('OS/2')!.at + 8, fsType);
  const { at, length } = tables.get('name')!;
  const wide = (text: string) => [...text].flatMap((c) => [0, c.charCodeAt(0)]);
  const [a, b] = [wide(from), wide(to)];
  if (a.length !== b.length) throw new Error('names must be of one length');
  for (let i = at; i < at + length - a.length; i += 1) if (a.every((v, k) => bytes[i + k] === v)) bytes.set(b, i);
  return bytes as Uint8Array<ArrayBuffer>;
}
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
    expect(await addFont(file('ok.ttf', variant('EBGaramond', 'Garamond', 'Testfont', 0)))).toEqual({ families: ['EB Testfont'] });
    const m = master('builtin:classic', { fonts: { body: 'local:EB Testfont' } });
    const { project, produced } = await set(article([paragraph('p', 50)]), { master: m });
    expect(check(project, produced).some((f) => f.key.startsWith('font-'))).toBe(false);
    expect(produced.inspection.fonts.map((f) => f.family)).toContain('EB Testfont');
    const pdf = readPdf((await producePdf(project, produced, { watermark: null, pages: [], standards: [] })).data);
    expect(pdf.text).toContain('word49');
    await removeFamily('EB Testfont');
    expect(useFonts.getState().families.size).toBe(0);
    const without = await set(article([paragraph('p', 50)]), { master: m });
    expect(check(without.project, without.produced).map((f) => f.key)).toContain('font-missing');
  });

  it('reports a font whose licence forbids embedding', async () => {
    await addFont(file('no-embedding.ttf', variant('EBGaramond', 'Garamond', 'Lockfont', 2)));
    const { project, produced } = await set(article([paragraph('p', 10)]), { master: master('builtin:classic', { fonts: { body: 'local:EB Lockfont' } }) });
    expect(check(project, produced).find((f) => f.key === 'font-forbidden')).toMatchObject({ level: 'error' });
    await removeFamily('EB Lockfont');
  });

  it('takes every font of a collection, and embeds the right one', async () => {
    const ttc = collection([variant('EBGaramond', 'Garamond', 'Firstone', 0), variant('SourceSans3', 'Source', 'Secone', 0)]);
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
