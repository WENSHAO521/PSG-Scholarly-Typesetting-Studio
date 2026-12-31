import { BINARY, INTEGRALS, LARGE_OPERATORS, PUNCTUATION, RELATIONS, type Variant } from '../math/symbols';
import { parseTex, takesLimits, type MathNode } from '../math/tex';
import type { Measure } from './measure';
import type { Font, Fragment, Shape } from './model';

/**
 * Sets a formula as positioned text, rules and curves, like everything else on the page. The proportions follow
 * common TeX practice, simplified: every glyph is given a nominal height, because layout only knows widths.
 */

export interface MathBox {
  width: number;
  /** Extent above and below the baseline. */
  ascent: number;
  descent: number;
  fragments: Fragment[];
  shapes: Shape[];
}

export interface MathStyle {
  /** The mathematical font, and the text font for words inside formulas. */
  math: Font;
  text: Font;
  size: number;
  display: boolean;
}

/** Height of the line that fraction bars and minus signs sit on. */
const AXIS = 0.26;
const RULE = 0.055;
const SCRIPT = 0.7;
const MIN_SIZE = 0.5;

export function setMath(tex: string, style: MathStyle, measure: Measure): MathBox {
  return new Setter(style, measure).set(parseTex(tex).node, style.size, style.display);
}

class Setter {
  constructor(
    private readonly style: MathStyle,
    private readonly measure: Measure,
  ) {}

  set(node: MathNode, size: number, display: boolean): MathBox {
    switch (node.kind) {
      case 'row':
        return this.row(node.items, size, display);
      case 'space':
        return { ...empty(), width: node.width * size };
      case 'symbol':
        return this.symbol(node.text, node.variant, size, display);
      case 'fraction':
        return this.fraction(node, size, display);
      case 'root':
        return this.root(node, size, display);
      case 'scripts':
        return this.scripts(node, size, display);
      case 'stack':
        return this.stack(node, size, display);
      case 'fence':
        return this.fence(node, size, display);
      case 'accent':
        return this.accent(node, size, display);
      case 'matrix':
        return this.matrix(node, size, display);
    }
  }

  private row(items: readonly MathNode[], size: number, display: boolean): MathBox {
    const out = empty();
    out.ascent = out.descent = 0;
    items.forEach((item, i) => {
      const box = this.set(item, size, display);
      const [before, after] = this.gaps(item, items[i - 1], items[i + 1], size);
      place(out, box, out.width + before, 0);
      out.width += before + box.width + after;
    });
    return items.length ? out : { ...out, ascent: size * 0.5 };
  }

  /** Space around operators. A sign at the start, or after another operator, belongs to what follows it. */
  private gaps(node: MathNode, before: MathNode | undefined, after: MathNode | undefined, size: number): [number, number] {
    const text = coreText(node);
    if (!text || size < this.style.size * 0.9) return [0, 0];
    if (RELATIONS.has(text)) return [before ? 0.25 * size : 0, after ? 0.25 * size : 0];
    if (BINARY.has(text)) {
      const left = before && coreText(before);
      const unary = !before || (left !== undefined && (RELATIONS.has(left) || BINARY.has(left) || '([{,'.includes(left)));
      return unary || !after || text === '/' ? [0, 0] : [0.2 * size, 0.2 * size];
    }
    if (PUNCTUATION.has(text)) return [0, 0.17 * size];
    if (LARGE_OPERATORS.has(text)) return [before ? 0.12 * size : 0, 0.14 * size];
    if (core(node).kind === 'symbol' && (core(node) as { variant?: Variant }).variant === 'operatorname') return [before && !'([{'.includes(coreText(before) ?? ' ') ? 0.15 * size : 0, after && !'(['.includes(coreText(after) ?? ' ') && after.kind !== 'fence' ? 0.15 * size : 0];
    return [0, 0];
  }

  private symbol(text: string, variant: Variant | undefined, size: number, display: boolean): MathBox {
    if (LARGE_OPERATORS.has(text)) {
      const large = size * (display ? (INTEGRALS.has(text) ? 1.9 : 1.55) : INTEGRALS.has(text) ? 1.25 : 1.1);
      // Centred on the axis; the glyph itself reaches from about -0.2 to 0.75 of its size.
      return this.glyphs(text, this.style.math, large, AXIS * large - AXIS * size, 0.76, 0.22);
    }
    const words = variant === 'text' || /[\p{Script=Han}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text);
    if (words) return this.glyphs(text, this.style.text, size, 0, 0.74, 0.22);
    const shown = variant === 'operatorname' ? text : Array.from(text, (c) => alphabet(c, variant)).join('');
    const deep = /[gjpqyβγζημξρφχψϕϱ,;()[\]{}|∣‖∫]/.test(text);
    const tall = /[^acegmnopqrsuvwxyzαγεηικμνοπρστυχωϵϖ+\-−=<>.,⋅∼≈…⋯]/.test(text);
    return this.glyphs(shown, this.style.math, size, 0, tall ? 0.72 : 0.5, deep ? 0.22 : 0.02);
  }

