import { describe, expect, it } from 'vitest';
import { emptyArticle, type Article, type Block } from '../src/document/model';
import { sampleArticle } from '../src/document/sample';
import { layoutArticle, LineCache, linesToTake } from '../src/layout/compose';
import type { Font, LayoutResult } from '../src/layout/model';
import { breakParagraph, lineText, type ParagraphOptions, type TextStyle } from '../src/layout/paragraph';
import { segment } from '../src/layout/segment';
import { MM } from '../src/layout/units';
import { PRESETS } from '../src/master/presets';
import type { JournalMaster } from '../src/master/model';
import { measure } from './helpers';

const font: Font = { families: ['Test'], weight: 400, italic: false };
const style: TextStyle = { font, eastAsianFont: font, size: 10 };
const lines = (text: string, width: number, options: Partial<ParagraphOptions> = {}) => breakParagraph([{ text, style }], { width, align: 'left', chinese: false, ...options }, measure);
const texts = (text: string, width: number, options?: Partial<ParagraphOptions>) => lines(text, width, options).map(lineText);
const placeholders = { title: 'Title', journal: 'Journal' };
const classic: JournalMaster = PRESETS[0];

describe('segments', () => {
  const breaks = (text: string, chinese = false) => segment(text, chinese).map((s) => s.text + (s.breakAfter ? '|' : '')).join('');
  it('keeps words whole and breaks after spaces, hyphens and dashes', () => {
    expect(breaks('one well-known fact')).toBe('one |well-|known |fact');
    expect(breaks('2020-21 and -5')).toBe('2020-21 |and |-5');
  });
  it('breaks between Chinese characters but not before closing or after opening marks', () => {
    expect(breaks('排版（字體），好。', true)).toBe('排|版|（字|體），|好。');
    expect(breaks('他說「好」', true)).toBe('他|說|「好」');
  });
  it('keeps the two-character ellipsis and dash together', () => {
    expect(breaks('省略……好', true)).toBe('省|略……|好');
  });
  it('treats curly quotes by their surroundings', () => {
    const kinds = (text: string) => segment(text, true).filter((s) => /[“”]/.test(s.text)).map((s) => s.kind);
    expect(kinds('他说“你好”。')).toEqual(['cjk', 'cjk']);
    expect(kinds('the “word” here')).toEqual(['word']);
  });
  it('breaks Korean between spacing units only', () => {
    expect(breaks('한국어 논문을')).toBe('한국어 |논문을');
  });
  it('lets long addresses break after punctuation', () => {
    expect(breaks('https://example.org/a/b')).toBe('https://|example.|org/|a/|b');
  });
  it('keeps no-break spaces', () => {
    expect(breaks('Fig.\u00a03 shows')).toBe('Fig.\u00a03 |shows');
  });
});

