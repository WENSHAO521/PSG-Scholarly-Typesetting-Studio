import { emptyArticle, emptyAuthor, newId, paragraph, plain, type Article, type ArticleLanguage, type Block, type Inline } from './model';
import { emptyJournal, type Journal } from '../master/journal';
/**
 * Sample articles for trying out a master. The text is about typesetting itself and was written for this app;
 * the authors and institutions are invented and say so.
 */
interface Sample {
  title: string;
  runningTitle: string;
  authors: [family: string, given: string, affiliation: string, email: string][];
  abstract: string;
  keywords: string[];
  /**
   * `# `, `## `, `> ` and `- ` mark headings, quotations and list items, `$ ` a formula, `[table]` the table;
   * `*…*` italic, `**…**` bold, `^…^` superscript, `~…~` subscript; `{note}`, `{cite}` and `{table}` refer to the footnote, the reference and the table.
   */
  body: string[];
  footnote: string;
  table: { caption: string; rows: string[][] };
  reference: string;
}

const SAMPLES: Record<ArticleLanguage, Sample> = {
  en: {
    title: 'The Measure of a Page: Line Length and Reading in Scholarly Articles',
    runningTitle: 'The Measure of a Page',
    authors: [
      ['Example', 'Ada', 'Department of Typography, Sample University', 'ada.example@example.org'],
      ['Placeholder', 'Ben', 'Institute for Page Design, Specimen College', ''],
    ],
    abstract: 'This sample article shows how a journal master sets a complete text. It discusses line length, line spacing and the breaking of pages, and it contains headings, quotations, emphasis and mixed scripts, so that every setting in the properties panel changes something you can see. Its authors and institutions are invented.',
    keywords: ['line length', 'justification', 'page breaking', 'sample text'],
    body: [
      '# Introduction',
      'A page of prose is a compromise between the reader, who wants an even rhythm, and the text, whose words are of every length. The width of the column, known as the *measure*, decides how hard that compromise will be. When the measure is short, few word spaces are available to absorb the difference between one line and the next, and the spaces grow visibly uneven. When it is long, the eye loses its place on the way back to the left margin.',
      'Typographic handbooks usually recommend between forty-five and seventy-five characters to the line. The figure is a rule of thumb rather than a law: a generous line spacing makes a longer line comfortable, and a compact typeface needs a shorter one. This article uses its own pages as the example.',
      '# Setting the line',
      '## Justification',
      'In justified text, both edges of the column are straight. The space left over at the end of a line is shared among the word spaces, which is why a line containing an unusually long word, such as *incomprehensibilities*, may look looser than its neighbours. Setting the text flush left removes the problem and leaves a ragged right edge instead. Change the alignment in the properties panel to compare the two.',
      '## Mixed scripts',
      'Scholarly writing often brings several scripts into one sentence. A discussion of printing may name the Chinese term 活字印刷 and the Korean term 활자 인쇄 without leaving English. The characters come from companion fonts with the same weight, and the line may break between two Chinese characters but not inside a Korean word.',
      '# Breaking the page',
      'A heading should never be the last thing on a page, and a paragraph should not leave a single line alone at the foot of one page or the head of the next. These two situations are known as *orphans* and *widows*. The layout engine checks for both and moves lines to the following page when it has to.',
      '> The reader should not notice the arrangement of the page at all; what is noticed is usually a mistake.',
      'Small adjustments add up. Moving the lower margin by two millimetres can shift every heading that follows. For that reason the preview is laid out again after each change, using the same measurements for every page.',
      'Three measures describe a page of text, and they depend on one another. They are listed here and compared in {table}.{note}',
      '- the size of the type;',
      '- the length of the line;',
      '- the distance between lines.',
      '[table]',
      'If a line of width *W* holds words whose natural widths are given, each of its *n* spaces grows by the same amount:',
      '$ s = \\frac{W - \\sum_{i=1}^{n+1} w_i}{n}',
      'A fuller account can be found in the handbooks {cite}.',
      '## Notation',
      'Superscripts and subscripts appear in formulas such as H~2~O and E = mc^2^, and in ordinals such as the 19^th^ century. They are set smaller than the surrounding text and must not push the lines apart. **Bold** marks a term that the reader may come back to find.',
      '# Conclusion',
      'A master records decisions like these once, so that every article in a journal can follow them. The text you are reading can be replaced with a real manuscript at any time; the design will stay as it is.',
    ],
    footnote: 'The figures are typical values, not rules.',
    table: { caption: 'Typical measures by type size', rows: [['Type size', 'Line length', 'Line spacing'], ['9 pt', '95–110 mm', '12–13 pt'], ['10.5 pt', '115–140 mm', '14–16 pt'], ['12 pt', '130–160 mm', '16–18 pt']] },
    reference: 'Bringhurst, R. (2004). *The Elements of Typographic Style* (3rd ed.). Hartley & Marks.',
  },
  'zh-Hans': {
    title: '版心与阅读：学术论文的行长、行距与分页',
    runningTitle: '版心与阅读',
    authors: [
      ['示例', '甲', '样本大学 文字设计系', 'jia@example.org'],
      ['示例', '乙', '样张学院 版面研究所', ''],
    ],
    abstract: '本文是一篇范例，用来展示期刊母版如何排出一篇完整的论文。文中讨论行长、行距与分页，并包含各级标题、引文、强调以及中西文混排，因此调整属性面板中的任何一项，都能在页面上看到变化。作者与机构均为虚构。',
    keywords: ['版心', '行距', '分页', '中西文混排', '范例文字'],
    body: [
      '# 引言',
      '版心是一页纸上真正承载文字的区域。版心越宽，每行容纳的字数越多，读者换行时就越容易看错行；版心过窄，标点避让的余地变小，行内的空隙也随之变得不均匀。因此，行长、字号与行距必须一起考虑，单独调整其中一项往往得不到理想的结果。',
      '中文论文的正文多采用五号字，每行约三十五至四十五字，行距为字号的一点五至一点八倍。这只是常见做法，并非硬性规定。本文就以自身的页面作为例子，说明这些数值之间的关系。',
      '# 行的处理',
      '## 避头尾',
      '句号、逗号、顿号等标点不能出现在一行的开头，前引号与前括号则不能留在一行的末尾。排版引擎在换行时会遵守这些规则，并把由此产生的空隙平均分配到整行的字与字之间，使左右两边保持整齐。“引号”应当使用全角，省略号……与破折号——也不能在中间断开。',
      '## 中西文混排',
      '学术写作经常在中文里夹用西文，例如引用 Unicode 标准、提到 1450 年前后的欧洲印刷，或者写出化学式 H~2~O 与质能公式 E = mc^2^。中文与西文之间留有少量空隙，作者不必自己输入空格。韩文术语 활자 인쇄 会使用相配的韩文字体。',
      '# 页的处理',
      '标题不应落在一页的最后一行，段落也不应只留一行在页首或页尾。遇到这两种情况，排版引擎会把相关的行移到下一页。下边距只要改动两毫米，后面每个标题的位置都可能随之移动，所以每次修改之后，预览都会重新计算全部页面。',
      '> 好的版面让人忘记版面的存在；读者注意到的，往往是出错的地方。',
      '版面的疏密由三个数值共同决定，它们彼此牵制，比较见{table}。{note}',
      '- 字号；',
      '- 行长；',
      '- 行距。',
      '[table]',
      '设行宽为 *W*，已知各词的自然宽度，则行内 *n* 个空隙各自增加相同的数量：',
      '$ s = \\frac{W - \\sum_{i=1}^{n+1} w_i}{n}',
      '更详细的说明见排版手册{cite}。',
      '## 强调的方式',
      '中文没有斜体的传统，需要强调时可以使用**粗体**。西文书名如 *The Elements of Typographic Style* 则仍以斜体表示。两种做法可以在同一段落中并存，互不影响。',
      '# 结语',
      '母版把上述决定一次记录下来，让同一种期刊的每篇论文都能遵循。这篇范例随时可以换成真正的稿件，而版面设计保持不变。',
    ],
    footnote: '表中为常见数值，并非规定。',
    table: { caption: '不同字号的常见数值', rows: [['字号', '行长', '行距'], ['9 磅', '95–110 毫米', '15–16 磅'], ['10.5 磅', '115–140 毫米', '17–19 磅'], ['12 磅', '130–160 毫米', '20–22 磅']] },
    reference: 'Bringhurst, R. (2004). *The Elements of Typographic Style* (3rd ed.). Hartley & Marks.',
  },
  'zh-Hant': {
    title: '版心與閱讀：學術論文的行長、行距與分頁',
    runningTitle: '版心與閱讀',
    authors: [
      ['示例', '甲', '樣本大學 文字設計系', 'jia@example.org'],
      ['示例', '乙', '樣張學院 版面研究所', ''],
    ],
    abstract: '本文是一篇範例，用來展示期刊母版如何排出一篇完整的論文。文中討論行長、行距與分頁，並包含各級標題、引文、強調以及中西文混排，因此調整屬性面板中的任何一項，都能在頁面上看到變化。作者與機構均為虛構。',
    keywords: ['版心', '行距', '分頁', '中西文混排', '範例文字'],
    body: [
      '# 引言',
      '版心是一頁紙上真正承載文字的區域。版心越寬，每行容納的字數越多，讀者換行時就越容易看錯行；版心過窄，標點避讓的餘地變小，行內的空隙也隨之變得不均勻。因此，行長、字號與行距必須一起考慮，單獨調整其中一項往往得不到理想的結果。',
      '中文論文的正文多採用十點半左右的字號，每行約三十五至四十五字，行距為字號的一點五至一點八倍。這只是常見做法，並非硬性規定。本文就以自身的頁面作為例子，說明這些數值之間的關係。',
      '# 行的處理',
      '## 避頭尾',
      '句號、逗號、頓號等標點不能出現在一行的開頭，上引號與上括號則不能留在一行的末尾。排版引擎在換行時會遵守這些規則，並把由此產生的空隙平均分配到整行的字與字之間，使左右兩邊保持整齊。「引號」與『雙引號』各有用途，刪節號……與破折號——也不能在中間斷開。',
      '## 中西文混排',
      '學術寫作經常在中文裡夾用西文，例如引用 Unicode 標準、提到 1450 年前後的歐洲印刷，或者寫出化學式 H~2~O 與質能公式 E = mc^2^。中文與西文之間留有少量空隙，作者不必自己輸入空格。韓文術語 활자 인쇄 會使用相配的韓文字體。',
      '# 頁的處理',
      '標題不應落在一頁的最後一行，段落也不應只留一行在頁首或頁尾。遇到這兩種情況，排版引擎會把相關的行移到下一頁。下邊距只要改動兩毫米，後面每個標題的位置都可能隨之移動，所以每次修改之後，預覽都會重新計算全部頁面。',
      '> 好的版面讓人忘記版面的存在；讀者注意到的，往往是出錯的地方。',
      '版面的疏密由三個數值共同決定，它們彼此牽制，比較見{table}。{note}',
      '- 字號；',
      '- 行長；',
      '- 行距。',
      '[table]',
      '設行寬為 *W*，已知各詞的自然寬度，則行內 *n* 個空隙各自增加相同的數量：',
      '$ s = \\frac{W - \\sum_{i=1}^{n+1} w_i}{n}',
      '更詳細的說明見排版手冊{cite}。',
      '## 強調的方式',
      '中文沒有斜體的傳統，需要強調時可以使用**粗體**。西文書名如 *The Elements of Typographic Style* 則仍以斜體表示。兩種做法可以在同一段落中並存，互不影響。',
      '# 結語',
      '母版把上述決定一次記錄下來，讓同一種期刊的每篇論文都能遵循。這篇範例隨時可以換成真正的稿件，而版面設計保持不變。',
    ],
    footnote: '表中為常見數值，並非規定。',
    table: { caption: '不同字號的常見數值', rows: [['字號', '行長', '行距'], ['9 點', '95–110 毫米', '15–16 點'], ['10.5 點', '115–140 毫米', '17–19 點'], ['12 點', '130–160 毫米', '20–22 點']] },
    reference: 'Bringhurst, R. (2004). *The Elements of Typographic Style* (3rd ed.). Hartley & Marks.',
  },
  ko: {
    title: '판면과 읽기: 학술 논문의 글줄 길이와 줄 간격',
    runningTitle: '판면과 읽기',
    authors: [
      ['예시', '하나', '견본대학교 글자디자인학과', 'hana@example.org'],
      ['예시', '두리', '본보기대학 판면연구소', ''],
    ],
    abstract: '이 글은 학술지 마스터가 논문 한 편을 어떻게 조판하는지 보여 주는 예시이다. 글줄 길이와 줄 간격, 쪽 나눔을 다루며 여러 단계의 제목과 인용문, 강조, 여러 문자의 섞어짜기를 담고 있어 속성 패널의 어떤 값을 바꾸어도 쪽에서 변화를 볼 수 있다. 저자와 소속은 모두 지어낸 것이다.',
    keywords: ['글줄 길이', '줄 간격', '쪽 나눔', '섞어짜기', '예시 글'],
    body: [
      '# 머리말',
      '판면은 종이 위에서 글이 실제로 놓이는 영역이다. 판면이 넓으면 한 줄에 들어가는 글자가 많아져 다음 줄의 첫머리를 찾기 어렵고, 지나치게 좁으면 낱말 사이가 고르지 않게 벌어진다. 그래서 글줄 길이와 글자 크기, 줄 간격은 함께 정해야 한다.',
      '한국어 논문의 본문은 대개 10포인트 안팎의 명조 계열 글꼴을 쓰고, 줄 간격은 글자 크기의 1.6배에서 1.8배 사이로 잡는다. 이는 흔한 관행일 뿐 반드시 지켜야 하는 규칙은 아니다. 이 글은 자신의 쪽을 보기로 삼아 이 값들의 관계를 설명한다.',
      '# 글줄 다루기',
      '## 줄바꿈',
      '한국어는 띄어쓰기를 하므로 어절 사이에서 줄을 바꾼다. 양쪽 맞춤을 하면 줄 끝에 남는 공간이 어절 사이에 고르게 나뉜다. 긴 어절이 이어지면 간격이 눈에 띄게 벌어질 수 있는데, 이때는 글줄을 조금 늘리거나 왼쪽 맞춤을 쓰는 편이 낫다.',
      '## 여러 문자의 섞어짜기',
      '학술적인 글에는 여러 문자가 함께 나온다. 활자(活字)라는 말에 한자를 함께 적거나, Unicode 표준을 인용하거나, 물의 화학식 H~2~O와 공식 E = mc^2^를 쓰는 경우가 그렇다. 각 문자는 굵기가 어울리는 글꼴로 조판된다.',
      '# 쪽 나누기',
      '제목은 쪽의 마지막 줄에 홀로 남지 않아야 하고, 단락의 한 줄만 쪽의 처음이나 끝에 떨어져 있어서도 안 된다. 조판 엔진은 이런 경우를 찾아 해당 줄을 다음 쪽으로 옮긴다. 아래 여백을 2밀리미터만 바꾸어도 뒤따르는 제목의 위치가 모두 달라질 수 있으므로, 값을 바꿀 때마다 모든 쪽을 다시 계산한다.',
      '> 좋은 판면은 눈에 띄지 않는다. 독자가 알아차리는 것은 대개 잘못된 부분이다.',
      '판면의 밀도는 서로 얽힌 세 가지 값으로 정해진다. {table}에서 비교할 수 있다.{note}',
      '- 글자 크기',
      '- 글줄 길이',
      '- 줄 간격',
      '[table]',
      '글줄 너비가 *W*이고 각 낱말의 원래 너비를 알 때, 줄 안의 빈칸 *n*개는 모두 같은 만큼 늘어난다.',
      '$ s = \\frac{W - \\sum_{i=1}^{n+1} w_i}{n}',
      '더 자세한 설명은 조판 안내서에서 볼 수 있다 {cite}.',
      '## 강조',
      '중요한 용어는 **굵은 글자**로 나타낼 수 있다. 서양 책의 제목은 *The Elements of Typographic Style*처럼 기울여 적는 것이 관례이다.',
      '# 맺음말',
      '마스터는 이러한 결정을 한 번에 기록하여 같은 학술지의 모든 논문이 따르도록 한다. 이 예시 글은 언제든지 실제 원고로 바꿀 수 있으며, 그때에도 판면 설계는 그대로 유지된다.',
    ],
    footnote: '표의 값은 흔히 쓰는 값이며 규칙이 아니다.',
    table: { caption: '글자 크기별 일반적인 값', rows: [['글자 크기', '글줄 길이', '줄 간격'], ['9 pt', '95–110 mm', '15–16 pt'], ['10.5 pt', '115–140 mm', '17–19 pt'], ['12 pt', '130–160 mm', '20–22 pt']] },
    reference: 'Bringhurst, R. (2004). *The Elements of Typographic Style* (3rd ed.). Hartley & Marks.',
  },
};

