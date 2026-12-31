// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { articleSchema, authorName, blocksText, inlineText, type Article, type Block, type Inline } from '../src/document/model';
import { numberArticle } from '../src/document/numbering';
import { blockSourceText, sourceText, type Manuscript } from '../src/docx/manuscript';
import { readDocx } from '../src/docx/read';
import { buildArticle, expandNumbers, type Built } from '../src/import/build';
import { recognise, type Recognition } from '../src/import/recognise';
import { p, t, writeDocx } from './docx-writer';
import * as manuscripts from './manuscripts';

async function take(bytes: Uint8Array): Promise<Built & { manuscript: Manuscript; recognition: Recognition }> {
  const { manuscript } = await readDocx(bytes);
  const recognition = recognise(manuscript);
  return { ...buildArticle(manuscript, recognition.assignments, recognition.language), manuscript, recognition };
}
/** `1 Introduction`: headings with their level, in order. */
const outline = (article: Article) => article.body.flatMap((b) => (b.type === 'heading' ? [`${b.level} ${inlineText(b.content)}`] : []));
const kinds = (blocks: readonly Block[]) => blocks.map((b) => b.type);
const people = (article: Article) => article.authors.map((a) => `${authorName(a)}: ${a.affiliations.map((id) => article.affiliations.findIndex((x) => x.id === id) + 1).join()}${a.corresponding ? ' *' : ''}`);
const statements = (article: Article) => article.statements.map((s) => `${s.kind}: ${blocksText(s.content)}`);
const links = (article: Article, key: 'cite' | 'xref') => {
  const all: Extract<Inline, { cite: string[] } | { xref: string }>[] = [];
  JSON.stringify(article.body, (_, value) => (value && typeof value === 'object' && key in value ? (all.push(value), value) : value));
  return all;
};
const lost = (built: Built) => built.notices.filter((n) => n.code === 'lost-text');

describe('what every manuscript has to keep', () => {
  it.each(Object.entries(manuscripts))('%s: a valid article with nothing lost', async (_, make) => {
    const built = await take(make());
    expect(articleSchema.safeParse(built.article).error).toBeUndefined();
    expect(lost(built)).toEqual([]);
    // Every block of the manuscript is either used somewhere or listed as left out.
    const used = new Set(Object.values(built.sources).flat());
    const forgotten = built.manuscript.blocks.flatMap((b, i) => (!used.has(i) && built.recognition.assignments[i]!.role !== 'left-out' && blockSourceText(b).trim() ? [i] : []));
    expect(forgotten).toEqual([]);
  });

  it('notices text that goes missing', async () => {
    const { manuscript } = await readDocx(writeDocx({ body: [p('A title', { style: 'Title' }), p('Received: 1 May 2026, handled by the third reviewer')] }));
    const built = buildArticle(manuscript, [{ role: 'title', confidence: 'sure' }, { role: 'publication', confidence: 'likely' }], 'en');
    expect(lost(built)).toEqual([{ code: 'lost-text', count: 1, at: [1] }]);
  });
});

