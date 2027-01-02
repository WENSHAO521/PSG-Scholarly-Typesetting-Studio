// @vitest-environment node
import { strToU8 } from 'fflate';
import { beforeAll, expect, it } from 'vitest';
import { emptyArticle, paragraph, type Article, type Block, type FigureImage } from '../src/document/model';
import { colourSpace, imageResource, imageSize, sniffImage, unsafePicture, canPrint, type Resource } from '../src/resources/resource';
import { tiffToPng, writePng } from '../src/resources/tiff';
import { saveResource } from '../src/storage/db';
import { set, words, producePdf } from './typesetting';

const pixels = (w: number, h: number) => Uint8Array.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 ? 255 : (i * 7) % 256));
/** An uncompressed RGB or CMYK TIFF, little-endian. */
function tiff(w: number, h: number, photometric: 2 | 5): Uint8Array<ArrayBuffer> {
  const samples = photometric === 5 ? 4 : 3;
  const data = Uint8Array.from({ length: w * h * samples }, (_, i) => (i * 11) % 256);
  const entries: [number, number, number, number][] = [[256, 4, 1, w], [257, 4, 1, h], [258, 3, 1, 8], [259, 3, 1, 1], [262, 3, 1, photometric], [273, 4, 1, 8], [277, 3, 1, samples], [278, 4, 1, h], [279, 4, 1, data.length]];
  const at = 8 + data.length + (data.length % 2);
  const out = new Uint8Array(at + 2 + entries.length * 12 + 4);
  const view = new DataView(out.buffer);
  out.set([0x49, 0x49, 0x2a, 0]);
  view.setUint32(4, at, true);
  out.set(data, 8);
  view.setUint16(at, entries.length, true);
  entries.forEach(([tag, type, count, value], i) => {
    const e = at + 2 + i * 12;
    view.setUint16(e, tag, true); view.setUint16(e + 2, type, true); view.setUint32(e + 4, count, true);
    if (type === 3) view.setUint16(e + 8, value, true); else view.setUint32(e + 8, value, true);
  });
  return out;
}
const svg = (inner: string, head = 'width="40mm" viewBox="0 0 80 40"') => strToU8(`<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" ${head}>${inner}</svg>`) as Uint8Array<ArrayBuffer>;
const pdf = strToU8('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]/Contents 4 0 R/Resources<<>>>>endobj\n4 0 obj<</Length 24>>stream\n1 0 0 rg 20 20 80 50 re f\nendstream endobj\ntrailer<</Root 1 0 R>>\n%%EOF') as Uint8Array<ArrayBuffer>;

it('knows pictures by their content and reads their size and colours', () => {
  expect(sniffImage(svg('<rect/>'))).toBe('image/svg+xml');
  expect(sniffImage(strToU8('<html><svg></svg></html>'))).toBeNull();
  expect(imageSize(svg('')) as object).toEqual({ width: expect.closeTo(151.18, 1) as number, height: expect.closeTo(75.59, 1) as number });
  expect(imageSize(tiff(6, 4, 2))).toEqual({ width: 6, height: 4 });
  expect(colourSpace(tiff(6, 4, 5))).toBe('cmyk');
  expect(colourSpace(tiff(6, 4, 2))).toBe('rgb');
  expect(sniffImage(pdf)).toBe('application/pdf');
  expect(imageSize(pdf)).toEqual({ width: expect.closeTo(266.7, 1) as number, height: expect.closeTo(133.3, 1) as number });
});
it('turns away drawings with scripts, entities or linked files, and locked PDFs', async () => {
  for (const inner of ['<script>1</script>', '<g onload="x()"/>', '<foreignObject/>']) expect(unsafePicture(svg(inner), 'image/svg+xml')).toBe('active');
  for (const inner of ['<image href="https://example.org/a.png"/>', '<rect fill="url(http://x/y)"/>', '<use xlink:href="other.svg#a"/>']) expect(unsafePicture(svg(inner), 'image/svg+xml')).toBe('linked');
  expect(unsafePicture(svg('<use href="#a"/><rect fill="url(#b)"/><image href="data:image/png;base64,AAAA"/>'), 'image/svg+xml')).toBeNull();
  expect(await imageResource(svg('<script/>'))).toBeNull();
  expect(unsafePicture(strToU8('%PDF-1.4 trailer<</Encrypt 5 0 R>>'), 'application/pdf')).toBe('locked');
});
it('decodes TIFF pixel for pixel', () => {
  const source = tiff(6, 4, 2);
  const png = tiffToPng(source);
  expect(imageSize(png)).toEqual({ width: 6, height: 4 });
  const rgba = new Uint8Array(6 * 4 * 4).fill(255);
  for (let i = 0; i < 24; i++) rgba.set(source.subarray(8 + i * 3, 11 + i * 3), i * 4);
  expect(png).toEqual(writePng(rgba, 6, 4));
});