  private glyphs(text: string, font: Font, size: number, dy: number, ascent: number, descent: number): MathBox {
    return { width: this.measure(text, font) * size, ascent: ascent * size - dy, descent: descent * size + dy, fragments: [{ text, font, size, x: 0, dy, letterSpacing: 0, wordSpacing: 0 }], shapes: [] };
  }

  private script(size: number) {
    return Math.max(size * SCRIPT, this.style.size * MIN_SIZE);
  }

  private fraction({ top, bottom, line }: Extract<MathNode, { kind: 'fraction' }>, size: number, display: boolean): MathBox {
    const inner = display ? size : this.script(size);
    const [a, b] = [this.set(top, inner, false), this.set(bottom, inner, false)];
    const pad = size * 0.1;
    const width = Math.max(a.width, b.width) + 2 * pad;
    const gap = size * (display ? 0.16 : 0.1);
    const axis = -AXIS * size;
    const out = { ...empty(), width };
    place(out, a, (width - a.width) / 2, axis - gap - a.descent);
    place(out, b, (width - b.width) / 2, axis + gap + b.ascent);
    if (line) out.shapes.push({ type: 'rule', x: pad / 2, y: axis - (RULE * size) / 2, width: width - pad, height: RULE * size });
    return out;
  }

  private root({ body, index }: Extract<MathNode, { kind: 'root' }>, size: number, display: boolean): MathBox {
    const inner = this.set(body, size, display);
    const small = index && this.set(index, this.style.size * MIN_SIZE, false);
    const top = Math.max(inner.ascent, size * 0.6) + size * 0.14;
    const low = Math.max(inner.descent, size * 0.05) + size * 0.02;
    const sign = size * 0.55;
    const start = small ? Math.max(0, small.width - sign * 0.45) : 0;
    const out = { ...empty(), width: start + sign + inner.width + size * 0.06, ascent: top + size * 0.05, descent: low };
    const height = top + low;
    out.shapes.push({ type: 'path', x: start, y: -top, width: RULE * size, d: `M0 ${n(height * 0.62)}L${n(sign * 0.22)} ${n(height * 0.55)}L${n(sign * 0.5)} ${n(height)}L${n(sign)} 0L${n(sign + inner.width + size * 0.06)} 0` });
    if (small) place(out, small, start + sign * 0.4 - small.width, -top + height * 0.5 - small.descent);
    place(out, inner, start + sign, 0);
    return out;
  }

  private scripts(node: Extract<MathNode, { kind: 'scripts' }>, size: number, display: boolean): MathBox {
    const base = this.set(node.base, size, display);
    const small = this.script(size);
    const sub = node.sub && this.set(node.sub, small, false);
    const sup = node.sup && this.set(node.sup, small, false);
    const text = coreText(node.base);
    const large = text !== undefined && LARGE_OPERATORS.has(text);
    if (node.limits ?? (display && ((large && !INTEGRALS.has(text)) || takesLimits(node.base)))) return this.above(base, sup, sub, size);
    const out = { ...empty(), width: base.width };
    place(out, base, 0, 0);
    // Tall bases carry their scripts at their own corners.
    const up = Math.max(size * 0.36, base.ascent - small * 0.45);
    const down = Math.max(size * 0.2, base.descent - small * 0.05);
    const clear = sub && sup ? Math.max(0, sup.descent - up + (sub.ascent - down) + size * 0.08) : 0;
    const x = base.width + size * 0.04;
    if (sup) place(out, sup, x, -up - clear / 2);
    if (sub) place(out, sub, x - (large ? size * 0.3 : 0), down + clear / 2);
    out.width = x + Math.max(sup?.width ?? 0, (sub?.width ?? 0) - (sub && large ? size * 0.3 : 0)) + size * 0.03;
    return out;
  }

  private above(base: MathBox, over: MathBox | undefined, under: MathBox | undefined, size: number): MathBox {
    const width = Math.max(base.width, over?.width ?? 0, under?.width ?? 0);
    const out = { ...empty(), width };
    const gap = size * 0.12;
    place(out, base, (width - base.width) / 2, 0);
    if (over) place(out, over, (width - over.width) / 2, -base.ascent - gap - over.descent);
    if (under) place(out, under, (width - under.width) / 2, base.descent + gap + under.ascent);
    return out;
  }

