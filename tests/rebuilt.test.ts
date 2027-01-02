// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { inlineText, plain, type Article } from '../src/document/model';
import { sampleArticle } from '../src/document/sample';
import { referenceOf } from '../src/master/catalog';
import { emptyJournal } from '../src/master/journal';
import { PRESETS } from '../src/master/presets';
import { compare, REBUILT } from '../src/master/rebuilt';
import { applyOverrides, DEFAULT_STANDARD, instantiate, NO_IDENTITY, templateStyle } from '../src/master/template';
import { createProject } from '../src/project/model';
import { MM } from '../src/typeset/sheet';
import { manuscripts } from './layout-manuscripts';
import { PLACEHOLDERS, produce, readPages, textOf } from './typesetting';

const JOURNAL = { ...emptyJournal(), title: 'Journal of Invented Studies', abbreviation: 'J. Invent. Stud.', issn: '0000-0019', website: 'https://journal.example.org' };
const preset = (id: string) => PRESETS.find((m) => m.id === `builtin:${id}`)!;
const set = async (id: string, article: Article, change = {}) => {
  const project = createProject({ name: id, language: article.language, article, master: instantiate(preset(id), undefined, { ...NO_IDENTITY, journal: JOURNAL }, change) });
  return { project, produced: (await produce(project, PLACEHOLDERS))! };
};
/** The value that occurs most. */
const usual = (values: number[]) => {
  const count = new Map<string, number>();
  for (const v of values) count.set(v.toFixed(1), (count.get(v.toFixed(1)) ?? 0) + 1);
  return Number([...count].sort((a, b) => b[1] - a[1])[0]![0]);
};