let made: Record<string, Resource>;
beforeAll(async () => {
  const take = async (bytes: Uint8Array<ArrayBuffer>) => (await imageResource(bytes, undefined, canPrint))!;
  made = { png: await take(writePng(pixels(60, 30), 60, 30) as Uint8Array<ArrayBuffer>), tiff: await take(tiff(60, 30, 2)), svg: await take(svg('<rect width="80" height="40" fill="teal"/>')), pdf: await take(pdf) };
  await Promise.all(Object.values(made).map(saveResource));
});
const picture = (name: string, change: Partial<FigureImage> = {}): FigureImage => ({ resource: made[name]!.id, width: 400, height: 200, alt: name, ...change });
const text = (id: string): Block => ({ ...paragraph([{ text: 'Words of the article. '.repeat(60) }]), id });
const sample = (figure: Partial<Extract<Block, { type: 'figure' }>>, columns?: object): Article => ({
  ...emptyArticle('en'), title: [{ text: 'Figures' }],
  body: [text('p1'), { ...paragraph([{ text: 'See ' }, { xref: 'f', part: 'two' }, { text: '.' }]), id: 'p2' }, { id: 'f', type: 'figure', images: [], caption: [{ text: 'A caption' }], ...figure }, text('p3'), text('p4'), text('p5')],
  ...columns,
});
it('draws PNG, TIFF, SVG and PDF, with letters, captions and the source of a figure', async () => {
  const article = sample({ images: [picture('png'), picture('tiff', { id: 'two', caption: [{ text: 'the second' }] }), picture('svg'), picture('pdf')], parts: 'A', columns: 2, source: 'own drawing', rights: '© the authors' });
  const { project, produced, text: pages } = await set(article);
  expect(produced.options.undrawable?.size).toBe(0);
  const all = words(pages);
  for (const part of ['See Figure 1B', 'the second', 'Source: own drawing', '© the authors']) expect(all.replace(/\s+/g, ' ')).toContain(part);
  expect((await producePdf(project, produced, { watermark: null, pages: [], standards: [] })).matches).toBe(true);
});
it('shows a part of a picture and keeps its place', async () => {
  const whole = await set(sample({ images: [picture('png')] }), { adjustments: { f: { width: 60 } } });
  const cut = await set(sample({ images: [picture('png', { crop: { left: 0, top: 0.25, right: 0, bottom: 0.25 } })] }), { adjustments: { f: { width: 60 } } });
  const height = (r: typeof whole) => r.regions.find((x) => x.id === 'block:f')!.height;
  expect(height(whole) - height(cut)).toBeCloseTo((60 * 72) / 25.4 / 4, 0);
});
it('gives a figure a page of its own while the text goes on', async () => {
  const { regions, pages } = await set(sample({ images: [picture('png')] }), { adjustments: { f: { ownPage: true } } });
  const at = regions.find((r) => r.id === 'block:f')!.page;
  expect(regions.filter((r) => r.page === at && r.id.startsWith('block:')).map((r) => r.id)).toEqual(['block:f']);
  expect(pages.length).toBeGreaterThan(at);
});