  private stack({ base, over, under, brace }: Extract<MathNode, { kind: 'stack' }>, size: number, display: boolean): MathBox {
    let box = this.set(base, size, display);
    if (brace) {
      const height = size * 0.22;
      const braced = { ...empty(), width: box.width };
      place(braced, box, 0, 0);
      const y = brace === 'over' ? -box.ascent - size * 0.08 - height : box.descent + size * 0.08;
      const [edge, middle] = brace === 'over' ? [height, 0] : [0, height];
      const half = height / 2;
      const w = box.width;
      const r = Math.min(half, w / 8);
      braced.shapes.push({ type: 'path', x: 0, y, width: RULE * size, d: `M0 ${n(edge)}Q0 ${n(half)} ${n(r)} ${n(half)}L${n(w / 2 - r)} ${n(half)}Q${n(w / 2)} ${n(half)} ${n(w / 2)} ${n(middle)}Q${n(w / 2)} ${n(half)} ${n(w / 2 + r)} ${n(half)}L${n(w - r)} ${n(half)}Q${n(w)} ${n(half)} ${n(w)} ${n(edge)}` });
      if (brace === 'over') braced.ascent = Math.max(braced.ascent, -y);
      else braced.descent = Math.max(braced.descent, y + height);
      box = braced;
    }
    const small = this.script(size);
    return this.above(box, over && this.set(over, small, false), under && this.set(under, small, false), size);
  }

  private fence({ open, close, body }: Extract<MathNode, { kind: 'fence' }>, size: number, display: boolean): MathBox {
    const inner = this.set(body, size, display);
    const axis = -AXIS * size;
    const half = Math.max(inner.ascent + axis, inner.descent - axis) + size * 0.04;
    const out = empty();
    out.ascent = out.descent = 0;
    const left = this.delimiter(open, half, size);
    const right = this.delimiter(close, half, size);
    place(out, left, 0, 0);
    place(out, inner, left.width, 0);
    place(out, right, left.width + inner.width, 0);
    out.width = left.width + inner.width + right.width;
    return out;
  }

  /** Drawn as a curve when the content is taller than the character. */
  private delimiter(char: string, half: number, size: number): MathBox {
    if (!char) return { ...empty(), width: size * 0.06 };
    if (half <= size * 0.52) return this.glyphs(char, this.style.math, size, 0, 0.74, 0.24);
    const height = 2 * half;
    const width = size * ('|‖'.includes(char) ? 0.28 : 0.38);
    const curve = DELIMITERS[char]?.(size * 0.24, height);
    if (!curve) return this.glyphs(char, this.style.math, size, 0, 0.74, 0.24);
    const y = -AXIS * size - half;
    return { width, ascent: -y, descent: y + height, fragments: [], shapes: [{ type: 'path', x: (width - size * 0.24) / 2, y, width: RULE * size, d: curve }] };
  }

  private accent({ accent, body }: Extract<MathNode, { kind: 'accent' }>, size: number, display: boolean): MathBox {
    const inner = this.set(body, size, display);
    const out = { ...empty(), width: inner.width };
    place(out, inner, 0, 0);
    const line = RULE * size;
    const w = inner.width;
    if (accent === '_') {
      const y = inner.descent + size * 0.08;
      out.shapes.push({ type: 'rule', x: 0, y, width: w, height: line });
      out.descent = y + line;
      return out;
    }
    const y = -inner.ascent - size * 0.1;
    const middle = w / 2;
    const span = Math.min(w, size * 0.5) / 2;
    const rise = size * 0.12;
    const path = (d: string) => out.shapes.push({ type: 'path', x: middle, y: y - rise, width: line, d });
    const dot = (x: number) => out.shapes.push({ type: 'rule', x: middle + x - line, y: y - line * 2, width: line * 2, height: line * 2 });
    if (accent === '¯') out.shapes.push({ type: 'rule', x: 0, y: y - line, width: w, height: line });
    else if (accent === '^') path(`M${n(-span)} ${n(rise)}L0 0L${n(span)} ${n(rise)}`);
    else if (accent === 'ˇ') path(`M${n(-span)} 0L0 ${n(rise)}L${n(span)} 0`);
    else if (accent === '˘') path(`M${n(-span)} 0Q0 ${n(rise * 2)} ${n(span)} 0`);
    else if (accent === '~') path(`M${n(-span)} ${n(rise)}Q${n(-span / 2)} ${n(-rise * 0.4)} 0 ${n(rise / 2)}Q${n(span / 2)} ${n(rise * 1.4)} ${n(span)} 0`);
    else if (accent === '→') {
      const half = Math.max(w, size * 0.4) / 2;
      path(`M${n(-half)} ${n(rise / 2)}L${n(half)} ${n(rise / 2)}M${n(half - rise)} 0L${n(half)} ${n(rise / 2)}L${n(half - rise)} ${n(rise)}`);
    } else if (accent === '˙') dot(0);
    else {
      dot(-size * 0.12);
      dot(size * 0.12);
    }
    out.ascent = -y + rise + line;
    return out;
  }

