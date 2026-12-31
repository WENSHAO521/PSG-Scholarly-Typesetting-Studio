import { STATEMENT_KINDS, type ArticleLanguage, type StatementKind } from '../document/model';
import { blockSourceText, isBlank, sourceText, type Manuscript, type SourceBlock } from '../docx/manuscript';
import { looksLikeNames } from './people';
import { ABSTRACT, APPENDIX, articleType, bare, CAPTION, CORRESPONDENCE, DATE, DOI, EMAIL, HISTORY, INSTITUTION, KEYWORDS, languageOf, REFERENCES, runInLabel, scriptOf, scriptOfLanguage, statementKind } from './vocabulary';

/**
 * Proposes what each block of a manuscript is. Nothing here changes text: the user sees every proposal
 * beside the original and can choose another role.
 */
export const ROLES = [
  'title',
  'subtitle',
  'type',
  'authors',
  'affiliations',
  'correspondence',
  'publication',
  'abstract',
  'keywords',
  'translated-title',
  'translated-abstract',
  'translated-keywords',
  'heading-1',
  'heading-2',
  'heading-3',
  'heading-4',
  'heading-5',
  'heading-6',
  'appendix',
  'text',
  'quote',
  'caption',
  'table-note',
  'reference',
  ...STATEMENT_KINDS.map((kind) => `statement:${kind}` as const),
  'left-out',
] as const;
export type Role = (typeof ROLES)[number];

export interface Assignment {
  role: Role;
  /** `sure` rests on Word's own structure or an unmistakable label, `likely` on appearance; `unsure` needs a decision. */
  confidence: 'sure' | 'likely' | 'unsure';
}

export interface Recognition {
  language: ArticleLanguage;
  assignments: Assignment[];
}

const statementOf = (role: Role): StatementKind | null => (role.startsWith('statement:') ? (role.slice(10) as StatementKind) : null);
export { statementOf };
export const headingLevel = (role: Role): 1 | 2 | 3 | 4 | 5 | 6 | null => (role.startsWith('heading-') ? (Number(role.at(-1)) as 1 | 2 | 3 | 4 | 5 | 6) : null);

/** Section numbers that authors type by hand, by kind. Only decimal numbers show their own depth. */
const NUMBERED: [string, RegExp][] = [
  ['decimal', /^(\d{1,2}(?:\.\d{1,2}){0,4})(?:[.．、](?!\d)\s*|\s+)(?=\S)/],
  ['chapter', /^(?:第\s*[一二三四五六七八九十\d]+\s*[章編编]|제\s*\d+\s*장)[.\s]*/],
  ['section', /^(?:第\s*[一二三四五六七八九十\d]+\s*[節节]|제\s*\d+\s*절)[.\s]*/],
  ['han', /^[一二三四五六七八九十]{1,3}[、.．]\s*/],
  ['han-brackets', /^[（(][一二三四五六七八九十]{1,3}[)）]\s*/],
  ['roman', /^(?:[Ⅰ-Ⅻ]|[IVX]{1,5})[.．、]\s*/],
  ['hangul', /^[가나다라마바사아자차카타파하][.．)]\s+/],
  ['digit-brackets', /^[（(]?\d{1,2}[)）]\s*/],
  ['letter', /^[A-H][.．]\s+(?=\p{Lu})/u],
];
export function typedNumber(text: string): { kind: string; number: string; depth: number; at: number } | null {
  for (const [kind, pattern] of NUMBERED) {
    const match = pattern.exec(text);
    if (match) return { kind, number: match[1] ?? match[0].trim(), depth: match[1]?.split('.').length ?? 1, at: match[0].length };
  }
  return null;
}

const CAPTION_STYLE = /^(?:table |image |figure )?caption|^圖表標題|^图表标题|^題注|^题注|^캡션/i;
const USUAL_HEADINGS = /^(?:introduction|background|literature review|theoretical (?:framework|background)|methods?|methodology|materials? and methods?|results?|findings|discussion|results and discussion|conclusions?|limitations?|discussion and conclusions?|引言|前言|緒論|绪论|導論|导论|文獻(?:回顧|綜述|探討)|文献(?:回顾|综述)|研究方法|研究設計|研究设计|研究結果|研究结果|結果|结果|討論|讨论|結論|结论|結語|结语|서론|머리말|이론적\s*배경|선행\s*연구|연구\s*방법|연구\s*결과|결과|논의|결론|맺음말)$/i;

