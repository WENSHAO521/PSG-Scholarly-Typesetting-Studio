import { emptyArticle, type Article, type ArticleLanguage, type Block, type Cell, type Inline } from '../src/document/model';
import type { Adjustments } from '../src/master/model';
import { imageResource } from '../src/resources/resource';
import { saveResource } from '../src/storage/db';
import { png } from './docx-writer';

/**
 * Four manuscripts that ask different things of a master: notes and quotations, statistics, formulas, and several languages at once.
 * Everything in them is invented for testing and says so. They hold no findings and no real publications.
 */
export interface Manuscript {
  name: 'humanities' | 'medicine' | 'engineering' | 'multilingual';
  article: Article;
  adjustments: Adjustments;
}

const wide = { span: true } as const;
/** Bars on white, large enough to print. */
async function chart(colour: [number, number, number]) {
  const [width, height] = [2400, 1200];
  const resource = (await imageResource(png(width, height, colour)))!;
  await saveResource(resource);
  return { resource: resource.id, width, height, alt: 'A chart with bars of invented values' };
}

/** `*…*` italic, `$…$` formula, `{note|…}` footnote, `{cite|1,2}` references, `{see|id}` cross-reference. */
function writer(article: Article) {
  let count = 0;
  const id = (kind: string) => `${kind}-${++count}`;
  const line = (text: string): Inline[] =>
    text.split(/(\*[^*]+\*|\$[^$]+\$|\{\w+\|[^}]+\})/).filter(Boolean).map((part): Inline => {
      if (part.startsWith('*')) return { text: part.slice(1, -1), marks: ['italic'] };
      if (part.startsWith('$')) return { math: part.slice(1, -1) };
      if (!part.startsWith('{')) return { text: part };
      const [kind, value] = part.slice(1, -1).split('|') as [string, string];
      if (kind === 'cite') return { cite: value.split(',').map((n) => `ref-${n}`) };
      if (kind === 'see') return { xref: value };
      const note = id('note');
      article.notes.push({ id: note, kind: 'footnote', content: [{ text: value }] });
      return { note };
    });
  const cells = (row: (string | Cell)[]): Cell[] => row.map((c) => (typeof c === 'string' ? { content: line(c) } : c));
  return {
    line,
    h: (text: string, level: 1 | 2 = 1): Block => ({ id: id('h'), type: 'heading', level, content: line(text) }),
    p: (text: string): Block => ({ id: id('p'), type: 'paragraph', content: line(text) }),
    quote: (text: string): Block => ({ id: id('q'), type: 'quote', content: line(text) }),
    item: (text: string): Block => ({ id: id('i'), type: 'listItem', marker: 'decimal', level: 1, content: line(text) }),
    eq: (name: string, tex: string): Block => ({ id: name, type: 'equation', tex }),
    table: (name: string, caption: string, columns: number[], headerRows: number, rows: (string | Cell)[][], notes = ''): Block => ({ id: name, type: 'table', caption: line(caption), columns, headerRows, rows: rows.map(cells), notes: line(notes) }),
    figure: async (name: string, caption: string, colour: [number, number, number]): Promise<Block> => ({ id: name, type: 'figure', images: [await chart(colour)], caption: line(caption) }),
  };
}

