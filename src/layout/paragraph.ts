import type { MathBox } from './math';
import type { Measure } from './measure';
import type { Font, Fragment, Line, Shape } from './model';
import { needsAutospace, segment, splitGraphemes, type Segment } from './segment';

export interface TextStyle {
  /** Fonts for Western and Korean text, and for Chinese characters and punctuation. */
  font: Font;
  eastAsianFont: Font;
  size: number;
  dy?: number;
  decoration?: Fragment['decoration'];
}

export interface Run {
  /** A line feed forces a new line. */
  text: string;
  style: TextStyle;
  /** Set instead of the text, which is then BOX. */
  box?: MathBox;
  /** The note this mark refers to. */
  note?: string;
}

/** Stands for a formula in the text, so that line breaking sees one character. */
export const BOX = '\ufffc';
export const boxRun = (box: MathBox, style: TextStyle): Run => ({ text: BOX, style, box });

export interface ParagraphOptions {
  width: number;
  indent?: number;
  align: 'justify' | 'left' | 'center';
  /** Chinese text: quotes and dashes next to Chinese characters are Chinese punctuation. */
  chinese: boolean;
}

/** Gap between Chinese characters and unspaced Western words, in em. */
const AUTOSPACE = 0.2;
/** When a justified line holds both, a gap between Chinese characters takes this share of what a word space takes. */
const CJK_SHARE = 0.25;

interface Piece {
  text: string;
  style: TextStyle;
  width: number;
  box?: MathBox;
  note?: string;
}

interface Atom {
  kind: Segment['kind'];
  pieces: Piece[];
  width: number;
  breakAfter: boolean;
  /** Autospace before this atom, dropped at the start of a line. */
  gap: number;
}

export function breakParagraph(runs: readonly Run[], options: ParagraphOptions, measure: Measure): Line[] {
  if (!runs.some((r) => r.text.includes('\n'))) return breakLines(runs, options, measure);
  const parts: Run[][] = [[]];
  for (const run of runs) {
    run.text.split('\n').forEach((text, i) => {
      if (i) parts.push([]);
      if (text) parts.at(-1)!.push({ ...run, text });
    });
  }
  return parts.flatMap((part, i) => {
    const lines = breakLines(part, i ? { ...options, indent: 0 } : options, measure);
    return lines.length ? lines : [{ fragments: [], width: 0 }];
  });
}

function breakLines(runs: readonly Run[], options: ParagraphOptions, measure: Measure): Line[] {
  const atoms = toAtoms(runs, options, measure);
  const lines: Line[] = [];
  let first = 0;
  while (first < atoms.length) {
    const indent = lines.length === 0 ? (options.indent ?? 0) : 0;
    const available = options.width - indent;
    let end = first;
    let lastBreak = -1;
    let width = 0;
    for (; end < atoms.length; end++) {
      const atom = atoms[end]!;
      const advance = (end === first ? 0 : atom.gap) + atom.width;
      // Spaces may hang past the margin; anything else may not. The tolerance absorbs rounding.
      if (atom.kind !== 'space' && width + advance > available + 0.01) break;
      width += advance;
      if (atom.breakAfter) lastBreak = end;
    }
    let next: number;
    if (end === atoms.length) next = end;
    else if (lastBreak >= first) next = lastBreak + 1;
    else {
      // A single word wider than the line: break it between characters rather than run into the margin.
      splitAtom(atoms, end, available - width, end === first, measure);
      next = end + 1;
      if (atoms[end]!.width === 0) {
        atoms.splice(end, 1);
        next = end;
      }
    }
    lines.push(setLine(atoms.slice(first, next), { indent, available, align: options.align, last: next >= atoms.length }));
    first = next;
    while (first < atoms.length && atoms[first]!.kind === 'space') first += 1;
  }
  return lines;
}

function toAtoms(runs: readonly Run[], { chinese }: ParagraphOptions, measure: Measure): Atom[] {
  const text = runs.map((r) => r.text).join('');
  const atoms: Atom[] = [];
  let run = 0;
  let runStart = 0;
  let previous: string | undefined;
  let raised = false;
  for (const part of segment(text, chinese)) {
    const pieces: Piece[] = [];
    let at = part.start;
    const end = part.start + part.text.length;
    while (at < end) {
      while (run < runs.length - 1 && at >= runStart + runs[run]!.text.length) runStart += runs[run++]!.text.length;
      const { style, text: runText, box, note } = runs[run]!;
      const stop = Math.min(end, runStart + runText.length);
      const pieceText = part.kind === 'space' ? ' '.repeat(stop - at) : text.slice(at, stop);
      pieces.push({ text: pieceText, style, width: box ? box.width : measure(pieceText, fontFor(style, part.kind)) * style.size, box, note });
      at = stop;
    }
    const firstChar = splitGraphemes(part.text)[0];
    // A raised or lowered mark belongs to the character it follows.
    if (pieces[0]!.style.dy && atoms.length && atoms.at(-1)!.kind !== 'space') atoms.at(-1)!.breakAfter = false;
    atoms.push({
      kind: part.kind,
      pieces,
      width: pieces.reduce((sum, p) => sum + p.width, 0),
      breakAfter: part.breakAfter,
      gap: !pieces[0]!.style.dy && !raised && needsAutospace(previous, firstChar) ? AUTOSPACE * pieces[0]!.style.size : 0,
    });
    previous = splitGraphemes(part.text).at(-1);
    raised = Boolean(pieces.at(-1)!.style.dy);
  }
  return atoms;
}

