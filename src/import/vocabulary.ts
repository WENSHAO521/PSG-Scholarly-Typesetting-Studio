import type { ArticleLanguage, ArticleType, StatementKind } from '../document/model';

/** Words by which manuscripts in the four article languages name their parts. */

export const ABSTRACT = /^(?:structured\s+)?(?:abstract|summary|內容摘要|内容摘要|內容提要|内容提要|中文摘要|英文摘要|摘\s*要|提\s*要|국문\s*초록|영문\s*초록|초\s*록|국문\s*요약|논문\s*요약|요\s*약)$/i;
export const KEYWORDS = /^(?:key\s*-?\s*words?(?:\s+and\s+phrases)?|index\s+terms|關鍵詞|关键词|關鍵字|关键字|主題詞|主题词|주제어|핵심어|핵심\s*단어|키워드|색인어)$/i;
export const REFERENCES = /^(?:references?(?:\s+(?:cited|list))?|reference\s+list|bibliography|works\s+cited|literature(?:\s+cited)?|參考文獻|参考文献|參考書目|参考书目|引用文獻|引用文献|引用書目|參考資料|参考资料|참고\s*문헌|인용\s*문헌|참고\s*자료)$/i;
export const APPENDIX = /^(?:appendix|appendices|annex|supplement(?:ary)?\s+(?:appendix|note)|附錄|附录|附件|부록)(?![a-z])\s*([A-Z\d一二三四五六七八九十]{0,3})(?=$|[\s:：.、．—–-])[\s:：.、．—–-]*/i;

const STATEMENTS: [StatementKind, RegExp][] = [
  ['ai-use', /^(?:(?:declaration|statement|disclosure)\s+(?:of|on|regarding)\s+)?(?:the\s+)?(?:use\s+of\s+)?(?:generative\s+)?(?:ai|artificial\s+intelligence)\b.*$|^(?:生成式)?(?:人工智能|人工智慧|AI)(?:工具)?(?:使用|輔助|辅助).{0,8}$|^(?:생성형\s*)?(?:AI|인공지능)(?:\s*도구)?\s*(?:사용|활용).{0,8}$/i],
  ['acknowledgements', /^acknowledge?ments?$|^(?:致\s*謝|致\s*谢|鳴\s*謝|鸣\s*谢|謝\s*辭|谢\s*辞)$|^(?:감사의\s*(?:글|말씀?)|사\s*사)$/i],
  ['funding', /^(?:funding(?:\s+(?:information|statement|sources?|acknowledge?ments?))?|(?:financial|grant)\s+support|sources?\s+of\s+funding)$|^(?:基金項目|基金项目|基金資助|基金资助|資助信息|资助信息|資助聲明|经费资助|經費資助|經費來源|资助|資助)$|^(?:연구비(?:\s*(?:지원|출처))?|재정\s*지원)$/i],
  ['credit', /^(?:credit\s+)?(?:author(?:s|ship|s['’]|['’]s)?\s+)(?:contributions?)(?:\s+statement)?$|^credit(?:\s+(?:authorship\s+contribution\s+)?statement)?$|^contributorship(?:\s+statement)?$|^contributions?\s+of\s+(?:the\s+)?authors?$|^作者(?:貢獻|贡献).{0,4}$|^저자\s*(?:기여|역할).{0,6}$/i],
  ['competing-interests', /^(?:declarations?\s+of\s+)?(?:competing|conflicts?\s+of|conflicting)\s+(?:financial\s+)?interests?(?:\s+(?:statement|disclosure))?$|^(?:disclosures?|disclosure\s+statement|declaration\s+of\s+conflicting\s+interests?)$|^(?:利益衝突|利益冲突).{0,6}$|^이해\s*(?:상충|관계|충돌).{0,8}$/i],
  ['ethics', /^(?:ethics|ethical)(?:\s+(?:approval|statement|declarations?|considerations?|clearance|compliance))?(?:\s+and\s+(?:informed\s+)?consent.*)?$|^(?:informed\s+consent|consent\s+to\s+participate|institutional\s+review\s+board)(?:\s+statement)?$|^(?:倫理|伦理|研究倫理|研究伦理|醫學倫理|医学伦理).{0,8}$|^(?:연구\s*)?윤리.{0,10}$/i],
  ['data-availability', /^data(?:\s+(?:and|&)\s+(?:code|materials?))?\s+(?:availability|access(?:ibility)?|sharing)(?:\s+statement)?$|^availability\s+of\s+(?:data|supporting\s+data)(?:\s+and\s+materials?)?$|^(?:數據|数据|資料|资料)(?:的)?(?:可用性|可及性|可得性|共享|獲取|获取).{0,4}$|^(?:데이터|자료)\s*(?:이용\s*)?(?:가용성|가능성|접근성|공유).{0,6}$/i],
  ['other', /^(?:supplementary\s+(?:materials?|information|data)|supporting\s+information|abbreviations|notes?\s+on\s+contributors?|about\s+the\s+authors?|author\s+biograph(?:y|ies)|orcid(?:\s+ids?)?)$|^(?:作者簡介|作者简介|作者介紹|作者介绍|縮略語|缩略语|補充材料|补充材料)$|^(?:저자\s*소개|약어|보충\s*자료)$/i],
];
export const statementKind = (label: string): StatementKind | null => STATEMENTS.find(([, pattern]) => pattern.test(label))?.[0] ?? null;