export function recognise(manuscript: Manuscript): Recognition {
  const { blocks } = manuscript;
  const texts = blocks.map((b) => blockSourceText(b).trim());
  const language = languageOf(texts.filter((_, i) => blocks[i]!.place === 'body').join('\n'));
  const out: Assignment[] = blocks.map((b) => ({ role: 'left-out', confidence: isBlank(b) || b.place === 'contents' || b.place === 'header' || b.place === 'footer' || b.place === 'comment' ? 'sure' : 'unsure' }));
  const set = (i: number, role: Role, confidence: Assignment['confidence']) => (out[i] = { role, confidence });
  const flow = blocks.flatMap((b, i) => ((b.place === 'body' || b.place === 'text-box') && !isBlank(b) ? [i] : []));
  const base = bodySize(blocks);

  const isHeadingLike = (i: number): boolean => {
    const block = blocks[i]!;
    const text = texts[i]!;
    if (block.table || !text || text.length > 160 || block.content.some((r) => 'picture' in r)) return false;
    if (block.heading) return true;
    if (/[。;；，,]$/.test(text) || (/[.:：]$/.test(text) && !typedNumber(text) && !block.bold)) return false;
    if (CAPTION.exec(text)?.[3]) return false;
    return block.bold || block.size > base + 0.6 || USUAL_HEADINGS.test(bare(text.slice(typedNumber(text)?.at ?? 0)));
  };
  /** The label a block consists of, or begins with. */
  const labelAt = (i: number): { label: string; alone: boolean } | null => {
    const text = texts[i]!;
    if (blocks[i]!.table) return null;
    const number = typedNumber(text)?.at ?? 0;
    const whole = bare(text.slice(number));
    if (whole.length <= 80 && !whole.includes('\n')) {
      if (ABSTRACT.test(whole) || KEYWORDS.test(whole) || REFERENCES.test(whole) || statementKind(whole)) return { label: whole, alone: true };
    }
    const lead = runInLabel(text.slice(number));
    return lead ? { label: lead.label, alone: false } : null;
  };

  // ---------------------------------------------------------- front matter
  const isAbstract = (i: number) => blocks[i]!.style.toLowerCase() === 'abstract' || ABSTRACT.test(labelAt(i)?.label ?? '');
  const isLong = (text: string) => text.length > (scriptOf(text) === 'latin' ? 420 : 160);
  const titleAt = findTitle(flow, blocks, texts, base);
  const afterTitle = titleAt === null ? 0 : flow.indexOf(titleAt) + 1;
  let front = flow.length;
  for (let at = afterTitle; at < flow.length; at++) {
    const i = flow[at]!;
    const label = labelAt(i)?.label ?? '';
    const heading = isHeadingLike(i) && (blocks[i]!.heading !== null || typedNumber(texts[i]!) !== null || USUAL_HEADINGS.test(bare(texts[i]!)));
    if (isAbstract(i) || KEYWORDS.test(label) || heading || blocks[i]!.table || (isLong(texts[i]!) && !INSTITUTION.test(texts[i]!.slice(0, 200)))) {
      front = at;
      break;
    }
  }
  for (let at = 0; at < front; at++) {
    const i = flow[at]!;
    const block = blocks[i]!;
    const text = texts[i]!;
    const style = block.style.toLowerCase();
    if (i === titleAt) {
      set(i, 'title', style === 'title' ? 'sure' : 'likely');
      continue;
    }
    const label = labelAt(i);
    const kind = label && statementKind(label.label);
    if (articleType(bare(text))) set(i, 'type', 'likely');
    else if (style === 'subtitle') set(i, 'subtitle', 'sure');
    else if (style === 'author' || style === 'authors') set(i, 'authors', 'likely');
    else if (kind && !label.alone) set(i, `statement:${kind}`, 'likely');
    else if (isHistory(text) || isDoi(text)) set(i, 'publication', 'likely');
    else if (EMAIL_ONCE.test(text) && !(INSTITUTION.test(text) && (!CORRESPONDENCE.test(text) || !out.some((a) => a.role === 'affiliations')))) set(i, 'correspondence', 'likely');
    else if (/^affiliations?$|^institution/.test(style) || INSTITUTION.test(text)) set(i, 'affiliations', 'likely');
    else if (titleAt !== null && at === flow.indexOf(titleAt) + 1 && (/^[—–-]{1,2}/.test(text) || /[:：]$/.test(texts[titleAt]!) || (block.size > base + 0.6 && !looksLikeNames(block.content) && scriptOf(text) === scriptOf(texts[titleAt]!)))) set(i, 'subtitle', 'likely');
    else if (looksLikeNames(block.content)) set(i, 'authors', 'likely');
    else if (titleAt !== null && at > flow.indexOf(titleAt) && (block.size > base || block.bold || block.align === 'center') && scriptOf(text) !== scriptOf(texts[titleAt]!)) set(i, 'translated-title', 'likely');
    else if (CORRESPONDENCE.test(text)) set(i, 'correspondence', 'likely');
  }

  // ------------------------------------------------------- body and the rest
  type State = { role: Role; confidence: Assignment['confidence'] };
  const TEXT: State = { role: 'text', confidence: 'sure' };
  let state: State = TEXT;
  const hasSections = flow.some((i) => blocks[i]!.heading !== null || (isHeadingLike(i) && typedNumber(texts[i]!)));
  let sections = 0;
  let abstracts = 0;
  for (let at = front; at < flow.length; at++) {
    const i = flow[at]!;
    const block = blocks[i]!;
    const text = texts[i]!;
    const found = labelAt(i);
    const label = found?.label ?? '';
    // An abstract may stand before the text or, in another language, at the very end.
    if (isAbstract(i) || KEYWORDS.test(label)) {
      const end = KEYWORDS.test(label) ? at : endOfAbstract(at);
      const sample = flow.slice(at, end + 1).map((n) => texts[n]!.slice(runInLabel(texts[n]!)?.at ?? 0)).join(' ');
      const own = scriptOf(sample) === scriptOfLanguage(language);
      const keywords = KEYWORDS.test(label);
      const translated = !own && (abstracts > 0 || flow.slice(at + 1).some((n) => isAbstract(n)));
      if (!keywords) {
        abstracts += 1;
        // The title in the other language stands just above its abstract.
        if (translated) markTranslatedTitle(at);
      }
      const role: Role = `${translated ? 'translated-' : ''}${keywords ? 'keywords' : 'abstract'}` as Role;
      for (let n = at; n <= end; n++) set(flow[n]!, role, found?.alone || keywords || n === at ? 'sure' : 'likely');
      at = end;
      state = TEXT;
      continue;
    }
    const headingLike = isHeadingLike(i);
    const strong = block.heading !== null || headingLike;
    if (found?.alone && REFERENCES.test(label)) {
      state = { role: 'reference', confidence: 'likely' };
      set(i, 'reference', 'sure');
      continue;
    }
    const kind = found && statementKind(label);
    if (kind && (found.alone ? strong || state.role !== 'text' || sections > 0 : sections === 0 || at > flow.length * 0.4)) {
      const role: Role = `statement:${kind}`;
      set(i, role, found.alone ? 'sure' : 'likely');
      // A label with its text on the same line rarely goes on in the next paragraph.
      state = found.alone ? { role, confidence: 'likely' } : sections === 0 ? TEXT : { role, confidence: 'unsure' };
      continue;
    }
    // Between the abstract and the first section stand dates, project numbers and classification codes.
    if (sections === 0 && state.role !== 'reference' && !headingLike && (isHistory(text) || isDoi(text))) {
      set(i, 'publication', 'likely');
      continue;
    }
    if (strong && APPENDIX.test(text) && text.length < 120) {
      set(i, 'appendix', 'likely');
      state = TEXT;
      sections += 1;
      continue;
    }
    const caption = CAPTION.exec(text);
    if (!block.table && (CAPTION_STYLE.test(block.style) || (caption?.[3] && text.length < 600 && beside(at, caption[1] ? 'picture' : 'table')))) {
      set(i, 'caption', CAPTION_STYLE.test(block.style) ? 'sure' : 'likely');
      continue;
    }
    if (!block.table && at > 0 && blocks[flow[at - 1]!]!.table && /^(?:notes?|sources?|註|注|資料來源|资料来源|數據來源|数据来源|주|출처|자료)\s*[:：.]|^\*+\s*p\s*[<＜]/i.test(text)) {
      set(i, 'table-note', 'likely');
      continue;
    }
    // Inside the reference list only an evident heading ends it: entries may be bold or large, too.
    if (headingLike && (block.heading !== null || (state.role !== 'reference' && !state.role.startsWith('statement:')) || (block.bold && text.length < 80 && !/\d{4}/.test(text)))) {
      const level = Math.max(1, Math.min(6, block.heading ?? typedNumber(text)?.depth ?? guessLevel(block, base, sections))) as 1 | 2 | 3 | 4 | 5 | 6;
      set(i, `heading-${level}`, block.heading !== null ? 'sure' : 'likely');
      state = TEXT;
      sections += 1;
      continue;
    }
    if (state.role === 'text' && /quote|quotation|block text|引文|引用|인용/i.test(block.style)) set(i, 'quote', 'sure');
    else if (state.role === 'text' && /^(?:bibliography|references?)$/i.test(block.style)) set(i, 'reference', 'likely');
    else if (block.place === 'text-box') set(i, 'text', 'unsure');
    else if (sections === 0 && state.role === 'text' && (at === front && titleAt === null ? true : text.length < 80 && /[:：]/.test(text) && hasSections)) set(i, 'text', 'unsure');
    else set(i, state.role, state.confidence);
  }
  nestHeadings();
  levelHeadings();
  return { language, assignments: out };

  /** Last block of the abstract that begins at `at`: up to the keywords if they follow soon, or to the next heading. */
  function endOfAbstract(at: number): number {
    const next = (test: (i: number) => boolean) => flow.findIndex((i, n) => n > at && test(i));
    const keywords = next((i) => KEYWORDS.test(labelAt(i)?.label ?? ''));
    const heading = next((i) => isHeadingLike(i) && (blocks[i]!.heading !== null || typedNumber(texts[i]!) !== null || /^(?:introduction|引言|前言|緒論|绪论|서론|머리말)$/i.test(bare(texts[i]!))));
    if (keywords > 0 && keywords - at <= 15 && (heading < 0 || keywords < heading || heading - at < 2)) return keywords - 1;
    if (blocks[flow[at]!]!.style.toLowerCase() === 'abstract') {
      const end = next((i) => blocks[i]!.style.toLowerCase() !== 'abstract');
      return end < 0 ? flow.length - 1 : end - 1;
    }
    if (heading > 0) return Math.min(heading - 1, at + 15);
    // Without any heading after it, the abstract is the label and one paragraph.
    return Math.min(flow.length - 1, at + (labelAt(flow[at]!)?.alone ? 1 : 0));
  }

  function markTranslatedTitle(at: number) {
    for (let n = at - 1; n >= Math.max(0, at - 6); n--) {
      const i = flow[n]!;
      if (out[i]!.role === 'title' || blocks[i]!.table) return;
      if (scriptOf(texts[i]!) === scriptOfLanguage(language) || isLong(texts[i]!)) return;
      if (looksLikeNames(blocks[i]!.content) || INSTITUTION.test(texts[i]!) || EMAIL_ONCE.test(texts[i]!)) {
        // Names and institutions in the other language: the same people again.
        if (!['authors', 'affiliations'].includes(out[i]!.role)) {
          if (headingLevel(out[i]!.role)) sections -= 1;
          set(i, 'left-out', 'unsure');
        }
        continue;
      }
      if (['text', 'left-out', 'translated-title', 'reference'].includes(out[i]!.role) || headingLevel(out[i]!.role)) {
        if (headingLevel(out[i]!.role)) sections -= 1;
        set(i, 'translated-title', 'likely');
      }
      return;
    }
  }

  function beside(at: number, what: 'picture' | 'table'): boolean {
    const matches = (n: number) => {
      const block = blocks[flow[n] ?? -1];
      return Boolean(block && (what === 'table' ? block.table : block.content.some((r) => 'picture' in r || 'object' in r)));
    };
    return matches(at) || matches(at - 1) || matches(at + 1) || matches(at + 2) || matches(at - 2);
  }

  /** 一、 then （一） then 1.: each kind of number seen for the first time inside another is one level deeper. */
  function nestHeadings() {
    const open: string[] = [];
    out.forEach((a, i) => {
      const number = headingLevel(a.role) && blocks[i]!.heading === null ? typedNumber(texts[i]!) : null;
      if (!number) return;
      const known = open.indexOf(number.kind);
      if (known < 0) open.push(number.kind);
      else open.length = known + 1;
      a.role = `heading-${Math.min(6, open.length - 1 + number.depth) as 1 | 2 | 3 | 4 | 5 | 6}`;
    });
  }

  /** Manuscripts that start at level 2, or skip one, still get a tree that begins at 1. */
  function levelHeadings() {
    const used = [...new Set(out.flatMap((a) => headingLevel(a.role) ?? []))].sort();
    const lowest = used[0];
    if (!lowest || lowest === 1 || out.some((a) => a.role === 'appendix')) return;
    for (const a of out) {
      const level = headingLevel(a.role);
      if (level) a.role = `heading-${(level - lowest + 1) as 1 | 2 | 3 | 4 | 5 | 6}`;
    }
  }
}

