// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { emptyAuthor, type Article, type Block } from '../src/document/model';
import { sampleArticle } from '../src/document/sample';
import { MM } from '../src/typeset/sheet';
import { article, master, paragraph, set, words } from './typesetting';

const heading = (id: string, text: string, level: 1 | 2 | 3 = 1): Block => ({ id, type: 'heading', level, content: [{ text }] });
const table = (id: string, rows: number, columns = 2, text = (r: number, c: number) => `r${r}c${c}`): Block => ({
  id, type: 'table', caption: [{ text: `Caption ${id}` }], notes: [], headerRows: 1, columns: Array.from({ length: columns }, () => 1),
  rows: [Array.from({ length: columns }, (_, c) => ({ content: [{ text: `Head${c}` }] })), ...Array.from({ length: rows }, (_, r) => Array.from({ length: columns }, (_, c) => ({ content: [{ text: text(r, c) }] })))],
}) as Block;
const two = (change: object = {}) => master('builtin:two-column', change);

describe('pages', () => {
  it('sets a long article over many pages without losing or repeating a word', async () => {
    const body = Array.from({ length: 60 }, (_, p): Block => ({ id: `p${p}`, type: 'paragraph', content: [{ text: Array.from({ length: 150 }, (_, w) => `w${p}x${w}`).join(' ') }] }));
    const plain = { hyphenate: false };
    for (const m of [master('builtin:classic', { body: plain }), two({ body: plain })]) {
      const { pages, text, produced } = await set(article(body), { master: m });
      expect(pages.length).toBeGreaterThan(8);
      expect(words(text).match(/w\d+x\d+/g)).toEqual(body.flatMap((b) => ('content' in b ? (b.content[0] as { text: string }).text.split(' ') : [])));
      expect(produced.inspection.cut).toEqual([]);
    }
  });

  it('keeps text inside the margins, in columns of the chosen width', async () => {
    const { text, project, pages } = await set(article([paragraph('p', 1500)]), { master: two() });
    const { margins, gutter } = project.master.style.page;
    const column = (pages[0]!.width - (margins.left + margins.right + gutter) * MM) / 2;
    const body = text[1]!.filter((i) => i.y > margins.top * MM && i.y < pages[0]!.height - margins.bottom * MM);
    const starts = new Set(body.map((i) => (i.x < pages[0]!.width / 2 ? 'left' : 'right')));
    expect([...starts].sort()).toEqual(['left', 'right']);
    for (const i of body) {
      const from = (i.x < pages[0]!.width / 2 ? margins.left * MM : margins.left * MM + column + gutter * MM);
      expect(i.x).toBeGreaterThanOrEqual(from - 0.1);
      expect(i.x + i.width).toBeLessThanOrEqual(from + column + 0.6);
    }
  });

  it('uses every page size, and its own top margin on the first page', async () => {
    for (const [size, width, height] of [['A4', 210, 297], ['A5', 148, 210], ['Letter', 215.9, 279.4], ['custom', 170, 240]] as const) {
      const { pages } = await set(article([paragraph('p', 30)]), { master: master('builtin:classic', { page: { size, width, height } }) });
      expect(pages.map((p) => [Math.round((p.width / MM) * 10) / 10, Math.round((p.height / MM) * 10) / 10])).toEqual([[width, height]]);
    }
    const top = async (firstTop: number | null) => (await set(article([paragraph('p', 900)]), { master: master('builtin:classic', { page: { firstTop } }) })).text.map((page) => Math.min(...page.filter((i) => i.y > 60).map((i) => i.y)));
    const [a, b] = [await top(null), await top(50)];
    expect(b[0]! - a[0]!).toBeCloseTo(25 * MM, 0);
    expect(b[1]).toBeCloseTo(a[1]!, 1);
  });

  it('mirrors margins and running heads on facing pages', async () => {
    const m = master('builtin:classic', { page: { facing: true, margins: { top: 25, bottom: 24, left: 35, right: 15 } }, footer: { left: 'page', center: 'none', right: 'none' } });
    const { regions } = await set(article([paragraph('p', 1500)]), { master: m });
    const x = [0, 1, 2].map((page) => regions.find((r) => r.page === page && r.id === 'block:p')!.x / MM);
    expect(x.map(Math.round)).toEqual([35, 15, 35]);
  });

  it('numbers pages from the first page of the article and shows running heads from the second', async () => {
    const a = article([paragraph('p', 1200)], { publication: { ...article([]).publication, firstPage: 137 } });
    const { pages, text } = await set(a);
    expect(pages.map((p) => p.number)).toEqual(pages.map((_, i) => 137 + i));
    expect(text.map((page) => page.at(-1)!.text)).toEqual(pages.map((_, i) => String(137 + i)));
    const heads = text.map((page) => page.filter((i) => i.y < 60).map((i) => i.text).join(' '));
    expect(heads[0]).toBe('');
    expect(heads[1]).toContain('A title');
  });

  it('breaks pages and columns where it is told to', async () => {
    const body = [paragraph('a', 40), paragraph('b', 40), paragraph('c', 40)];
    const { regions } = await set(article(body), { master: two({ page: { balance: false } }), adjustments: { b: { breakBefore: 'column' }, c: { breakBefore: 'page' } } });
    const at = (id: string) => regions.find((r) => r.id === `block:${id}`)!;
    expect([at('a').page, at('b').page, at('c').page]).toEqual([0, 0, 1]);
    expect(at('b').x).toBeGreaterThan(at('a').x + 100);
  });

  it('sets one section in one column between two-column pages', async () => {
    const body = [heading('h1', 'First'), paragraph('a', 300), heading('h2', 'Wide'), paragraph('b', 300), heading('h3', 'Last'), paragraph('c', 300)];
    const { regions } = await set(article(body), { master: two(), adjustments: { h2: { columns: 1 } } });
    const width = (id: string) => Math.max(...regions.filter((r) => r.id === `block:${id}`).map((r) => r.width));
    expect(width('b')).toBeGreaterThan(width('a') * 1.9);
    expect(width('c')).toBeCloseTo(width('a'), 0);
  });

  it('ends the columns of the last page level', async () => {
    const ends = async (balance: boolean) => {
      const { text, pages } = await set(article([paragraph('p', 1300)]), { master: two({ page: { balance } }) });
      const last = text.at(-1)!.filter((i) => i.y > 62 && i.y < pages[0]!.height - 62);
      return [false, true].map((right) => Math.max(0, ...last.filter((i) => i.x > pages[0]!.width / 2 === right).map((i) => i.y)));
    };
    const [l, r] = await ends(true);
    expect(Math.abs(l! - r!)).toBeLessThan(40);
    const [a, b] = await ends(false);
    expect(Math.abs(a! - b!)).toBeGreaterThan(40);
  });

  it('never strands a heading or a single line, wherever the column ends', async () => {
    for (let n = 0; n < 12; n += 1) {
      const body = [paragraph('p', 560 + n * 11), heading('h', 'Heading'), paragraph('q', 200)];
      const { regions, text, project, pages } = await set(article(body));
      const at = (id: string) => regions.filter((r) => r.id === `block:${id}`);
      expect(at('q')[0]!.page).toBe(at('h')[0]!.page);
      const lines = (page: number, id: string) => new Set(text[page]!.filter((i) => at(id).some((r) => r.page === page && i.y > r.y && i.y < r.y + r.height + 1)).map((i) => Math.round(i.y))).size;
      for (const id of ['p', 'q']) if (at(id).length > 1) for (const r of at(id)) expect(lines(r.page, id), `${id} on page ${r.page + 1}`).toBeGreaterThan(1);
      expect(pages.length).toBeLessThan(5);
      expect(project.article.body).toEqual(body);
    }
  });

  it('marks an empty title as a placeholder and sets one page for an empty article', async () => {
    const { pages, text } = await set({ ...article([]), title: [] });
    expect(pages).toHaveLength(1);
    expect(words(text)).toContain('Title');
  });

  it('sets a page with the tightest values the panel allows', async () => {
    const m = master('builtin:two-column', { page: { size: 'custom', width: 90, height: 90, columns: 3, gutter: 2, margins: { top: 60, bottom: 20, left: 8, right: 8 }, firstTop: 60 }, body: { size: 16, leading: 2.6, indent: 6 } });
    const { pages } = await set(article([paragraph('p', 30)]), { master: m });
    expect(pages.length).toBeGreaterThan(0);
  });

  it('sets thirty pages and more, with everything a real article has', async () => {
    const section = (n: number): Block[] => [
      heading(`h${n}`, `Section ${n}`), paragraph(`a${n}`, 420), heading(`s${n}`, `Part ${n}`, 2),
      { id: `n${n}`, type: 'paragraph', content: [{ text: 'Text with a note' }, { note: `note${n}` }, { text: ' and more words after it. '.repeat(20) }] },
      table(`t${n}`, 12, 3), { id: `e${n}`, type: 'equation', tex: '\\int_0^1 \\frac{x^2}{1+x} \\, dx = \\sum_{i=1}^{n} a_i' }, paragraph(`b${n}`, 420),
    ];
    const a = article(Array.from({ length: 30 }, (_, i) => section(i)).flat(), {
      notes: Array.from({ length: 30 }, (_, i) => ({ id: `note${i}`, kind: 'footnote', content: [{ text: `The note number ${i} says this.` }] })),
      references: Array.from({ length: 80 }, (_, i) => ({ id: `r${i}`, content: [{ text: `Author ${i}, A. (2020). A work with the number ${i}. Example Press.` }] })) as Article['references'],
    });
    const start = performance.now();
    const { pages, produced } = await set(a, { master: two() });
    expect(pages.length).toBeGreaterThanOrEqual(30);
    expect(produced.inspection.cut).toEqual([]);
    const placed = new Set(produced.inspection.regions.map((r) => r.id));
    for (const b of a.body) expect(placed).toContain(`block:${b.id}`);
    for (const n of a.notes) expect(placed).toContain(`note:${n.id}`);
    for (const r of a.references) expect(placed).toContain(`reference:${r.id}`);
    console.info(`${pages.length} pages in ${Math.round(performance.now() - start)} ms`);
    // The same again gives the same pages.
    const again = await set(a, { master: two() });
    expect(again.pages.map((p) => p.digest)).toEqual(pages.map((p) => p.digest));
  }, 60_000);
});