function start(language: ArticleLanguage, title: string, abstract: string[], keywords: string[], references: number): Article {
  const article = emptyArticle(language);
  Object.assign(article, {
    title: [{ text: title }],
    keywords,
    abstract: abstract.map((text, i): Block => (text.startsWith('# ') ? { id: `a-${i}`, type: 'heading', level: 1, content: [{ text: text.slice(2) }] } : { id: `a-${i}`, type: 'paragraph', content: [{ text }] })),
    affiliations: [{ id: 'one', name: 'Department of Layout Tests, Sample University' }, { id: 'two', name: 'Institute for Invented Data, Specimen College' }],
    authors: [
      { id: 'x', familyName: 'Example', givenName: 'Ada', affiliations: ['one'], email: 'ada.example@example.org', orcid: '', corresponding: true, roles: ['conceptualization', 'writing-original-draft'] },
      { id: 'y', familyName: 'Placeholder', givenName: 'Ben', affiliations: ['one', 'two'], email: '', orcid: '', corresponding: false, roles: ['formal-analysis'] },
      { id: 'z', familyName: 'Specimen', givenName: 'Cleo', affiliations: ['two'], email: '', orcid: '', corresponding: false, roles: ['visualization'] },
    ],
    references: Array.from({ length: references }, (_, i) => ({ id: `ref-${i + 1}`, content: [{ text: `Placeholder entry ${i + 1}. This line stands where a reference would stand and names no publication, so that the list has entries of about the usual length.` }] })),
    statements: [
      { id: 's1', kind: 'funding', heading: '', content: [{ id: 's1p', type: 'paragraph', content: [{ text: 'No funding: this is a test manuscript.' }] }] },
      { id: 's2', kind: 'data-availability', heading: '', content: [{ id: 's2p', type: 'paragraph', content: [{ text: 'The values were made up for testing the layout.' }] }] },
    ],
  } satisfies Partial<Article>);
  Object.assign(article.publication, { copyright: '© 2026 The authors', license: 'cc-by', received: '2026-05-01', accepted: '2026-07-11', published: '2026-08-02' });
  return article;
}

const FILL = [
  'This paragraph has no claim to make. It is here because a page needs running text between its tables and figures, and because long and short words, such as *internationalisation* and *it*, fall differently in every column.',
  'A second paragraph follows, a little longer than the first, so that lines have to be shared between the foot of one column and the head of the next. Nothing in it reports an observation, a measurement or an opinion of anyone.',
  'Sentences of ordinary length make the spacing of words visible. Where the column is narrow the spaces vary more, where it is wide the eye has further to travel, and the master has to choose a distance between lines that suits both.',
];

async function humanities(): Promise<Manuscript> {
  const article = start('en', 'Marginalia Without a Margin: An Invented Essay on Notes, Quotation and the Shape of the Page', ['This essay was invented to test how a master sets an argument that lives in its footnotes. It quotes nobody, discusses no existing work, and has more notes than a page can comfortably hold.'], ['footnotes', 'quotation', 'test manuscript'], 9);
  const w = writer(article);
  const note = (n: number) => `{note|Note ${n}. A note of this kind would name a source and then argue with it for a while; this one only takes up the same room, over two or three lines, and ends here.}`;
  article.body = [
    w.h('The note as a second voice'),
    w.p(`${FILL[0]}${note(1)} ${FILL[1]}${note(2)}`),
    w.quote('Nothing is quoted here. The passage is set as a quotation because essays have them, and because a quotation of more than three lines has to keep its distance from the text on both sides.'),
    w.p(`${FILL[2]}${note(3)} The next sentence has a note as well.${note(4)} ${FILL[0]}`),
    w.h('Names, dates and titles'),
    w.p(`${FILL[1]}${note(5)} Terms from other languages, such as 註腳, 각주 and *Fußnote*, stand in the middle of a line. ${FILL[2]}${note(6)}`),
    w.p(`${FILL[0]}${note(7)} ${FILL[1]} ${FILL[2]}${note(8)}`),
    w.quote('A second quotation, shorter than the first.'),
    w.p(`${FILL[2]} ${FILL[1]}${note(9)}`),
    w.h('A conclusion without a finding'),
    w.p(`${FILL[0]} ${FILL[2]}${note(10)}`),
    w.p(FILL[1]!),
  ];
  return { name: 'humanities', article, adjustments: {} };
}

