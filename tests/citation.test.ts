// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { emptyArticle, inlineText, paragraph, plain, type Article, type Inline, type Reference } from '../src/document/model';
import { format, runsOf } from '../src/citation/engine';
import type { Item } from '../src/citation/model';
import { loadStyle, readStyle, STYLES, type StyleId } from '../src/citation/styles';

/** Invented works by invented people. None of them exists. */
const works: Record<string, Item> = {
  lee: { type: 'article-journal', author: [{ family: 'Leeward', given: 'Ada' }, { family: 'Northam', given: 'Ben' }], title: 'An invented article about <i>nothing</i>', 'container-title': 'Journal of Invented Studies', volume: '4', issue: '2', page: '10-21', issued: { 'date-parts': [[2021]] }, DOI: '10.5555/invented.1' },
  kim: { type: 'book', author: [{ family: 'Abbott', given: 'Cleo' }], title: 'A Book That Was Never Written', publisher: 'Invented Press', 'publisher-place': 'Nowhere', issued: { 'date-parts': [[2019]] } },
  web: { type: 'webpage', author: [{ literal: 'Office of Invented Data' }], title: 'A page that does not exist', URL: 'https://example.org/page', accessed: { 'date-parts': [[2026, 5, 1]] } },
};
const reference = (id: string): Reference => ({ id, content: [], item: works[id]! });
const article = (runs: Inline[][], references: Reference[], change: Partial<Article> = {}): Article => ({ ...emptyArticle('en'), body: runs.map((r) => paragraph(r)), references, ...change });
const cite = (ids: string[], more = {}): Inline => ({ cite: ids, ...more });
const set = async (a: Article, style: StyleId) => {
  const made = format(a, await loadStyle(style, a.language));
  return { ...made, texts: [...made.citations.values()].map((r) => inlineText(r)), list: made.entries.map((e) => `${e.marker}${e.marker ? ' ' : ''}${inlineText(e.runs)}`) };
};
const both = article([[{ text: 'See ' }, cite(['lee', 'kim'])], [cite(['kim'])]], [reference('web'), reference('lee'), reference('kim')]);

describe('citations by CSL', () => {
  it.each(STYLES.map((s) => [s.id, s.kind] as const))('%s cites and lists every work', async (id, kind) => {
    const { texts, entries, list, notes } = await set(both, id);
    expect(texts).toHaveLength(2);
    expect(entries.map((e) => e.id).sort()).toEqual(['kim', 'lee', 'web']);
    expect(list.join(' ')).toContain('A Book That Was Never Written'.slice(0, 6));
    expect(notes).toBe(kind === 'note');
    // The Chinese standard also numbers the list that goes with notes.
    if (id !== 'gb-note') expect(entries.every((e) => (kind === 'numeric') === /\d/.test(e.marker))).toBe(true);
    for (const text of [...texts, ...list]) expect(text).not.toMatch(/<|&#|undefined|\[object/);
  });

  it('words them as the style prescribes', async () => {
    expect((await set(both, 'apa')).texts).toEqual(['(Abbott, 2019; Leeward & Northam, 2021)', '(Abbott, 2019)']);
    expect((await set(both, 'apa')).list[0]).toBe('Abbott, C. (2019). A Book That Was Never Written. Invented Press.');
    expect((await set(both, 'ieee')).texts).toEqual(['[1], [2]', '[2]']);
    const vancouver = await set(both, 'vancouver');
    expect(vancouver.entries.map((e) => e.id)).toEqual(['lee', 'kim', 'web']);
    expect((await set(both, 'mla')).texts[1]).toBe('(Abbott)');
  });

  it('keeps italics, drops no mark-up from titles, and links identifiers', async () => {
    const { entries } = await set(both, 'apa');
    const lee = entries.find((e) => e.id === 'lee')!;
    expect(lee.runs.find((r) => r.text.includes('nothing'))?.marks).toEqual(['italic']);
    expect(lee.runs.find((r) => r.href)?.href).toBe('https://doi.org/10.5555/invented.1');
    const odd = article([[cite(['x'])]], [{ id: 'x', content: [], item: { type: 'book', title: 'Is 1 < 2 & <script>alert(1)</script>?' } }]);
    const made = await set(odd, 'apa');
    expect(made.list[0]).toContain('Is 1 < 2 & <script>alert(1)</script>?');
  });

  it('takes pages, words around a citation, and the author as part of the sentence', async () => {
    const a = article([[cite(['lee'], { details: { lee: { locator: '12-14', prefix: 'see', suffix: 'with caution' } } })], [cite(['lee'], { mode: 'in-text' })], [cite(['lee'], { mode: 'year-only' })]], [reference('lee')]);
    expect((await set(a, 'apa')).texts).toEqual(['(see Leeward & Northam, 2021, pp. 12–14 with caution)', 'Leeward and Northam (2021)', '(2021)']);
  });

  it('renumbers when the text changes, and tells two works of one year apart', async () => {
    const turned = article([[cite(['kim'])], [cite(['lee'])]], both.references);
    expect((await set(turned, 'ieee')).entries.slice(0, 2).map((e) => [e.id, e.marker])).toEqual([['kim', '[1]'], ['lee', '[2]']]);
    const twins = [1, 2].map((n): Reference => ({ id: `t${n}`, content: [], item: { ...works.kim!, title: `Twin ${n}` } }));
    expect((await set(article([[cite(['t1']), cite(['t2'])]], twins), 'apa')).texts).toEqual(['(Abbott, 2019a)', '(Abbott, 2019b)']);
  });

  it('leaves the wording of an entry without data alone, but cites and sorts it', async () => {
    const own: Reference = { id: 'own', content: plain('Middleton, Q. (2020). Wording typed by an author.') };
    const made = await set(article([[cite(['own'])]], [reference('lee'), own, reference('kim')]), 'apa');
    expect(made.texts).toEqual(['(Middleton, 2020)']);
    expect(made.entries.map((e) => e.id)).toEqual(['kim', 'lee', 'own']);
    expect(made.entries[2]!.runs).toEqual([]);
  });

  it('follows the language of the article', async () => {
    const two = article([[cite(['lee'])]], [reference('lee')], { language: 'ko' });
    expect((await set(two, 'chicago-author-date')).texts[0]).toContain('Leeward');
  });

  it('reads the HTML of the processor and nothing else', () => {
    expect(runsOf('A <i>b <b>c</b></i> &#38; d<sup>2</sup>')).toEqual([{ text: 'A ' }, { text: 'b ', marks: ['italic'] }, { text: 'c', marks: ['italic', 'bold'] }, { text: ' & d' }, { text: '2', marks: ['sup'] }]);
    expect(runsOf('<a href="javascript:x">y</a>')).toEqual([{ text: 'y' }]);
  });

  it('checks a style file before it is used', async () => {
    const { xml } = await loadStyle('ieee', 'en');
    expect(readStyle(xml)).toEqual({ title: 'IEEE Reference Guide version 11.29.2023', kind: 'numeric' });
    expect(() => readStyle('<html/>')).toThrow('not-csl');
    expect(() => readStyle(xml.replace('<citation', '<x'))).toThrow('dependent');
  });
});