const EMAIL_ONCE = new RegExp(EMAIL.source);
/** A line that gives the article's own DOI, not a reference that ends in one. */
const isDoi = (text: string) => DOI.test(text) && text.replace(DOI, '').length < 40;
const isHistory = (text: string) => text.length < 300 && DATE.test(text) && HISTORY.some(([, words]) => words.test(text));

/** Type size of most of the text. */
export function bodySize(blocks: readonly SourceBlock[]): number {
  const weights = new Map<number, number>();
  for (const block of blocks) if (block.place === 'body' && !block.table) weights.set(block.size, (weights.get(block.size) ?? 0) + sourceText(block.content).length);
  return [...weights].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
}

function guessLevel(block: SourceBlock, base: number, sections: number): number {
  if (block.size > base + 0.6 || block.align === 'center' || USUAL_HEADINGS.test(bare(sourceText(block.content)))) return 1;
  return sections ? 2 : 1;
}

function findTitle(flow: readonly number[], blocks: readonly SourceBlock[], texts: readonly string[], base: number): number | null {
  const styled = flow.find((i) => blocks[i]!.style.toLowerCase() === 'title');
  if (styled !== undefined) return styled;
  const stop = flow.findIndex((i) => ABSTRACT.test(bare(texts[i]!)) || ABSTRACT.test(runInLabel(texts[i]!)?.label ?? '') || blocks[i]!.table !== undefined);
  const early = flow.slice(0, stop < 0 ? 6 : Math.min(stop, 12)).filter((i) => {
    const text = texts[i]!;
    return text.length <= 400 && !articleType(bare(text)) && !DOI.test(text) && !EMAIL_ONCE.test(text) && !isHistory(text) && !USUAL_HEADINGS.test(bare(text)) && !blocks[i]!.content.some((r) => 'picture' in r);
  });
  if (!early.length) return null;
  const largest = Math.max(...early.map((i) => blocks[i]!.size));
  const distinct = (i: number) => blocks[i]!.size > base + 0.6 || blocks[i]!.bold || blocks[i]!.align === 'center' || blocks[i]!.heading === 1;
  const candidate = early.find((i) => blocks[i]!.size === largest && distinct(i)) ?? early.find(distinct);
  if (candidate !== undefined) return candidate;
  // Nothing stands out: the first line, if it is short enough to be a title.
  const first = early[0]!;
  return first === flow[0] && texts[first]!.length < 200 && !/[.。]$/.test(texts[first]!) ? first : null;
}