describe('paragraphs', () => {
  it('fills lines greedily and lets spaces hang', () => {
    // 5 units per character: "aaaa bbbb" is 45 wide.
    expect(texts('aaaa bbbb cccc', 45)).toEqual(['aaaa bbbb', 'cccc']);
    expect(texts('aaaa bbbb cccc', 44)).toEqual(['aaaa', 'bbbb', 'cccc']);
  });
  it('justifies every line but the last, exactly to the measure', () => {
    const [first, last] = lines('aa bb cc dd', 45, { align: 'justify' });
    expect(first!.width).toBe(45);
    expect(first!.fragments[0]!.wordSpacing).toBeCloseTo((45 - 40) / 2);
    expect(last!.fragments[0]!.wordSpacing).toBe(0);
  });
  it('justifies Chinese between characters', () => {
    const [first] = lines('一二三四五六七八', 45, { align: 'justify', chinese: true });
    expect(lineText(first!)).toBe('一二三四');
    expect(first!.fragments[0]!.letterSpacing).toBeCloseTo(5 / 3);
  });
  it('sets unspaced Western words slightly apart from Chinese, except at the start of a line', () => {
    const [line] = lines('中A文', 200, { chinese: true });
    expect(line!.fragments.map((f) => f.x)).toEqual([0, 12, 19]);
    expect(lines('中 A', 200, { chinese: true })[0]!.width).toBe(20);
  });
  it('keeps superscripts close to Chinese characters', () => {
    const result = breakParagraph([{ text: '甲', style }, { text: '1', style: { ...style, size: 6, dy: -3 } }, { text: '乙', style }], { width: 200, align: 'left', chinese: true }, measure);
    expect(result[0]!.fragments.map((f) => f.x)).toEqual([0, 10, 13]);
  });
  it('breaks a word that is wider than the line and loses nothing', () => {
    const result = texts('abcdefghij', 20);
    expect(result).toEqual(['abcd', 'efgh', 'ij']);
    expect(texts('x', 2)).toEqual(['x']);
  });
  it('indents the first line only and centres on request', () => {
    const [first, second] = lines('aaaa bbbb', 25, { indent: 5 });
    expect([first!.fragments[0]!.x, second!.fragments[0]!.x]).toEqual([5, 0]);
    expect(lines('aa', 30, { align: 'center' })[0]!.fragments[0]!.x).toBe(10);
  });
  it('keeps a word whole across a change of style', () => {
    const raised = { ...style, size: 5, dy: -3 };
    const result = breakParagraph([{ text: 'aaaa H', style }, { text: '2', style: raised }, { text: 'O', style }], { width: 30, align: 'left', chinese: false }, measure);
    expect(result.map(lineText)).toEqual(['aaaa', 'H2O']);
    expect(result[1]!.fragments.map((f) => f.size)).toEqual([10, 5, 10]);
  });
});

const paragraph = (id: string, words: number): Block => ({ id, type: 'paragraph', content: [{ text: Array.from({ length: words }, (_, i) => `word${i}`).join(' ') }] });
const article = (body: Block[], change: Partial<Article> = {}): Article => ({ ...emptyArticle('en'), title: 'A title', body, ...change });
const layout = (a: Article, m = classic) => layoutArticle(a, m, measure, placeholders);
const bodyText = (result: LayoutResult, id: string) =>
  result.pages.flatMap((p) => p.items.flatMap((i) => (i.type === 'text' && typeof i.source === 'object' && i.source.block === id ? [lineText(i.line)] : [])));

