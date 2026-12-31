/**
 * Splits text into units that a line may break between.
 *  - Western words, numbers and Korean spacing units (eojeol) stay whole; long addresses may break after punctuation.
 *  - Han and kana characters stand alone, subject to line-start and line-end prohibitions (CLREQ, JLREQ).
 */

export type SegmentKind = 'word' | 'space' | 'cjk';

export interface Segment {
  text: string;
  kind: SegmentKind;
  /** Offset in the source text. */
  start: number;
  breakAfter: boolean;
}

const HAN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Bopomofo}々〇ー]/u;
/** CJK symbols and punctuation, full-width forms. */
const WIDE = /[\u3000-\u303f\uff01-\uff60\uffe0-\uffe6]/;
/** Shared by Western and Chinese text; the neighbours decide which of the two is meant. */
const AMBIGUOUS = /[“”‘’…—·]/;
const SPACE = /[ \t\n\r]/;

const NOT_AT_START = new Set('。，、．：；！？）」』】》〉〕］｝”’…—·ー々〜～!?,.:;)]}%‰°′″\u00a0');
const NOT_AT_END = new Set('（「『【《〈〔［｛“‘([{\u00a0');

export const isIdeograph = (char: string | undefined) => char !== undefined && HAN.test(char);
const isLatinOrDigit = (char: string | undefined) => char !== undefined && /[\p{Script=Latin}\p{Script=Greek}\p{Nd}\ufffc]/u.test(char);

/** Chinese and Japanese text sets Western words slightly apart when the author typed no space. */
export const needsAutospace = (before: string | undefined, after: string | undefined) =>
  (isIdeograph(before) && isLatinOrDigit(after)) || (isLatinOrDigit(before) && isIdeograph(after));

const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });
export const splitGraphemes = (text: string): string[] => Array.from(graphemes.segment(text), (s) => s.segment);

function kindOf(chars: readonly string[], i: number, chinese: boolean): SegmentKind {
  const char = chars[i]!;
  if (SPACE.test(char)) return 'space';
  if (HAN.test(char) || WIDE.test(char)) return 'cjk';
  if (chinese && AMBIGUOUS.test(char)) {
    const before = nearest(chars, i, -1);
    const after = nearest(chars, i, 1);
    // An opening mark belongs to what follows it, a closing mark to what precedes it.
    if (char === '“' || char === '‘') return after || (after === undefined && before) ? 'cjk' : 'word';
    return before || (before === undefined && after) ? 'cjk' : 'word';
  }
  return 'word';
}

/** Whether the closest character that is not itself ambiguous is East Asian; undefined at the edge of the text. */
function nearest(chars: readonly string[], from: number, step: 1 | -1): boolean | undefined {
  for (let i = from + step; i >= 0 && i < chars.length; i += step) {
    const char = chars[i]!;
    if (!AMBIGUOUS.test(char)) return HAN.test(char) || WIDE.test(char);
  }
  return undefined;
}

const ADDRESS = /(?:https?:\/\/|www\.|10\.\d{4,}\/)/;

export function segment(text: string, chinese: boolean): Segment[] {
  const chars = splitGraphemes(text);
  const out: Segment[] = [];
  let start = 0;
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i]!;
    const kind = kindOf(chars, i, chinese);
    const last = out.at(-1);
    if (last && last.kind === kind && kind !== 'cjk' && !last.breakAfter) last.text += char;
    else out.push({ text: char, kind, start, breakAfter: false });
    // A hyphen or dash inside a word is a break opportunity, but not before a digit (-5, 2020-21) or at the word's start (-ing).
    if (kind === 'word' && out.at(-1)!.text.length > 1 && /[-‐–—]$/.test(char) && /\p{L}/u.test(chars[i - 1] ?? '') && /\p{L}/u.test(chars[i + 1] ?? '')) out.at(-1)!.breakAfter = true;
    start += char.length;
  }
  const segments = out.flatMap((s) => (s.kind === 'word' && s.text.length > 12 && ADDRESS.test(s.text) ? splitAddress(s) : [s]));
  segments.forEach((current, i) => {
    const next = segments[i + 1];
    if (!next || current.breakAfter) return;
    if (current.kind === 'space') current.breakAfter = true;
    // Trailing spaces hang at the end of the line, so the break belongs after them.
    else if (next.kind !== 'space') current.breakAfter = (current.kind === 'cjk' || next.kind === 'cjk') && !prohibited(current.text, next.text);
  });
  return segments;
}

function prohibited(before: string, after: string): boolean {
  return NOT_AT_END.has(before.at(-1)!) || NOT_AT_START.has(after[0]!);
}

function splitAddress(address: Segment): Segment[] {
  let start = address.start;
  const parts = address.text.match(/[^/.?&=_#-]*[/.?&=_#-]+|[^/.?&=_#-]+/g) ?? [address.text];
  return parts.map((text, i) => {
    const part: Segment = { text, kind: 'word', start, breakAfter: i < parts.length - 1 };
    start += text.length;
    return part;
  });
}