async function medicine(): Promise<Manuscript> {
  const article = start(
    'en',
    'Effects of an Invented Treatment on an Invented Outcome: A Layout Test in the Form of a Trial Report',
    ['# Background', 'No trial took place. The report has the parts that such reports have.', '# Methods', 'All numbers were made up in order to test tables with many columns.', '# Results', 'There are no results. The tables show whether figures and symbols stay in line.', '# Conclusions', 'Nothing follows for any patient.'],
    ['test manuscript', 'table layout', 'invented data'],
    24,
  );
  const w = writer(article);
  const head = (text: string, colSpan?: number): Cell => ({ content: [{ text }], align: 'center', ...(colSpan ? { colSpan } : {}) });
  const long = Array.from({ length: 34 }, (_, i) => [`Invented measure ${i + 1}`, `${(i * 1.37 + 2).toFixed(1)} ± ${(0.4 + (i % 5) / 10).toFixed(1)}`, `${(i * 1.29 + 2).toFixed(1)} ± ${(0.5 + (i % 4) / 10).toFixed(1)}`, i % 7 ? `0.${String(120 + i * 17).slice(0, 3)}` : '<0.001*']);
  article.body = [
    w.h('Introduction'),
    w.p(`${FILL[0]} {cite|1,2,3} ${FILL[1]} {cite|4}`),
    w.h('Methods'),
    w.h('Design', 2),
    w.p(`${FILL[2]} {cite|5,6,7,8} The values are listed in {see|groups} and {see|measures}.`),
    w.h('Statistics', 2),
    w.p(`${FILL[1]} Symbols such as *P* < 0.05, χ^2 and β = 0.20 stand among the words. {cite|9,11,14}`),
    w.h('Results'),
    w.table('groups', 'Invented groups with a heading in two rows', [3, 1.4, 1.4, 1.4, 1.4, 1.2], 2, [[{ content: [{ text: 'Characteristic' }], rowSpan: 2 }, head('Group A (n = 120)', 2), head('Group B (n = 118)', 2), { content: [{ text: 'P', marks: ['italic'] }], rowSpan: 2, align: 'center' }], [head('No.'), head('%'), head('No.'), head('%')], ['First characteristic', '61', '50.8', '58', '49.2', '0.79'], ['Second characteristic', '34', '28.3', '40', '33.9', '0.35'], ['Third, with a longer name that needs a second line', '12', '10.0', '9', '7.6', '0.52']], 'Made-up numbers. Percentages refer to the number in each group.'),
    w.p(`${FILL[0]} ${FILL[2]} {cite|12,13}`),
    await w.figure('bars', 'Invented values in four groups. The bars show how a picture stands over all columns.', [24, 78, 119]),
    w.p(`As {see|bars} shows, a picture needs a caption of more than one line in a narrow column. ${FILL[1]}`),
    w.table('measures', 'A long table that goes on over the page', [2.4, 1.5, 1.5, 1], 1, [['Measure', 'Group A', 'Group B', 'P'], ...long], '* A mark that the layout has to keep.'),
    w.h('Discussion'),
    w.p(`${FILL[2]} {cite|15,16,17,18,19} ${FILL[0]}`),
    w.p(`${FILL[1]} {cite|20,21,24}`),
  ];
  return { name: 'medicine', article, adjustments: { groups: wide, bars: wide } };
}

async function engineering(): Promise<Manuscript> {
  const article = start('en', 'A Numbered Derivation That Derives Nothing New: Equations, Matrices and Wide Tables on Test', ['This manuscript tests formulas. They are well-known identities and definitions, set in an order that leads nowhere, next to a table with many columns and a picture of invented values.'], ['equations', 'matrices', 'test manuscript'], 12);
  const w = writer(article);
  article.body = [
    w.h('Introduction'),
    w.p(`${FILL[0]} {cite|1} A formula in the line, such as $\\sqrt{x^2 + y^2}$ or $\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}$, must not push the lines apart.`),
    w.h('Definitions'),
    w.p('The normal distribution is usually written as in {see|normal}, a rotation as in {see|matrix}.'),
    w.eq('normal', 'f(x) = \\frac{1}{\\sigma\\sqrt{2\\pi}} e^{-\\frac{1}{2}\\left(\\frac{x-\\mu}{\\sigma}\\right)^2}'),
    w.p(FILL[2]!),
    w.eq('matrix', 'R(\\theta) = \\begin{pmatrix} \\cos\\theta & -\\sin\\theta \\\\ \\sin\\theta & \\cos\\theta \\end{pmatrix}'),
    w.item('The first point of a numbered list.'),
    w.item('The second point, with $\\alpha + \\beta = \\gamma$ inside.'),
    w.item('The third point, which is long enough to need more than one line in any of the columns that the masters have.'),
    w.h('Expansion'),
    w.eq('series', 'e^x = \\sum_{n=0}^{\\infty} \\frac{x^n}{n!} = 1 + x + \\frac{x^2}{2} + \\frac{x^3}{6} + \\cdots'),
    w.p(`${FILL[1]} {cite|2,3,4} The series in {see|series} is as old as its notation.`),
    w.eq('cases', '|x| = \\begin{cases} x & x \\ge 0 \\\\ -x & x < 0 \\end{cases}'),
    w.table('wide', 'Nine columns of invented values', [1.6, 1, 1, 1, 1, 1, 1, 1, 1], 1, [['Case', ...'abcdefgh'], ...Array.from({ length: 6 }, (_, r) => [`No. ${r + 1}`, ...Array.from({ length: 8 }, (_, c) => ((r + 1) * (c + 2) * 0.137).toFixed(2))])], 'Made-up numbers.'),
    await w.figure('plot', 'Invented values in four cases.', [217, 120, 52]),
    w.p(`${FILL[0]} See {see|wide} and {see|plot}. ${FILL[2]} {cite|5,6,12}`),
    w.h('Conclusion'),
    w.p(FILL[1]!),
  ];
  return { name: 'engineering', article, adjustments: { wide } };
}