  private matrix({ rows, align }: Extract<MathNode, { kind: 'matrix' }>, size: number, display: boolean): MathBox {
    const inner = align === 'aligned' ? size : size * 0.95;
    const boxes = rows.map((row) => row.map((cell) => this.set(cell, inner, align === 'aligned' && display)));
    const columns = Math.max(...boxes.map((row) => row.length));
    const widths = Array.from({ length: columns }, (_, i) => Math.max(0, ...boxes.map((row) => row[i]?.width ?? 0)));
    const gap = align === 'aligned' ? size * 0.1 : size * 0.9;
    const heights = boxes.map((row) => ({ up: Math.max(size * 0.7, ...row.map((b) => b.ascent)), down: Math.max(size * 0.22, ...row.map((b) => b.descent)) }));
    const leading = size * 0.32;
    const total = heights.reduce((sum, h) => sum + h.up + h.down, 0) + leading * (rows.length - 1);
    const out = { ...empty(), width: widths.reduce((a, b) => a + b, 0) + gap * (columns - 1) };
    let y = -AXIS * size - total / 2;
    boxes.forEach((row, r) => {
      const { up, down } = heights[r]!;
      let x = 0;
      row.forEach((box, c) => {
        const free = widths[c]! - box.width;
        // Aligned formulas alternate: the left side of a relation ends where the right side begins.
        place(out, box, x + (align === 'center' ? free / 2 : align === 'aligned' && c % 2 === 0 ? free : 0), y + up);
        x += widths[c]! + gap;
      });
      y += up + down + leading;
    });
    out.ascent = Math.max(out.ascent, AXIS * size + total / 2);
    out.descent = Math.max(out.descent, total / 2 - AXIS * size);
    return out;
  }
}

const empty = (): MathBox => ({ width: 0, ascent: 0, descent: 0, fragments: [], shapes: [] });
const n = (value: number) => String(Math.round(value * 100) / 100);

/** Adds `box` to `target` at an offset, `y` downwards. */
function place(target: MathBox, box: MathBox, x: number, y: number) {
  for (const f of box.fragments) target.fragments.push({ ...f, x: f.x + x, dy: f.dy + y });
  for (const s of box.shapes) target.shapes.push({ ...s, x: s.x + x, y: s.y + y });
  target.ascent = Math.max(target.ascent, box.ascent - y);
  target.descent = Math.max(target.descent, box.descent + y);
}

const core = (node: MathNode): MathNode => (node.kind === 'scripts' || (node.kind === 'stack' && !node.brace) ? core(node.base) : node);
function coreText(node: MathNode): string | undefined {
  const inner = core(node);
  return inner.kind === 'symbol' && inner.variant !== 'text' ? inner.text : undefined;
}