describe('one column, Word styles', async () => {
  const built = await take(manuscripts.singleColumn());
  const { article } = built;

  it('reads the front matter', () => {
    expect([article.type, inlineText(article.title), inlineText(article.subtitle)]).toEqual(['research', 'Light, shade and yield in terraced orchards', 'A three-year field study']);
    expect(people(article)).toEqual(['Mira Holt: 1,2 *', 'Jonas van der Berg: 2', 'Ana Lucía Prieto: 1']);
    expect(article.authors[0]).toMatchObject({ familyName: 'Holt', email: 'm.holt@example.org', orcid: '0000-0002-1825-0097' });
    expect(article.authors[1]!.familyName).toBe('van der Berg');
    expect(article.affiliations.map((a) => a.name)).toEqual(['Department of Botany, Northfield University, Northfield, Atlantis', 'Institute for Hill Farming, Upper Vale, Atlantis']);
    expect(article.publication).toMatchObject({ received: '3 March 2026', accepted: '14 June 2026', doi: '' });
    expect(article.keywords).toEqual(['orchard', 'shade', 'yield', 'terraces']);
    expect(article.abstract.map((b) => `${b.type}: ${blocksText([b])}`)).toEqual(['heading: Background', 'paragraph: Shade changes how fruit ripens.', 'heading: Methods', 'paragraph: We measured 120 trees on six terraces.', 'heading: Results', 'paragraph: Yield fell by 12% where light dropped below 40%.']);
  });

  it('reads the structure of the text', () => {
    expect(outline(article)).toEqual(['1 Introduction', '1 Methods', '2 Study site', '2 Analysis', '1 Results', '1 Discussion', '1 Conclusion', '1 Survey sheet']);
    expect(article.body.filter((b) => b.type === 'listItem').map((b) => [b.marker, b.level])).toEqual([['decimal', 1], ['decimal', 1], ['lower-alpha', 2], ['lower-alpha', 2], ['decimal', 1]]);
    expect(kinds(article.body)).toEqual(expect.arrayContaining(['figure', 'table', 'equation', 'quote']));
    expect(article.body.find((b) => b.type === 'heading' && b.appendix)).toBeDefined();
  });

  it('keeps formatting, links and notes', () => {
    const [, first] = article.body;
    expect(first).toMatchObject({
      content: expect.arrayContaining([
        { text: '−2', marks: ['sup'] },
        { text: '2', marks: ['sub'] },
        { text: 'Malus domestica', marks: ['italic'] },
        { text: 'published online', href: 'https://example.org/orchard?data=1&set=2' },
        { note: article.notes[0]!.id },
      ]),
    });
    expect(article.notes.map((n) => inlineText(n.content))).toEqual(['Trees planted before the survey were left out; see Methods.', 'Temperatures are daily means.']);
  });

  it('ties mentions to what they mention, and units stay units', () => {
    expect(built.numberReferences).toBe(true);
    const ids = article.references.map((r) => r.id);
    expect(links(article, 'cite')).toEqual([{ cite: ids.slice(0, 2) }, { cite: ids.slice(2) }]);
    const mentions = numberArticle(article).mentions;
    expect(links(article, 'xref').map((x) => mentions.get('xref' in x ? x.xref : ''))).toEqual(['Figure 1', 'Equation (1)', 'Table 1', 'Equation (1)']);
  });

  it('takes each statement for what it is', () => {
    expect(statements(article)).toEqual([
      'acknowledgements: We thank the growers of Upper Vale.',
      'funding: This work was supported by the Atlantis Orchard Fund (grant 42-B).',
      'credit: M.H.: conceptualization, writing. J.v.d.B.: investigation. A.L.P.: formal analysis.',
      'competing-interests: The authors declare no competing interests.',
      'ethics: Not applicable: the study involved no people or animals.',
      'data-availability: Measurements are available on request.',
      'ai-use: No generative tools were used.',
    ]);
  });

  it('counts what was guessed as unconfirmed, and fills nothing in on its own', () => {
    expect(built.found).toEqual(expect.arrayContaining(['title', 'authors', 'publication', ...article.statements.map((s) => `statement:${s.id}`)]));
    expect(article.authors.flatMap((a) => a.roles)).toEqual([]);
    expect(article.publication).toMatchObject({ volume: '', issue: '', year: '', copyright: '', license: '' });
  });
});

describe('two columns, numbers typed by hand', async () => {
  const built = await take(manuscripts.twoColumn());
  const { article } = built;

  it('reads front matter in two languages', () => {
    expect([article.language, inlineText(article.title), built.manuscript.columns]).toEqual(['zh-Hans', '山地茶园无人巡检路径规划方法研究', 2]);
    expect(people(article)).toEqual(['林知远: 1', '欧阳静: 2', '周岚: 1 *']);
    expect(article.authors[1]).toMatchObject({ familyName: '欧阳', givenName: '静' });
    expect(article.translations).toMatchObject([{ language: 'en', keywords: ['tea garden', 'drone', 'path planning'] }]);
    expect(inlineText(article.translations[0]!.title)).toBe('Path planning for unmanned inspection of hillside tea gardens');
    expect(article.publication).toMatchObject({ received: '2026-02-11', revised: '2026-05-20' });
    expect(statements(article)).toEqual(['funding: 云岭省虚构科研基金（YL-2026-07）']);
  });

  it('turns typed numbers into automatic ones only because they agree', () => {
    expect(built.numberHeadings).toBe(true);
    expect(outline(article)).toEqual(['1 引言', '1 方法', '2 问题建模', '2 分层求解', '1 结果与分析', '1 结论']);
    expect([...numberArticle(article).headings.values()]).toEqual(['1', '2', '2.1', '2.2', '3', '4']);
    expect(links(article, 'xref').map((x) => numberArticle(article).mentions.get('xref' in x ? x.xref : ''))).toEqual(['图 1', '式（1）', '表 1']);
  });

  it('leaves what it does not know for the user to decide', () => {
    const unsure = built.recognition.assignments.flatMap((a, i) => (a.confidence === 'unsure' ? [blockSourceText(built.manuscript.blocks[i]!)] : []));
    expect(unsure).toEqual(['中图分类号：S24']);
  });
});