export function sampleArticle(language: ArticleLanguage): Article {
  const sample = SAMPLES[language];
  const article = emptyArticle(language);
  const targets: Targets = { note: { note: newId() }, cite: { cite: [newId()] }, table: { xref: newId() } };
  const affiliations = sample.authors.map(([, , name]) => ({ id: newId(), name }));
  return {
    ...article,
    title: plain(sample.title),
    runningTitle: sample.runningTitle,
    authors: sample.authors.map(([familyName, givenName, , email], i) => ({ ...emptyAuthor(), familyName, givenName, affiliations: [affiliations[i]!.id], email, corresponding: email !== '' })),
    affiliations,
    abstract: [paragraph(plain(sample.abstract))],
    keywords: sample.keywords,
    body: sample.body.map((source) => (source === '[table]' ? table(sample.table, targets.table.xref) : parseBlock(source, targets))),
    notes: [{ id: targets.note.note, kind: 'footnote', content: plain(sample.footnote) }],
    references: [{ id: targets.cite.cite[0]!, content: parseInline(sample.reference, targets) }],
  };
}

interface Targets {
  note: { note: string };
  cite: { cite: string[] };
  table: { xref: string };
}

const table = ({ caption, rows }: Sample['table'], id: string): Block => ({ id, type: 'table', caption: plain(caption), columns: rows[0]!.map(() => 1), headerRows: 1, rows: rows.map((row) => row.map((cell) => ({ content: plain(cell) }))), notes: [] });

