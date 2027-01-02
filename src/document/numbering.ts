import { blockContents, inlineText, isEmpty, splitAppendices, type Article, type Block, type Inline, type Reference } from './model';
import { WORDING } from './wording';

/**
 * Every number the reader sees is worked out here from the order of things and never stored,
 * so inserting or moving a figure, note or reference renumbers all mentions of it.
 */
export interface Numbering {
  /** Heading numbers such as 2, 2.1 or A.1. */
  headings: Map<string, string>;
  /** `Figure 2`, `Table 1`, `(3)`: what stands at the figure, table or equation itself. */
  labels: Map<string, string>;
  /** How a cross-reference names its target. */
  mentions: Map<string, string>;
  /** Notes in the order they are first referred to. */
  notes: Map<string, number>;
  /** Letters of the pictures in a figure, by picture id. */
  parts: Map<string, string>;
  /** Position in the reference list. */
  references: Map<string, number>;
}

/** Heading numbers by block id. A skipped level counts as 1, so no number contains 0. */
export function headingNumbers(body: readonly Block[]): Map<string, string> {
  const counters = [0, 0, 0, 0, 0, 0];
  const numbers = new Map<string, string>();
  let appendix = false;
  for (const block of body) {
    if (block.type !== 'heading') continue;
    if (block.level === 1 && block.appendix && !appendix) {
      appendix = true;
      counters.fill(0);
    }
    if (block.unnumbered) continue;
    const depth = block.level - 1;
    for (let i = 0; i < depth; i++) counters[i] ||= 1;
    counters[depth] = (counters[depth] ?? 0) + 1;
    counters.fill(0, depth + 1);
    numbers.set(
      block.id,
      counters
        .slice(0, depth + 1)
        .map((n, i) => (appendix && i === 0 ? letters(n).toUpperCase() : String(n)))
        .join('.'),
    );
  }
  return numbers;
}

export const isAppendix = (body: readonly Block[], id: string) => splitAppendices(body).appendices.some((b) => b.id === id);

/** All inline content of the article in reading order; notes themselves are not part of it. */
export function articleContents(article: Article): Inline[][] {
  const { main, appendices } = splitAppendices(article.body);
  const blocks = [...main, ...article.statements.flatMap((s) => s.content), ...appendices];
  const translations = article.translations.flatMap((x) => [x.title, ...x.abstract.flatMap(blockContents)]);
  return [article.title, article.subtitle, ...article.abstract.flatMap(blockContents), ...translations, ...blocks.flatMap(blockContents)];
}

export function numberArticle(article: Article): Numbering {
  const words = WORDING[article.language];
  const headings = headingNumbers(article.body);
  const labels = new Map<string, string>();
  const mentions = new Map<string, string>();
  const parts = new Map<string, string>();
  const counts = { figure: 0, table: 0, equation: 0 };
  const mentioned = new Set([...articleContents(article), ...article.notes.map((n) => n.content)].flatMap((content) => content.flatMap((run) => ('xref' in run ? [run.xref] : []))));
  let appendix = false;
  for (const block of article.body) {
    if (block.type === 'heading') {
      appendix ||= block.level === 1 && block.appendix === true;
      const number = headings.get(block.id);
      mentions.set(block.id, number ? (appendix ? words.appendix(number) : words.section(number)) : inlineText(block.content).trim());
    } else if (block.type === 'figure' || block.type === 'table') {
      // A picture without a caption that nothing refers to is no numbered figure.
      if (isEmpty(block.caption) && !block.label && !mentioned.has(block.id)) continue;
      if (block.type === 'figure') block.images.forEach((image, i) => image.id && block.parts && parts.set(image.id, partLetter(block.parts, i)));
      const label = block.label ?? words[block.type](String((counts[block.type] += 1)));
      labels.set(block.id, label);
      mentions.set(block.id, label);
    } else if (block.type === 'equation' && !block.unnumbered) {
      const number = block.label ?? String((counts.equation += 1));
      labels.set(block.id, `(${number})`);
      mentions.set(block.id, words.equation(number));
    }
  }
  const notes = new Map<string, number>();
  const known = new Set(article.notes.map((n) => n.id));
  for (const content of articleContents(article)) for (const run of content) if ('note' in run && known.has(run.note) && !notes.has(run.note)) notes.set(run.note, notes.size + 1);
  return { headings, labels, mentions, parts, notes, references: new Map(article.references.map((r, i) => [r.id, i + 1])) };
}

export const UNRESOLVED = '??';

/** How a journal cites: by number in one of three forms, or by author and year. */
export type CitationForm = 'brackets' | 'superscript' | 'parentheses' | 'none';
export const citationForm = ({ numbering, marks }: { numbering: 'brackets' | 'none'; marks: 'brackets' | 'superscript' | 'parentheses' }): CitationForm => (numbering === 'none' ? 'none' : marks);