describe('articles that are not IMRaD', () => {
  it('review: author–year citations and endnotes', async () => {
    const { article, numberReferences } = await take(manuscripts.review());
    expect([article.type, numberReferences]).toEqual(['review', false]);
    expect(outline(article)).toEqual(['1 Why silence', '1 Three traditions', '2 Measuring', '3 Within acoustics', '2 Listening', '1 Open questions']);
    const [quill, rook, tern] = article.references.map((r) => r.id);
    expect(links(article, 'cite')).toEqual([
      { cite: [quill, rook], text: '(Quill, 2015; Rook & Swan, 2018)' },
      { cite: [quill], text: '(2015)' },
      { cite: [tern], text: '(see Tern, 2003a)' },
    ]);
    expect(article.notes).toMatchObject([{ kind: 'endnote' }]);
    expect(statements(article)).toEqual(['competing-interests: The author declares none.']);
  });

  it('humanities in Traditional Chinese: numerals, quotations, rare characters', async () => {
    const { article, numberHeadings } = await take(manuscripts.humanities());
    expect([article.language, inlineText(article.subtitle), numberHeadings]).toEqual(['zh-Hant', '一部虛構地方志的書寫策略', false]);
    expect(outline(article)).toEqual(['1 一、前言', '1 二、渡口的三種寫法', '2 （一）地理的渡口', '2 （二）人情的渡口', '1 三、結語']);
    expect(blocksText(article.body)).toContain('罕用字如𠮷、龘、𡃁亦照錄不改');
    expect(article.notes).toHaveLength(3);
    expect(article.body.filter((b) => b.type === 'quote')).toHaveLength(1);
  });

  it('humanities in Korean, with the English abstract at the end', async () => {
    const { article, manuscript, recognition } = await take(manuscripts.korean());
    expect(article.language).toBe('ko');
    expect(people(article)).toEqual(['한서윤: 1 *', '남궁민: 2']);
    expect(outline(article)).toEqual(['1 Ⅰ. 서론', '1 Ⅱ. 골목의 구조', '2 1. 길이로 본 골목', '2 2. 빛으로 본 골목', '1 Ⅲ. 결론']);
    expect(inlineText(article.translations[0]!.title)).toBe('Alleys and Memory in an Imaginary City');
    expect(article.references).toHaveLength(2);
    expect(recognition.assignments.flatMap((a, i) => (a.confidence === 'unsure' ? [blockSourceText(manuscript.blocks[i]!)] : []))).toEqual(['Han, Seoyun · Namgung, Min']);
  });
});

describe('awkward figures, tables and everything around them', async () => {
  const built = await take(manuscripts.complex());
  const { article, manuscript } = built;
  const figures = article.body.filter((b) => b.type === 'figure');

  it('keeps every picture and leaves a place for what cannot be shown', () => {
    expect(figures.map((f) => [f.images.length, inlineText(f.caption), f.label])).toEqual([
      [1, '', undefined],
      [2, 'Two faces of the quarry: (a) north, (b) south', undefined],
      [1, 'The long section', 'Fig. S2'],
      [0, 'A chart that Word draws itself', undefined],
      [0, '', undefined],
    ]);
    expect(built.notices).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'object-placeholder', count: 2 })]));
  });

  it('keeps spanning cells and the special characters', () => {
    const table = article.body.find((b) => b.type === 'table')!;
    expect(table.rows.map((row) => row.map((c) => [inlineText(c.content), c.colSpan ?? 1, c.rowSpan ?? 1]))).toEqual([
      [['Layer', 1, 2], ['Sample', 2, 1], ['Age', 1, 2]],
      [['North', 1, 1], ['South', 1, 1]],
      [['Upper', 1, 2], ['a', 1, 1], ['b', 1, 1], ['12 ± 1', 1, 1]],
      [['two\nparagraphs', 2, 1], ['14', 1, 1]],
      [['Lower', 1, 1], ['see \\frac{a}{b}', 1, 1], ['', 1, 1], ['inner 1\tinner 2', 1, 1]],
    ]);
    expect(blocksText(article.body)).toContain('5 × 10⁻³ °C, ≤ ± √ ∞ → ⇌, fi ligature ﬁ, emoji 🧪👩🏽‍🔬, non\u2011breaking and thin\u2009space, Ελληνικά, Русский, עברית, 日本語かな, 한국어, 简体与繁體, e\u0301.');
  });

  it('says what it did not take over, and opens no address', () => {
    const codes = Object.fromEntries(manuscript.warnings.map((w) => [w.code, w.detail]));
    expect(codes).toMatchObject({ charts: 'Chart 1', 'image-external': 'https://tracker.example.com/pixel.png', 'tracked-deletions': ' and a deletion', 'hidden-text': ' and hidden words', 'link-dropped': 'javascript:alert(1)', 'text-boxes': '', comments: '', 'nested-table': '' });
    expect(JSON.stringify(article)).not.toMatch(/tracker\.example|javascript:/);
    expect(blocksText(article.body)).toContain('Kept text with an insertion, a bad link.');
    expect(manuscript.blocks.filter((b) => b.place !== 'body').map((b) => [b.place, blockSourceText(b)])).toEqual([['text-box', 'Words in a text box'], ['comment', 'Please check the units.']]);
  });
});

