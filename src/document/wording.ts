import type { ArticleLanguage, ArticleType, CreditRole, StatementKind } from './model';

/** Words the app sets itself. They follow the article's language, not the interface's. */
interface Wording {
  abstract: string;
  keywords: string;
  references: string;
  notes: string;
  corresponding: string;
  received: string;
  revised: string;
  accepted: string;
  published: string;
  reviewedWork: string;
  /** Before the article a correction or retraction is about. */
  concerns: string;
  /** Between keywords; after a run-in label; between authors. */
  separator: string;
  colon: string;
  listComma: string;
  contents: string;
  issue: (volume: string, issue: string, year: string) => string;
  source: string;
  figure: (n: string) => string;
  table: (n: string) => string;
  equation: (n: string) => string;
  section: (n: string) => string;
  appendix: (n: string) => string;
  statements: Record<Exclude<StatementKind, 'other'>, string>;
  roles: Record<CreditRole, string>;
  types: Record<ArticleType, string>;
}

const join = (parts: readonly string[], separator: string) => parts.filter(Boolean).join(separator);

export const WORDING: Record<ArticleLanguage, Wording> = {
  en: {
    abstract: 'Abstract',
    keywords: 'Keywords',
    references: 'References',
    notes: 'Notes',
    corresponding: 'Corresponding author',
    received: 'Received',
    revised: 'Revised',
    accepted: 'Accepted',
    published: 'Published',
    reviewedWork: 'Reviewed work',
    concerns: 'Concerning',
    separator: '; ',
    colon: ': ',
    listComma: ', ',
    contents: 'Contents',
    issue: (v, i, y) => join([v && `Vol. ${v}`, i && `No. ${i}`], ', ') + (y && ` (${y})`),
    source: 'Source',
    figure: (n) => `Figure ${n}`,
    table: (n) => `Table ${n}`,
    equation: (n) => `Equation (${n})`,
    section: (n) => `Section ${n}`,
    appendix: (n) => `Appendix ${n}`,
    statements: { acknowledgements: 'Acknowledgements', funding: 'Funding', credit: 'Author contributions', 'competing-interests': 'Competing interests', ethics: 'Ethics statement', 'data-availability': 'Data availability', 'ai-use': 'Use of AI tools' },
    roles: {
      conceptualization: 'Conceptualization',
      'data-curation': 'Data curation',
      'formal-analysis': 'Formal analysis',
      'funding-acquisition': 'Funding acquisition',
      investigation: 'Investigation',
      methodology: 'Methodology',
      'project-administration': 'Project administration',
      resources: 'Resources',
      software: 'Software',
      supervision: 'Supervision',
      validation: 'Validation',
      visualization: 'Visualization',
      'writing-original-draft': 'Writing – original draft',
      'writing-review-editing': 'Writing – review & editing',
    },
    types: { research: 'Original research', review: 'Review', editorial: 'Editorial', commentary: 'Commentary', 'book-review': 'Book review', 'case-report': 'Case report', letter: 'Letter', correction: 'Correction', retraction: 'Retraction notice', other: 'Article' },
  },
  'zh-Hans': {
    abstract: '摘要',
    keywords: '关键词',
    references: '参考文献',
    notes: '注释',
    corresponding: '通讯作者',
    received: '收稿日期',
    revised: '修回日期',
    accepted: '录用日期',
    published: '出版日期',
    reviewedWork: '评论作品',
    concerns: '所涉文章',
    separator: '；',
    colon: '：',
    listComma: '，',
    contents: '目录',
    issue: (v, i, y) => join([y && `${y} 年`, v && `第 ${v} 卷`, i && `第 ${i} 期`], ' '),
    source: '来源',
    figure: (n) => `图 ${n}`,
    table: (n) => `表 ${n}`,
    equation: (n) => `式（${n}）`,
    section: (n) => `第 ${n} 节`,
    appendix: (n) => `附录 ${n}`,
    statements: { acknowledgements: '致谢', funding: '基金资助', credit: '作者贡献', 'competing-interests': '利益冲突声明', ethics: '伦理声明', 'data-availability': '数据可用性声明', 'ai-use': '人工智能使用声明' },
    roles: {
      conceptualization: '研究构思',
      'data-curation': '数据整理',
      'formal-analysis': '形式分析',
      'funding-acquisition': '经费获取',
      investigation: '调查研究',
      methodology: '研究方法',
      'project-administration': '项目管理',
      resources: '资源提供',
      software: '软件',
      supervision: '指导监督',
      validation: '验证核实',
      visualization: '可视化呈现',
      'writing-original-draft': '初稿写作',
      'writing-review-editing': '审阅与编辑写作',
    },
    types: { research: '研究论文', review: '综述', editorial: '社论', commentary: '评论', 'book-review': '书评', 'case-report': '案例报告', letter: '来信', correction: '更正', retraction: '撤稿声明', other: '文章' },
  },
  'zh-Hant': {
    abstract: '摘要',
    keywords: '關鍵詞',
    references: '參考文獻',
    notes: '註釋',
    corresponding: '通訊作者',
    received: '收稿日期',
    revised: '修訂日期',
    accepted: '接受日期',
    published: '出版日期',
    reviewedWork: '評論作品',
    concerns: '所涉文章',
    separator: '；',
    colon: '：',
    listComma: '，',
    contents: '目錄',
    issue: (v, i, y) => join([y && `${y} 年`, v && `第 ${v} 卷`, i && `第 ${i} 期`], ' '),
    source: '來源',
    figure: (n) => `圖 ${n}`,
    table: (n) => `表 ${n}`,
    equation: (n) => `式（${n}）`,
    section: (n) => `第 ${n} 節`,
    appendix: (n) => `附錄 ${n}`,
    statements: { acknowledgements: '致謝', funding: '經費資助', credit: '作者貢獻', 'competing-interests': '利益衝突聲明', ethics: '倫理聲明', 'data-availability': '數據可用性聲明', 'ai-use': '人工智能使用聲明' },
    roles: {
      conceptualization: '研究構思',
      'data-curation': '數據整理',
      'formal-analysis': '形式分析',
      'funding-acquisition': '經費取得',
      investigation: '調查研究',
      methodology: '研究方法',
      'project-administration': '項目管理',
      resources: '資源提供',
      software: '軟件',
      supervision: '指導監督',
      validation: '驗證核實',
      visualization: '視覺化呈現',
      'writing-original-draft': '初稿寫作',
      'writing-review-editing': '審閱與編輯寫作',
    },
    types: { research: '研究論文', review: '綜述', editorial: '社論', commentary: '評論', 'book-review': '書評', 'case-report': '個案報告', letter: '來函', correction: '更正啟事', retraction: '撤稿聲明', other: '文章' },
  },
  ko: {
    abstract: '초록',
    keywords: '주제어',
    references: '참고문헌',
    notes: '주',
    corresponding: '교신저자',
    received: '투고일',
    revised: '수정일',
    accepted: '게재 확정일',
    published: '발행일',
    reviewedWork: '서평 대상',
    concerns: '대상 논문',
    separator: ', ',
    colon: ': ',
    listComma: ', ',
    contents: '차례',
    issue: (v, i, y) => join([v && `제${v}권`, i && `제${i}호`], ' ') + (y && ` (${y})`),
    source: '출처',
    figure: (n) => `그림 ${n}`,
    table: (n) => `표 ${n}`,
    equation: (n) => `식 (${n})`,
    section: (n) => `${n}절`,
    appendix: (n) => `부록 ${n}`,
    statements: { acknowledgements: '감사의 글', funding: '연구비 지원', credit: '저자 기여', 'competing-interests': '이해 상충', ethics: '윤리 승인', 'data-availability': '데이터 이용 가능성', 'ai-use': 'AI 도구 사용' },
    roles: {
      conceptualization: '연구 구상',
      'data-curation': '데이터 관리',
      'formal-analysis': '형식 분석',
      'funding-acquisition': '연구비 확보',
      investigation: '조사',
      methodology: '방법론',
      'project-administration': '과제 관리',
      resources: '자원 제공',
      software: '소프트웨어',
      supervision: '지도 감독',
      validation: '검증',
      visualization: '시각화',
      'writing-original-draft': '초고 작성',
      'writing-review-editing': '검토 및 편집',
    },
    types: { research: '연구 논문', review: '리뷰', editorial: '사설', commentary: '논평', 'book-review': '서평', 'case-report': '사례 보고', letter: '서신', correction: '정정', retraction: '논문 철회 공고', other: '논문' },
  },
};

export const LICENSE_TEXT: Record<string, string> = {
  'cc-by': 'CC BY 4.0',
  'cc-by-sa': 'CC BY-SA 4.0',
  'cc-by-nc': 'CC BY-NC 4.0',
  'cc-by-nc-sa': 'CC BY-NC-SA 4.0',
  'cc-by-nd': 'CC BY-ND 4.0',
  'cc-by-nc-nd': 'CC BY-NC-ND 4.0',
  cc0: 'CC0 1.0',
  'all-rights': 'All rights reserved',
};

export const statementHeading = (language: ArticleLanguage, { kind, heading }: { kind: StatementKind; heading: string }) => heading.trim() || (kind === 'other' ? '' : WORDING[language].statements[kind]);