describe('pages', () => {
  it('flows a long article over several pages without losing or repeating text', () => {
    const a = article(Array.from({ length: 40 }, (_, i) => paragraph(`p${i}`, 90 + i)));
    const result = layout(a);
    expect(result.pages.length).toBeGreaterThan(4);
    for (const block of a.body) expect(bodyText(result, block.id).join(' ')).toBe(block.content[0]!.text);
  });

  it('keeps every line inside the margins', () => {
    const { margins } = classic.style.page;
    const result = layout({ ...sampleArticle('zh-Hant'), body: Array.from({ length: 6 }, () => sampleArticle('zh-Hant').body).flat().map((b, i) => ({ ...b, id: String(i) })) });
    for (const page of result.pages) {
      for (const item of page.items) {
        if (item.type !== 'text') continue;
        expect(item.x + item.line.width).toBeLessThanOrEqual(result.size.width - margins.right * MM + 0.1);
        if (typeof item.source === 'object') {
          expect(item.y).toBeGreaterThan(margins.top * MM);
          expect(item.y).toBeLessThan(result.size.height - margins.bottom * MM);
        }
      }
    }
  });

  it('never strands a heading or a single line, wherever the page ends', () => {
    const total = (counts: number[]) => counts.reduce((sum, n) => sum + n, 0);
    // Three lines cannot be divided, so they need more room under a heading than a longer paragraph does.
    for (const [after, lineCount] of [[30, 3], [40, 4], [260, null]] as const) {
      for (let words = 200; words < 420; words += 7) {
        const result = layout(article([paragraph('a', words), { id: 'h', type: 'heading', level: 1, content: [{ text: 'Heading' }] }, paragraph('b', after)]));
        const linesOn = (id: string) => result.pages.map((p) => p.items.filter((i) => i.type === 'text' && typeof i.source === 'object' && i.source.block === id).length);
        if (lineCount) expect(total(linesOn('b'))).toBe(lineCount);
        const headingPage = linesOn('h').findIndex((n) => n > 0);
        expect(linesOn('b')[headingPage]).toBeGreaterThanOrEqual(2);
        for (const id of ['a', 'b']) expect(linesOn(id).filter((n) => n === 1)).toEqual([]);
      }
    }
  });

  it('decides how many lines stay together', () => {
    expect(linesToTake(5, 9, true, false)).toBe(5);
    expect(linesToTake(5, 4, true, false)).toBe(3);
    expect(linesToTake(5, 1, true, false)).toBe(0);
    expect(linesToTake(3, 2, true, false)).toBe(0);
    expect(linesToTake(2, 1, false, true)).toBe(1);
  });

  it('numbers pages from the first page of the article and records where blocks start', () => {
    const base = article([paragraph('a', 900), paragraph('b', 900)]);
    const result = layout({ ...base, publication: { ...base.publication, firstPage: 101 } });
    expect(result.pages.map((p) => p.number)).toEqual(result.pages.map((_, i) => 101 + i));
    expect(result.pageOfBlock.get('a')).toBe(0);
    expect(result.pageOfBlock.get('b')).toBeGreaterThan(0);
  });

  it('shows running heads from the second page, shortened to fit', () => {
    const result = layout(article([paragraph('a', 1500)], { runningTitle: 'Long running title '.repeat(20) }));
    const heads = (i: number) => result.pages[i]!.items.filter((item) => item.type === 'text' && item.y < 20 * MM);
    expect(heads(0)).toHaveLength(0);
    expect(heads(1)).toHaveLength(1);
    const [head] = heads(1);
    expect(head!.type === 'text' && lineText(head!.line)).toMatch(/…$/);
  });

  it('marks an empty title as a placeholder and prints one page for an empty article', () => {
    const result = layout(emptyArticle('ko'));
    expect(result.pages).toHaveLength(1);
    expect(result.pages[0]!.items.filter((i) => i.type === 'text' && i.placeholder)).toHaveLength(2);
  });

  it('survives the tightest page the panel allows', () => {
    const tight = structuredClone(classic);
    Object.assign(tight.style.page.margins, { top: 60, bottom: 60, left: 60, right: 60 });
    Object.assign(tight.style.body, { size: 16, leading: 2.6 });
    tight.style.title.size = 40;
    const a = sampleArticle('en');
    const result = layout(a, tight);
    for (const block of a.body) expect(bodyText(result, block.id).join('').replace(/\s/g, '')).toContain(block.content.map((r) => r.text).join('').replace(/\s/g, ''));
  });

  it('reuses lines of untouched blocks but not when their surroundings change them', () => {
    const cache = new LineCache();
    const [a, b] = [paragraph('a', 50), paragraph('b', 50)];
    const heading: Block = { id: 'a', type: 'heading', level: 1, content: [{ text: 'Now a heading' }] };
    const first = layoutArticle(article([a, b]), classic, measure, placeholders, cache);
    const second = layoutArticle(article([heading, b]), classic, measure, placeholders, cache);
    const firstX = (r: LayoutResult) => r.pages[0]!.items.flatMap((i) => (i.type === 'text' && typeof i.source === 'object' && i.source.block === 'b' ? [i.line.fragments[0]!.x] : []))[0];
    expect(firstX(first)).toBeGreaterThan(0);
    expect(firstX(second)).toBe(0);
  });

  it('lays out a book-length article quickly', () => {
    const a = article(Array.from({ length: 1000 }, (_, i) => paragraph(`p${i}`, 100)));
    const cache = new LineCache();
    layoutArticle(a, classic, measure, placeholders, cache);
    const start = performance.now();
    layoutArticle({ ...a, body: [paragraph('new', 100), ...a.body.slice(1)] }, classic, measure, placeholders, cache);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