const TYPES: [ArticleType, RegExp][] = [
  ['book-review', /^(?:book|media|film|exhibition)\s+reviews?$|^書\s*評$|^书\s*评$|^서\s*평$/i],
  ['review', /^(?:(?:systematic|narrative|scoping|literature|mini|state[- ]of[- ]the[- ]art)[- ])?reviews?(?:\s+(?:article|paper))?$|^(?:文獻|文献)?(?:綜述|综述)$|^(?:종설|문헌\s*고찰|리뷰(?:\s*논문)?)$/i],
  ['editorial', /^editorials?$|^(?:社論|社论|編者按|编者按|卷首語|卷首语)$|^(?:사설|권두언)$/i],
  ['commentary', /^(?:comment(?:ary|aries)?|opinions?|perspectives?|viewpoints?|forum)(?:\s+(?:article|paper))?$|^(?:評論|评论|觀點|观点|述評|述评)$|^(?:논평|기고)$/i],
  ['case-report', /^case\s+(?:reports?|study|studies)$|^(?:個案報告|个案报告|案例報告|案例报告|病例報告|病例报告)$|^(?:증례(?:\s*보고)?|사례\s*(?:보고|연구))$/i],
  ['letter', /^(?:letters?(?:\s+to\s+the\s+editor)?|correspondence|(?:short|brief|rapid)\s+communications?)$|^(?:來信|来信|來函|来函|通訊|通讯)$|^(?:서신|단신)$/i],
  ['research', /^(?:(?:original|full(?:[- ]length)?)\s+)?(?:research|empirical)?\s*(?:articles?|papers?)$|^(?:original\s+)?research$|^(?:研究論文|研究论文|原著|論著|论著|學術論文|学术论文)$|^(?:연구\s*논문|원저|학술\s*논문)$/i],
];
export const articleType = (text: string): ArticleType | null => TYPES.find(([, pattern]) => pattern.test(text.trim()))?.[0] ?? null;

export const INSTITUTION = /(?<![a-z])(?:universit(?:y|ies|é|ät|à|ad|eit)|institut(?:e|o|ion|es)?|department|dept|school|college|facult(?:y|é|ad)|hospital|laborator(?:y|ies|io)|academy|cent(?:re|er)|ministry|foundation|corporation|inc|ltd|gmbh|division|bureau|council|museum|library|observatory)\b|大學|大学|學院|学院|研究所|研究院|研究中心|實驗室|实验室|醫院|医院|學系|学系|中學|中学|科學院|科学院|圖書館|图书馆|博物館|博物馆|대학|연구소|연구원|학과|학부|병원|센터/i;
export const CORRESPONDENCE = /correspond(?:ing|ence)|\be-?mail\b|通訊作者|通讯作者|通信作者|聯絡作者|联系作者|電子郵|电子邮|郵箱|邮箱|교신\s*저자|책임\s*저자|이메일|전자우편/i;
export const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
export const ORCID = /\b(\d{4}-\d{4}-\d{4}-\d{3}[\dX])\b/gi;
export const DOI = /\b10\.\d{4,9}\/[^\s"'<>，。；）)\]]+[^\s"'<>，。；）)\].,;:]/;

/** Dates of the manuscript's history: which field, and the words before the date. */
export const HISTORY: ['received' | 'revised' | 'accepted' | 'published', RegExp][] = [
  ['received', /(?:manuscript\s+)?received(?:\s+on)?|收稿(?:日期)?|投稿日期|(?:논문\s*)?(?:투고|접수)일?/i],
  ['revised', /(?:revised|resubmitted|revision\s+received)(?:\s+on)?|修回(?:日期)?|修訂(?:日期)?|修订(?:日期)?|(?:논문\s*)?(?:수정|심사)일?/i],
  ['accepted', /accepted(?:\s+on)?|錄用(?:日期)?|录用(?:日期)?|接受日期|(?:게재\s*)?확정일?|게재\s*결정일?/i],
  ['published', /(?:first\s+)?published(?:\s+online|\s+on)?|available\s+online|出版日期|發表日期|发表日期|(?:발행|출판|게재)일/i],
];
export const DATE = /\d{4}\s*(?:[-./]\s*\d{1,2}\s*[-./]\s*\d{1,2}|年\s*\d{1,2}\s*月(?:\s*\d{1,2}\s*日)?|년\s*\d{1,2}\s*월(?:\s*\d{1,2}\s*일)?|[.]\s*\d{1,2}[.]?(?:\s*\d{1,2}[.]?)?)|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+\d{4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}/i;

/** `Figure 3`, `表 2.1`: the kind and the number a caption or a mention gives. */
export const CAPTION = /^\s*(?:(figure|fig\.?|圖|图|그림|scheme|chart|plate)|(table|tab\.|表格?|표))\s*([A-Z]?\d+(?:[.\-–]\d+)*[a-z]?|[一二三四五六七八九十]+|[IVX]+\b)?(?=$|[\s.:：。、,，—–-]|[\p{Script=Han}\p{Script=Hangul}“「《])[\s.:：。、—–-]*/iu;

/** The heading behind decoration: brackets, spacing between characters, a colon. */
export const bare = (text: string) =>
  text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[【〔[「『(（<＜]+\s*|\s*[】〕\]」』)）>＞]+$/g, '')
    .replace(/[\s:：.。—–-]+$/, '')
    .trim();