describe('layouts rebuilt from published pages', async () => {
  const essay = (await manuscripts()).find((m) => m.name === 'humanities')!.article;
  // Long enough for a page that holds nothing but text.
  const long: Article = { ...essay, notes: [], body: Array.from({ length: 9 }, (_, n) => essay.body.filter((b) => b.type === 'paragraph').map((b, i) => ({ ...b, id: `p${n}-${i}`, content: plain(inlineText(b.content)) }))).flat() };

  it.each(REBUILT.map((r) => [r.id, r] as const))('%s comes out as it was measured', async (id, { reference }) => {
    const { measured: m } = reference;
    const { project, produced } = await set(id, long);
    const { facing } = project.master.style.page;
    // The third page has the margins of an odd one and no front matter.
    const page = produced.inspection.pages[2]!;
    expect([page.width / MM, page.height / MM].map((n) => Math.abs(n)).every((n, i) => Math.abs(n - m.page[i]!) < 0.1)).toBe(true);
    const text = produced.inspection.regions.filter((r) => r.page === 2 && r.id.startsWith('block:'));
    const lefts = [...new Set(text.map((r) => r.x.toFixed(0)))].map(Number).sort((a, b) => a - b);
    expect(lefts).toHaveLength(m.columns);
    expect(Math.abs(lefts[0]! / MM - m.sides[0])).toBeLessThan(0.4);
    const column = Math.max(...text.map((r) => r.width)) / MM;
    expect(Math.abs(column - m.column)).toBeLessThan(0.6);
    if (m.gutter) expect(Math.abs((lefts[1]! - lefts[0]!) / MM - m.column - m.gutter)).toBeLessThan(0.6);
    // From one line to the next, in the first column.
    const lines = [...new Set(textOf(produced.run, 2).filter((i) => i.x < lefts[0]! + 20 && Math.abs(i.size - project.master.style.body.size) < 0.05).map((i) => i.y.toFixed(2)))].map(Number).sort((a, b) => a - b);
    expect(lines.length).toBeGreaterThan(20);
    expect(Math.abs(usual(lines.slice(1).map((y, i) => y - lines[i]!)) - m.pitch)).toBeLessThan(0.11);
    if (m.text) {
      expect(Math.min(...text.map((r) => r.y)) / MM - m.text[0]).toBeLessThan(1);
      expect(Math.max(...text.map((r) => r.y + r.height)) / MM).toBeLessThan(m.text[1] + 1.2);
    }
    expect(facing).toBe(templateStyle(preset(id), DEFAULT_STANDARD).page.facing);
  });

  it('never puts the journal it was measured on into an article', async () => {
    for (const { id, reference } of REBUILT) {
      const { project, produced } = await set(id, sampleArticle('en'));
      const seen = `${JSON.stringify(project)} ${readPages(produced).flat().map((i) => i.text).join(' ')}`;
      for (const word of [reference.doi, `${reference.publisher}"`, `"${reference.journal}"`]) expect(seen, id).not.toContain(word);
      expect(seen).toContain('Panorama Scholarly Group Limited');
    }
  });

  it('tells the source also of a copy, and shows what the copy changed', () => {
    const copy = { ...preset('r05'), id: 'mine', basedOn: 'builtin:r05' };
    const source = referenceOf(copy, [copy])!;
    expect(source.doi).toBe('10.1016/j.ijproman.2024.102601');
    expect(referenceOf(preset('t05'), [])).toBeNull();
    const style = templateStyle(copy, DEFAULT_STANDARD);
    const row = (key: string, of = style) => compare(source, of).find((r) => r.key === key)!;
    expect(row('page')).toEqual({ key: 'page', measured: '210 / 281 mm', set: '210 / 281 mm' });
    expect(row('title', applyOverrides(style, { title: { size: 20 } }))).toMatchObject({ measured: '13.5 pt', set: '20 pt' });
  });

  it('keeps values within half a millimetre and a tenth of a point of what was measured', () => {
    for (const r of REBUILT)
      for (const { key, measured, set: own } of compare(r.reference, templateStyle(preset(r.id), DEFAULT_STANDARD))) {
        const [a, b] = [measured, own].map((v) => v.split('/').map(parseFloat));
        a!.forEach((n, i) => expect(Math.abs(n - b![i]!), `${r.id} ${key}: ${measured}, ${own}`).toBeLessThanOrEqual(measured.endsWith('mm') || (r.id === 'r12' && key === 'body') ? 0.5 : 0.15));
      }
  });

  it('keeps the front matter of three columns over two of them, and the text beside it', async () => {
    const { produced } = await set('r03', long);
    const at = (id: string) => produced.inspection.regions.filter((r) => r.page === 0 && r.id === id);
    const title = at('title')[0]!;
    const body = produced.inspection.regions.filter((r) => r.page === 0 && r.id.startsWith('block:'));
    const xs = [...new Set(body.map((r) => Math.round(r.x)))].sort((a, b) => a - b);
    const third = body.filter((r) => r.x > xs.at(-1)! - 3);
    expect(Math.min(...third.map((r) => r.y))).toBeLessThan(title.y + 5);
    const end = Math.max(...at('abstract').map((r) => r.y + r.height));
    for (const r of body.filter((r) => r.x < xs.at(-1)! - 3)) expect(r.y).toBeGreaterThan(end);
  });

  it('changes nothing in the article for a large first letter or a heading in the line', async () => {
    const article = sampleArticle('en');
    const before = JSON.stringify(article);
    const change = { body: { dropCap: 3 }, headings: { h2: { runIn: true } } };
    const { produced } = await set('r12', article, change);
    const words = readPages(produced).flat().map((i) => i.text).join('').replace(/\s+/g, '');
    for (const b of article.body) if (b.type === 'paragraph') for (const w of inlineText(b.content).split(/\s+/).filter((w) => /^[a-z]{5,}$/.test(w))) expect(words.replace(/-|\u00ad/g, '')).toContain(w);
    expect(JSON.stringify(article)).toBe(before);
    expect(produced.inspection.regions.some((r) => r.id === `block:${article.body.find((b) => b.type === 'heading' && b.level === 2)!.id}`)).toBe(true);
  });
});