describe('files written by other programs', () => {
  const fixture = (name: string) => take(new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url))));

  it('LibreOffice Writer', async () => {
    const built = await fixture('libreoffice.docx');
    const { article } = built;
    expect(lost(built)).toEqual([]);
    expect(people(article)).toEqual(['Mira Holt: 1,2 *', 'Jonas van der Berg: 2', 'Ana Lucía Prieto: 1']);
    expect(outline(article)).toEqual(['1 Introduction', '1 Methods', '2 Study site', '2 Analysis', '1 Results', '1 Discussion', '1 Conclusion', '1 Survey sheet']);
    expect([article.references.length, article.notes.length, article.statements.length]).toEqual([5, 2, 7]);
    expect(kinds(article.body)).toEqual(expect.arrayContaining(['figure', 'table', 'listItem', 'quote']));
  });

  it('pandoc', async () => {
    const built = await fixture('pandoc.docx');
    const { article } = built;
    expect(lost(built)).toEqual([]);
    expect(people(article)).toEqual(['Lena Fjord: ', 'Omar Reef: ']);
    expect(outline(article)).toEqual(['1 Introduction', '2 Setting']);
    expect(article.body.find((b) => b.type === 'table')).toMatchObject({ headerRows: 1, caption: [{ text: 'Depth by port' }] });
    expect(article.body.find((b) => b.type === 'equation')).toMatchObject({ tex: expect.stringMatching(/^∫_\{0\}\^\{1\}/) });
  });
});

describe('details', () => {
  const one = async (...body: string[]) => (await take(writeDocx({ body: [p('Title of the paper', { style: 'Title' }), p('Opening', { style: 'Heading1' }), ...body] }))).article;

  it('keeps numbers it could not reproduce', async () => {
    const built = await take(writeDocx({ body: [p('Title', { style: 'Title' }), p('1. Start', { b: true, size: 14 }), p('Text.'), p('3. Third', { b: true, size: 14 }), p('Text.')] }));
    expect([built.numberHeadings, outline(built.article)]).toEqual([false, ['1 1. Start', '1 3. Third']]);
  });

  it('writes out list numbers of headings in other forms, and adopts plain ones', async () => {
    const make = (list: [number, number]) => take(writeDocx({ body: [p('Title', { style: 'Title' }), p('Start', { style: 'Heading1', list }), p('Next', { style: 'Heading1', list })] }));
    expect(await make([4, 0])).toMatchObject({ numberHeadings: true, article: { body: [{ content: [{ text: 'Start' }] }, { content: [{ text: 'Next' }] }] } });
    expect(outline((await make([3, 0])).article)).toEqual(['1 [1] Start', '1 [2] Next']);
  });

  it('continues a list after a paragraph with the number Word shows', async () => {
    const article = await one(p('first', { list: [1, 0] }), p('Between.'), p('second', { list: [1, 0] }));
    expect(article.body.at(-1)).toMatchObject({ type: 'listItem', start: 2 });
  });

  it('does not take exponents for citations', async () => {
    const article = await one(p(['An area of 3 m', t('2', { sup: true }), ' was studied', t('2', { sup: true }), '.']), p('References', { style: 'Heading1' }), p('[1] Ash, A. Trees. 2001.'), p('[2] Bay, B. Leaves. 2002.'));
    expect(links(article, 'cite')).toHaveLength(1);
    expect(article.body[1]).toMatchObject({ content: [{ text: 'An area of 3 m' }, { text: '2', marks: ['sup'] }, { text: ' was studied' }, { cite: [article.references[1]!.id], marks: ['sup'], text: '2' }, { text: '.' }] });
  });

  it.each([['1, 3–5', [1, 3, 4, 5]], ['［2］', [2]], ['5-3', []], ['1-9999', []]])('expands %s', (text, numbers) => expect(expandNumbers(text)).toEqual(numbers));

  it('changes the article when the user corrects a role', async () => {
    const { manuscript } = await readDocx(manuscripts.twoColumn());
    const { assignments, language } = recognise(manuscript);
    const at = manuscript.blocks.findIndex((b) => sourceText(b.content).startsWith('中图分类号'));
    const without = buildArticle(manuscript, assignments.map((a, i) => (i === at ? { role: 'left-out', confidence: 'sure' } : a)), language);
    expect(blocksText(without.article.body)).not.toContain('中图分类号');
    expect(lost(without)).toEqual([]);
  });
});