describe('parts of an article', () => {
  it('puts a footnote on the page that mentions it', async () => {
    const body: Block[] = [paragraph('a', 500), { id: 'b', type: 'paragraph', content: [{ text: 'Mark ' }, { note: 'n' }, { text: ' goes on' }] }, paragraph('c', 500)];
    const { regions, text } = await set(article(body, { notes: [{ id: 'n', kind: 'footnote', content: [{ text: 'Footwords stand here' }] }] }));
    const note = regions.find((r) => r.id === 'note:n')!;
    expect(note.page).toBe(regions.find((r) => r.id === 'block:b')!.page);
    expect(words([text[note.page]!])).toContain('Footwords');
  });

  it('sets endnotes, statements, references and appendices in that order', async () => {
    const a = article([paragraph('p', 30), { id: 'x', type: 'paragraph', content: [{ text: 'See' }, { note: 'n' }] }, { id: 'ap', type: 'heading', level: 1, appendix: true, content: [{ text: 'Extra' }] } as Block, paragraph('q', 20)], {
      notes: [{ id: 'n', kind: 'endnote', content: [{ text: 'Endwords' }] }],
      statements: [{ id: 's', kind: 'funding', heading: '', content: [{ id: 'sp', type: 'paragraph', content: [{ text: 'Fundwords' }] }] }] as Article['statements'],
      references: [{ id: 'r', content: [{ text: 'Refwords' }] }] as Article['references'],
    });
    const all = words((await set(a)).text);
    const order = ['Fundwords', 'Endwords', 'Refwords', 'Extra'].map((w) => [w, all.indexOf(w)] as const);
    expect(order.every(([, at]) => at >= 0), JSON.stringify(order)).toBe(true);
    expect([...order].sort((x, y) => x[1] - y[1]).map(([w]) => w)).toEqual(order.map(([w]) => w));
  });

  it('repeats the header of a table that runs over pages and keeps every cell', async () => {
    const { text, pages } = await set(article([table('t', 120)]));
    expect(pages.length).toBeGreaterThan(2);
    const found = words(text);
    for (let r = 0; r < 120; r += 1) for (let c = 0; c < 2; c += 1) expect(found.split(/\s+/).filter((w) => w === `r${r}c${c}`)).toHaveLength(1);
    for (const page of text) expect(words([page])).toContain('Head0');
  });

  it('sets a table over all columns, on pages of its own when it is longer than one', async () => {
    const short = await set(article([paragraph('p', 400), table('t', 5, 4), paragraph('q', 400)]), { master: two(), adjustments: { t: { span: true } } });
    const region = short.regions.find((r) => r.id === 'block:t')!;
    expect(region.width).toBeGreaterThan(short.pages[0]!.width * 0.5);
    expect(short.produced.options.longTables).toBeUndefined();
    const long = await set(article([paragraph('p', 400), table('t', 90, 4), paragraph('q', 400)]), { master: two(), adjustments: { t: { span: true } } });
    expect(long.produced.options.longTables).toContain('t');
    expect(long.produced.inspection.cut).toEqual([]);
    expect(words(long.text).match(/r\d+c0/g)).toHaveLength(90);
  });

  it('gives front matter pages of its own when it cannot stand above the columns', async () => {
    const a = article([paragraph('p', 200)], { abstract: [paragraph('ab', 1100)] as Article['abstract'] });
    const { produced, text } = await set(a, { master: two() });
    expect(produced.options.frontAlone).toBe(true);
    expect(words(text)).toContain('word1099');
    expect(produced.inspection.cut).toEqual([]);
  });

  it('prints publication details only when they were entered', async () => {
    const authors = [{ ...emptyAuthor(), familyName: 'Holt', givenName: 'Mira', orcid: '0000-0002-1825-0097', corresponding: true, email: 'm@example.org' }];
    const bare = words((await set(article([paragraph('p', 20)]))).text);
    expect(bare).not.toMatch(/DOI|Received|Accepted|Published|ORCID|©/);
    const full = words((await set(article([paragraph('p', 20)], { authors, publication: { ...article([]).publication, doi: '10.5555/12345678', received: '3 March 2026', accepted: '14 June 2026', published: '1 July 2026', volume: '4', issue: '2', year: '2026', copyright: '© 2026 The Author', license: 'cc-by' } }))).text);
    for (const part of ['10.5555/12345678', '3 March 2026', '14 June 2026', '1 July 2026', '0000-0002-1825-0097', 'm@example.org', '© 2026 The Author']) expect(full.replace(/\s+/g, ' ')).toContain(part);
  });

  it('sets the sample of every language in every master without a missing character', async () => {
    for (const language of ['en', 'zh-Hans', 'zh-Hant', 'ko'] as const) {
      for (const id of ['builtin:classic', 'builtin:modern', 'builtin:two-column', 'builtin:east-asian'] as const) {
        const { produced } = await set(sampleArticle(language), { master: master(id) });
        expect(produced.inspection.missing, `${language} ${id}`).toEqual([]);
        expect(produced.inspection.cut, `${language} ${id}`).toEqual([]);
        expect(produced.warnings, `${language} ${id}`).toEqual([]);
      }
    }
  }, 120_000);

  it('sets bold, italic, raised and lowered text as such', async () => {
    const styled = async (marks: ('bold' | 'italic' | 'sup' | 'sub')[], text = 'example') => (await set(article([{ id: 'p', type: 'paragraph', content: [{ text: 'A' }, { text, marks }] }]))).text[0]!.find((i) => i.text.endsWith(text))!;
    const [plain, bold, italic] = [await styled([]), await styled(['bold']), await styled(['italic'])];
    // Letters without raised forms in the font are made smaller.
    const [sup, sub] = [await styled(['sup'], '例'), await styled(['sub'], '例')];
    expect(bold!.text).toBe('example');
    expect(italic!.font).not.toBe(plain!.font);
    expect(sup!.size).toBeLessThan(plain!.size);
    expect(sup!.y).toBeLessThan(plain!.y);
    expect(sub!.y).toBeGreaterThan(plain!.y);
  });

  it('finds the font for a single word in another script', async () => {
    for (const text of ['עברית', 'ไทย', 'हिन्दी', 'عربي', '①⌘☐']) expect((await set(article([{ id: 'p', type: 'paragraph', content: [{ text }] }]))).produced.inspection.missing, text).toEqual([]);
  });

  it('sets scripts that run from right to left and that join letters', async () => {
    const a = article([['ar', 'هذه فقرة قصيرة باللغة العربية للاختبار'], ['he', 'זוהי פסקה קצרה בעברית'], ['hi', 'यह हिन्दी का एक छोटा अनुच्छेद है'], ['th', 'นี่คือย่อหน้าภาษาไทย'], ['mixed', 'The word كتاب means book']].map(([id, text]): Block => ({ id: id!, type: 'paragraph', content: [{ text: text! }] })));
    const { produced, regions, text, pages } = await set(a);
    expect(produced.inspection.missing).toEqual([]);
    // The Arabic paragraph ends at the right margin.
    const arabic = regions.find((r) => r.id === 'block:ar')!;
    const last = Math.max(...text[0]!.filter((i) => i.y > arabic.y && i.y < arabic.y + arabic.height).map((i) => i.x + i.width));
    expect(last).toBeGreaterThan(pages[0]!.width - 27 * MM);
  });
});