/** `[1, 3–5]`, `1,3–5` to be raised, `(1, 3–5)`, or `(Lee, 2024)` for a list without numbers. */
export function citationText(ids: readonly string[], numbering: Numbering, references: readonly Reference[], style: CitationForm): string {
  if (style === 'none') {
    const byId = new Map(references.map((r) => [r.id, r]));
    return `(${ids.map((id) => shortReference(byId.get(id))).join('; ')})`;
  }
  const numbers = ids.map((id) => numbering.references.get(id));
  const sorted = numbers.filter((n) => n !== undefined).sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let end = i;
    while (sorted[end + 1] === sorted[end]! + 1) end += 1;
    parts.push(end - i >= 2 ? `${sorted[i]}–${sorted[end]}` : sorted.slice(i, end + 1).join(', '));
    i = end + 1;
  }
  if (sorted.length < numbers.length) parts.push(UNRESOLVED);
  return style === 'superscript' ? parts.join(',').replaceAll(', ', ',') : style === 'parentheses' ? `(${parts.join(', ')})` : `[${parts.join(', ')}]`;
}

/** First author and year, as far as the wording of the entry shows them. */
export function shortReference(reference: Reference | undefined): string {
  if (!reference) return UNRESOLVED;
  const text = inlineText(reference.content).trim();
  const author = /^[^,.，。(（\d]+/.exec(text)?.[0].trim();
  const year = /(?:1[5-9]|20)\d\d[a-z]?/.exec(text)?.[0];
  return [author || text.slice(0, 20), year].filter(Boolean).join(', ') || UNRESOLVED;
}

/** What an inline reference shows. */
export function referenceText(run: Extract<Inline, { cite: string[] } | { xref: string }>, numbering: Numbering, references: readonly Reference[], style: CitationForm): string {
  if (run.text !== undefined) return run.text;
  if ('cite' in run) return citationText(run.cite, numbering, references, style);
  const whole = numbering.mentions.get(run.xref);
  return whole ? `${whole}${run.part === undefined ? '' : (numbering.parts.get(run.part) ?? UNRESOLVED)}` : UNRESOLVED;
}

const letters = (n: number): string => (n > 26 ? letters(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(97 + ((n - 1) % 26));

/** `A`, `a` or `(a)` for the pictures of a figure. */
export const partLetter = (form: 'A' | 'a' | '(a)', i: number) => (form === 'A' ? letters(i + 1).toUpperCase() : form === 'a' ? letters(i + 1) : `(${letters(i + 1)})`);

export function roman(n: number): string {
  const digits: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  let out = '';
  for (const [value, text] of digits) {
    out += text.repeat(Math.floor(n / value));
    n %= value;
  }
  return out || '0';
}

const BULLETS = ['•', '–', '·'];

/** The marker in front of every list item. Counting starts again after anything that is not a list item, and below a higher level. */
export function listMarkers(blocks: readonly Block[]): Map<string, string> {
  const markers = new Map<string, string>();
  let counters: number[] = [];
  for (const block of blocks) {
    if (block.type !== 'listItem') {
      counters = [];
      continue;
    }
    const depth = block.level - 1;
    counters.length = Math.min(counters.length, depth + 1);
    const n = (counters[depth] = block.start ?? (counters[depth] ?? 0) + 1);
    const text = { bullet: BULLETS[depth % BULLETS.length]!, decimal: `${n}.`, 'lower-alpha': `(${letters(Math.max(1, n))})`, 'upper-alpha': `${letters(Math.max(1, n)).toUpperCase()}.`, 'lower-roman': `(${roman(n)})`, 'upper-roman': `${roman(n).toUpperCase()}.` }[block.marker];
    markers.set(block.id, text);
  }
  return markers;
}

/** Mentions of something that is no longer in the article, and notes nothing refers to. */
export function brokenReferences(article: Article): { missing: number; unusedNotes: string[] } {
  const numbering = numberArticle(article);
  const blocks = new Set(article.body.map((b) => b.id));
  const notes = new Set(article.notes.map((n) => n.id));
  let missing = 0;
  for (const content of [...articleContents(article), ...article.notes.map((n) => n.content)]) {
    for (const run of content) {
      if ('cite' in run) missing += run.cite.filter((id) => !numbering.references.has(id)).length;
      else if ('xref' in run) missing += blocks.has(run.xref) && (run.part === undefined || numbering.parts.has(run.part)) ? 0 : 1;
      else if ('note' in run) missing += notes.has(run.note) ? 0 : 1;
    }
  }
  return { missing, unusedNotes: article.notes.filter((n) => !numbering.notes.has(n.id)).map((n) => n.id) };
}