/** Curves for tall delimiters, in a box `w` wide and `h` high. */
const DELIMITERS: Record<string, (w: number, h: number) => string> = {
  '(': (w, h) => `M${n(w)} 0C${n(w * 0.05)} ${n(h * 0.28)} ${n(w * 0.05)} ${n(h * 0.72)} ${n(w)} ${n(h)}`,
  ')': (w, h) => `M0 0C${n(w * 0.95)} ${n(h * 0.28)} ${n(w * 0.95)} ${n(h * 0.72)} 0 ${n(h)}`,
  '[': (w, h) => `M${n(w)} 0L${n(w * 0.25)} 0L${n(w * 0.25)} ${n(h)}L${n(w)} ${n(h)}`,
  ']': (w, h) => `M0 0L${n(w * 0.75)} 0L${n(w * 0.75)} ${n(h)}L0 ${n(h)}`,
  '{': (w, h) => `M${n(w)} 0Q${n(w / 2)} 0 ${n(w / 2)} ${n(w)}L${n(w / 2)} ${n(h / 2 - w)}Q${n(w / 2)} ${n(h / 2)} 0 ${n(h / 2)}Q${n(w / 2)} ${n(h / 2)} ${n(w / 2)} ${n(h / 2 + w)}L${n(w / 2)} ${n(h - w)}Q${n(w / 2)} ${n(h)} ${n(w)} ${n(h)}`,
  '}': (w, h) => `M0 0Q${n(w / 2)} 0 ${n(w / 2)} ${n(w)}L${n(w / 2)} ${n(h / 2 - w)}Q${n(w / 2)} ${n(h / 2)} ${n(w)} ${n(h / 2)}Q${n(w / 2)} ${n(h / 2)} ${n(w / 2)} ${n(h / 2 + w)}L${n(w / 2)} ${n(h - w)}Q${n(w / 2)} ${n(h)} 0 ${n(h)}`,
  '|': (w, h) => `M${n(w / 2)} 0L${n(w / 2)} ${n(h)}`,
  '‖': (w, h) => `M${n(w * 0.25)} 0L${n(w * 0.25)} ${n(h)}M${n(w * 0.75)} 0L${n(w * 0.75)} ${n(h)}`,
  '⌊': (w, h) => `M${n(w * 0.25)} 0L${n(w * 0.25)} ${n(h)}L${n(w)} ${n(h)}`,
  '⌋': (w, h) => `M${n(w * 0.75)} 0L${n(w * 0.75)} ${n(h)}L0 ${n(h)}`,
  '⌈': (w, h) => `M${n(w)} 0L${n(w * 0.25)} 0L${n(w * 0.25)} ${n(h)}`,
  '⌉': (w, h) => `M0 0L${n(w * 0.75)} 0L${n(w * 0.75)} ${n(h)}`,
  '⟨': (w, h) => `M${n(w)} 0L${n(w * 0.1)} ${n(h / 2)}L${n(w)} ${n(h)}`,
  '⟩': (w, h) => `M0 0L${n(w * 0.9)} ${n(h / 2)}L0 ${n(h)}`,
};

/** Unicode's mathematical alphabets: where each starts, and letters encoded elsewhere. */
const HOLES: Record<string, string> = { '\u{1d455}': 'ℎ', '\u{1d49d}': 'ℬ', '\u{1d4a0}': 'ℰ', '\u{1d4a1}': 'ℱ', '\u{1d4a3}': 'ℋ', '\u{1d4a4}': 'ℐ', '\u{1d4a7}': 'ℒ', '\u{1d4a8}': 'ℳ', '\u{1d4ad}': 'ℛ', '\u{1d4ba}': 'ℯ', '\u{1d4bc}': 'ℊ', '\u{1d4c4}': 'ℴ', '\u{1d506}': 'ℭ', '\u{1d50b}': 'ℌ', '\u{1d50c}': 'ℑ', '\u{1d515}': 'ℜ', '\u{1d51d}': 'ℨ', '\u{1d53a}': 'ℂ', '\u{1d53f}': 'ℍ', '\u{1d545}': 'ℕ', '\u{1d547}': 'ℙ', '\u{1d548}': 'ℚ', '\u{1d549}': 'ℝ', '\u{1d551}': 'ℤ' };
const LATIN: Partial<Record<Variant | 'italic', number>> = { italic: 0x1d434, mathit: 0x1d434, mathbf: 0x1d400, boldsymbol: 0x1d468, mathcal: 0x1d49c, mathfrak: 0x1d504, mathbb: 0x1d538, mathsf: 0x1d5a0, mathtt: 0x1d670 };
const GREEK: Partial<Record<Variant | 'italic', number>> = { italic: 0x1d6e2, mathit: 0x1d6e2, mathbf: 0x1d6a8, boldsymbol: 0x1d71c };
const DIGITS: Partial<Record<Variant | 'italic', number>> = { mathbf: 0x1d7ce, boldsymbol: 0x1d7ce, mathbb: 0x1d7d8, mathsf: 0x1d7e2, mathtt: 0x1d7f6 };

function alphabet(char: string, variant: Variant | undefined): string {
  const code = char.codePointAt(0)!;
  const shift = (start: number | undefined, offset: number) => {
    if (start === undefined) return char;
    const letter = String.fromCodePoint(start + offset);
    return HOLES[letter] ?? letter;
  };
  const style = variant ?? 'italic';
  if (/[A-Z]/.test(char)) return shift(LATIN[style], code - 65);
  if (/[a-z]/.test(char)) return shift(LATIN[style], code - 97 + 26);
  if (/\d/.test(char)) return shift(DIGITS[style], code - 48);
  // Capital Greek stays upright unless asked for, as in most journals.
  if (code >= 0x391 && code <= 0x3a9) return variant ? shift(GREEK[style], code - 0x391) : char;
  if (code >= 0x3b1 && code <= 0x3c9) return shift(GREEK[style], code - 0x3b1 + 26);
  return char;
}