const fontFor = (style: TextStyle, kind: Atom['kind']) => (kind === 'cjk' ? style.eastAsianFont : style.font);

/** Replaces atom `at` with the part that fits in `room` and the rest. Takes at least one character when the line is otherwise empty. */
function splitAtom(atoms: Atom[], at: number, room: number, mustTake: boolean, measure: Measure) {
  const atom = atoms[at]!;
  const chars = atom.pieces.flatMap((p) => splitGraphemes(p.text).map((char): Glyph => ({ char, style: p.style, box: p.box, note: p.note })));
  const width = (from: number, to: number) => regroup(chars.slice(from, to), atom.kind, measure);
  let count = 0;
  while (count < chars.length && totalWidth(width(0, count + 1)) <= room) count += 1;
  if (count === 0 && mustTake) count = 1;
  if (count === chars.length) {
    atom.breakAfter = true;
    return;
  }
  const build = (pieces: Piece[], breakAfter: boolean, gap: number): Atom => ({ kind: atom.kind, pieces, width: totalWidth(pieces), breakAfter, gap });
  atoms.splice(at, 1, build(width(0, count), true, atom.gap), build(width(count, chars.length), atom.breakAfter, 0));
}

const totalWidth = (pieces: readonly Piece[]) => pieces.reduce((sum, p) => sum + p.width, 0);

interface Glyph {
  char: string;
  style: TextStyle;
  box?: MathBox;
  note?: string;
}

function regroup(chars: readonly Glyph[], kind: Atom['kind'], measure: Measure): Piece[] {
  const pieces: Piece[] = [];
  for (const { char, style, box, note } of chars) {
    const last = pieces.at(-1);
    if (last?.style === style && !box && !last.box && last.note === note) last.text += char;
    else pieces.push({ text: char, style, width: 0, box, note });
  }
  for (const p of pieces) p.width = p.box ? p.box.width : measure(p.text, fontFor(p.style, kind)) * p.style.size;
  return pieces;
}

function setLine(atoms: Atom[], { indent, available, align, last }: { indent: number; available: number; align: ParagraphOptions['align']; last: boolean }): Line {
  while (atoms.at(-1)?.kind === 'space') atoms.pop();
  const natural = atoms.reduce((sum, a, i) => sum + a.width + (i ? a.gap : 0), 0);
  const slack = available - natural;

  // Where a justified line may open up: at word spaces, and between Chinese characters.
  let spaces = 0;
  let joints = 0;
  atoms.forEach((atom, i) => {
    if (atom.kind === 'space') spaces += atom.pieces.reduce((n, p) => n + p.text.length, 0);
    else if (isJoint(atom, atoms[i + 1])) joints += 1;
  });
  const shares = spaces + joints * CJK_SHARE;
  const unit = align === 'justify' && !last && slack > 0 && shares > 0 ? slack / shares : 0;
  const wordSpacing = unit;
  const letterSpacing = unit * CJK_SHARE;

  let x = align === 'center' ? indent + slack / 2 : indent;
  const fragments: Fragment[] = [];
  const shapes: Shape[] = [];
  const notes: string[] = [];
  let ascent = 0;
  let descent = 0;
  let open: { fragment: Fragment; style: TextStyle; kind: 'cjk' | 'word' } | null = null;
  atoms.forEach((atom, i) => {
    if (i && atom.gap) {
      x += atom.gap;
      open = null;
    }
    const kind = atom.kind === 'cjk' ? 'cjk' : 'word';
    const stretch = kind === 'cjk' && isJoint(atom, atoms[i + 1]) ? letterSpacing : 0;
    for (const piece of atom.pieces) {
      if (piece.note && !notes.includes(piece.note)) notes.push(piece.note);
      if (piece.box) {
        const { box } = piece;
        for (const f of box.fragments) fragments.push({ ...f, x: f.x + x });
        for (const s of box.shapes) shapes.push({ ...s, x: s.x + x });
        ascent = Math.max(ascent, box.ascent);
        descent = Math.max(descent, box.descent);
        x += box.width;
        open = null;
        continue;
      }
      if (open?.style === piece.style && open.kind === kind) open.fragment.text += piece.text;
      else {
        const { style } = piece;
        const fragment: Fragment = { text: piece.text, font: fontFor(style, atom.kind), size: style.size, x, dy: style.dy ?? 0, letterSpacing: kind === 'cjk' ? letterSpacing : 0, wordSpacing: kind === 'word' ? wordSpacing : 0, ...(style.decoration && { decoration: style.decoration }) };
        fragments.push(fragment);
        open = { fragment, style, kind };
      }
      x += piece.width + (atom.kind === 'space' ? piece.text.length * wordSpacing : 0);
    }
    x += stretch;
    // A word followed by a Chinese character is a joint too, but the gap lies between fragments.
    if (kind === 'word' && isJoint(atom, atoms[i + 1])) x += letterSpacing;
  });
  return { fragments, width: unit ? available + indent : indent + natural, ...(shapes.length && { shapes }), ...((ascent || descent) && { ascent, descent }), ...(notes.length && { notes }) };
}

/** A gap that justification may open: next to an ideograph or its punctuation, unless a space already does the job. */
function isJoint(atom: Atom, next: Atom | undefined): boolean {
  return next !== undefined && atom.kind !== 'space' && next.kind !== 'space' && (atom.kind === 'cjk' || next.kind === 'cjk');
}

export const lineText = (line: Line) => line.fragments.map((f) => f.text).join('');