async function multilingual(): Promise<Manuscript> {
  const article = start('zh-Hant', '多種文字並置的測試稿：中文、English、한국어與數字 1234 在同一頁上', ['本稿專為測試版面而寫，不含任何研究結論。文中混用中文、英文與韓文，並附有簡體中文、韓文和英文的摘要，用來檢查字體、行距與斷行。'], ['多語言排版', '測試稿', 'mixed scripts'], 8);
  const w = writer(article);
  const fill = '這一段沒有要說明的事情，只是讓版面上有足夠的文字。標點、引號「」與書名號《》會落在行首或行尾，版面必須避開不合規則的位置；英文單詞如 typesetting 和韓文如 조판 也會出現在句子中間，數字 3.14 與單位 25 mm 不應拆開。';
  article.translations = [
    { id: 't1', language: 'en', title: [{ text: 'A Test Manuscript in Several Scripts' }], abstract: [{ id: 't1p', type: 'paragraph', content: [{ text: 'Written to test the layout. It contains no findings. Chinese, English and Korean stand side by side so that fonts, line spacing and line breaks can be compared.' }] }], keywords: ['multilingual layout', 'test manuscript'] },
    { id: 't2', language: 'ko', title: [{ text: '여러 문자를 나란히 놓은 시험 원고' }], abstract: [{ id: 't2p', type: 'paragraph', content: [{ text: '이 원고는 판면을 시험하려고 지어낸 글이며 연구 결과를 담고 있지 않다. 중국어와 영어와 한국어가 한 쪽에 함께 놓일 때 글꼴과 줄 간격과 줄바꿈을 살펴본다.' }] }], keywords: ['다국어 조판', '시험 원고'] },
    { id: 't3', language: 'zh-Hans', title: [{ text: '多种文字并置的测试稿' }], abstract: [{ id: 't3p', type: 'paragraph', content: [{ text: '本稿专为测试版面而写，不含任何研究结论。文中混用中文、英文与韩文，用来检查字体、行距与断行。' }] }], keywords: ['多语言排版', '测试稿'] },
  ];
  article.body = [
    w.h('文字的並置'),
    w.p(`${fill}{note|這是一條測試用的腳註，沒有引用任何文獻。}${fill}`),
    w.quote('這裡沒有引用任何人的話，只是用引文的樣式排出兩三行文字，看看它與正文之間的距離。'),
    w.h('表格與數字'),
    w.table('scripts', '三種文字的對照', [1, 2, 2], 1, [['語言', '例詞', '說明'], ['中文', '排版', '字與字之間沒有空格'], ['English', 'typesetting', 'words are separated by spaces'], ['한국어', '조판', '띄어쓰기로 단위를 나눈다']], '例詞僅供測試。'),
    w.p(`見{see|scripts}。${fill}{cite|1,2}`),
    w.h('混排的段落'),
    w.p(`${fill}${fill}`),
    await w.figure('mixed', '虛構數值的圖，用來檢查中文圖註。', [90, 150, 90]),
    w.h('結語'),
    w.p(fill),
  ];
  return { name: 'multilingual', article, adjustments: {} };
}

export const manuscripts = () => Promise.all([humanities(), medicine(), engineering(), multilingual()]);