/** A label that begins a paragraph, as in `Keywords: a; b`. Returns the label and where the rest starts. */
export function runInLabel(text: string): { label: string; at: number } | null {
  const match = /^\s*[【〔[「『<＜]\s*([^】〕\]」』>＞]{1,60})\s*[】〕\]」』>＞]\s*[:：]?\s*/.exec(text) ?? /^\s*([^:：\n—]{1,70}?)\s*(?:[:：]|——?|\n)\s*/.exec(text) ?? /^\s*((?:abstract|summary|key\s*words?|摘\s*要|關鍵詞|关键词|關鍵字|关键字|초\s*록|주제어|핵심어)\.?)[\s\u3000.]+/i.exec(text);
  return match ? { label: bare(match[1]!), at: match[0].length } : null;
}

// ---------------------------------------------------------------- language

const SIMPLIFIED = new Set('们这为国学会对时来个说与发经过实现义关开问间样应还进无从点东书车长门马鸟鱼见贝页风飞言语论设计证该认识让记许讲谢谈调资质数处总结统计约红级组织细终纪纳纯纲标权样树桥机极构枪档检楼营严传优体价众务动励劳势单卖协历压厂县参双变叶听启员响团园围图圆场坏块声备够头奖妇娱宁实审宽寻导层岁币帐师带归录忆态惊战执扩报拟择担据损换摆');
const TRADITIONAL = new Set('們這為國學會對時來個說與發經過實現義關開問間樣應還進無從點東書車長門馬鳥魚見貝頁風飛論設計證該認識讓記許講謝談調資質數處總結統計約紅級組織細終紀納純綱標權樹橋機極構檔檢樓營嚴傳優體價眾務動勵勞勢單賣協歷壓廠縣參雙變葉聽啟員響團園圍圖圓場壞塊聲備夠頭獎婦娛寧審寬尋導層歲幣帳師帶歸錄憶態驚戰執擴報擬擇擔據損換擺');

export type Script = 'latin' | 'han' | 'hangul';
export function scriptOf(text: string): Script {
  const count = (pattern: RegExp) => text.match(pattern)?.length ?? 0;
  const hangul = count(/\p{Script=Hangul}/gu);
  const han = count(/\p{Script=Han}/gu);
  // A Latin word counts like one or two characters.
  const latin = count(/[A-Za-z\u00c0-\u024f]+/g) * 1.5;
  if (hangul && hangul >= han * 0.5 && hangul >= latin * 0.5) return 'hangul';
  return han > latin * 0.6 ? 'han' : 'latin';
}

export function languageOf(text: string): ArticleLanguage {
  const script = scriptOf(text);
  if (script === 'hangul') return 'ko';
  if (script === 'latin') return 'en';
  let simplified = 0;
  let traditional = 0;
  for (const char of text) {
    const [s, t] = [SIMPLIFIED.has(char), TRADITIONAL.has(char)];
    if (s && !t) simplified += 1;
    else if (t && !s) traditional += 1;
  }
  return traditional > simplified ? 'zh-Hant' : 'zh-Hans';
}
export const scriptOfLanguage = (language: ArticleLanguage): Script => (language === 'en' ? 'latin' : language === 'ko' ? 'hangul' : 'han');