function parseBlock(source: string, targets: Targets): Block {
  const [, prefix = '', text = ''] = /^(#{1,3} |> |- |\$ )?(.*)$/s.exec(source) ?? [];
  const id = newId();
  if (prefix === '$ ') return { id, type: 'equation', tex: text };
  const content = parseInline(text, targets);
  if (prefix.startsWith('#')) return { id, type: 'heading', level: (prefix.length - 1) as 1 | 2 | 3, content };
  if (prefix === '- ') return { id, type: 'listItem', marker: 'bullet', level: 1, content };
  return { id, type: prefix ? 'quote' : 'paragraph', content };
}

function parseInline(text: string, targets: Targets): Inline[] {
  const runs: Inline[] = [];
  for (const [, bold, italic, sup, sub, target, rest] of text.matchAll(/\*\*(.+?)\*\*|\*(.+?)\*|\^(.+?)\^|~(.+?)~|\{(note|cite|table)\}|([^*^~{]+)/g)) {
    if (bold) runs.push({ text: bold, marks: ['bold'] });
    else if (italic) runs.push({ text: italic, marks: ['italic'] });
    else if (sup) runs.push({ text: sup, marks: ['sup'] });
    else if (sub) runs.push({ text: sub, marks: ['sub'] });
    else if (target) runs.push(targets[target as keyof Targets]);
    else if (rest) runs.push({ text: rest });
  }
  return runs;
}

const JOURNAL: Record<ArticleLanguage, string> = { en: 'Name of the Journal', 'zh-Hans': '期刊名称', 'zh-Hant': '期刊名稱', ko: '학술지 이름' };

/** An article with something in every place a master can design. Numbers and dates are placeholders that no real journal or article has. */
export function masterSample(language: ArticleLanguage): { article: Article; journal: Journal } {
  const article = sampleArticle(language);
  const other = SAMPLES[language === 'en' ? 'zh-Hant' : 'en'];
  return {
    article: {
      ...article,
      reviewedWork: '…',
      translations: [{ id: newId(), language: language === 'en' ? 'zh-Hant' : 'en', title: plain(other.title), abstract: [paragraph(plain(other.abstract))], keywords: other.keywords }],
      publication: { ...article.publication, volume: '0', issue: '0', year: '0000', doi: '10.0000/sample', received: '0000-00-00', accepted: '0000-00-00', published: '0000-00-00', copyright: '© …', license: 'cc-by' },
    },
    journal: { ...emptyJournal(), title: JOURNAL[language], publisher: '…', issn: '0000-0000', eissn: '0000-0000' },
  };
}
