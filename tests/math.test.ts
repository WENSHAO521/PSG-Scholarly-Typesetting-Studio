import { describe, expect, it } from 'vitest';
import { setMath, type MathStyle } from '../src/layout/math';
import { escapeTex, parseTex, type MathNode } from '../src/math/tex';
import { measure } from './helpers';

const font = { families: ['Test'], weight: 400, italic: false } as const;
const style: MathStyle = { math: font, text: font, size: 10, display: true };
const set = (tex: string, display = true) => setMath(tex, { ...style, display }, measure);
const shown = (node: MathNode): string => {
  switch (node.kind) {
    case 'row':
      return node.items.map(shown).join('');
    case 'symbol':
      return node.text;
    case 'space':
      return '';
    case 'fraction':
      return `(${shown(node.top)}/${shown(node.bottom)})`;
    case 'root':
      return `√${node.index ? `[${shown(node.index)}]` : ''}(${shown(node.body)})`;
    case 'scripts':
      return `${shown(node.base)}${node.sub ? `_(${shown(node.sub)})` : ''}${node.sup ? `^(${shown(node.sup)})` : ''}`;
    case 'stack':
      return `${shown(node.base)}|${node.under ? shown(node.under) : ''}|${node.over ? shown(node.over) : ''}`;
    case 'fence':
      return `${node.open}${shown(node.body)}${node.close}`;
    case 'accent':
      return `${node.accent}(${shown(node.body)})`;
    case 'matrix':
      return node.rows.map((r) => r.map(shown).join('&')).join(';');
  }
};
const read = (tex: string) => shown(parseTex(tex).node);

describe('formulas', () => {
  it('reads the supported notation', () => {
    expect(read('E = mc^2')).toBe('E=mc^(2)');
    expect(read('\\frac{a+b}{2\\pi} x_{i}^{2}')).toBe('(a+b/2π)x_(i)^(2)');
    expect(read('\\sqrt[3]{x} + \\sqrt y')).toBe('√[3](x)+√(y)');
    expect(read('\\sum_{i=1}^{n} \\left( x_i \\right)')).toBe('∑_(i=1)^(n)(x_(i))');
    expect(read('\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}')).toBe('(a&b;c&d)');
    expect(read('\\begin{cases} 1 & x > 0 \\\\ 0 & \\text{otherwise} \\end{cases}')).toBe('{1&x>0;0&otherwise');
    expect(read("f'(x) = \\hat{y} 𝑥 中")).toBe("f^(′)(x)=^(y)𝑥中");
    expect(read('\\overbrace{a+b}^{n} \\underset{x}{\\max}')).toBe('a+b||nmax|x|');
  });

  it('shows what it cannot read and reports it', () => {
    const parsed = parseTex('a \\mystery{b}');
    expect(shown(parsed.node)).toBe('a\\mysteryb');
    expect(parsed.unknown).toEqual(['\\mystery']);
  });

  it('survives broken and hostile input', () => {
    for (const tex of ['', '{', '}', '^', '_{', '\\', '\\frac', '\\frac{a', '\\left(', '\\begin{matrix} a &', '\\sqrt[', '\\right)', '&', 'a^b^c', '{'.repeat(5000), '\\sqrt'.repeat(3000), '\\left('.repeat(3000), '\\begin{matrix}'.repeat(500), 'x^'.repeat(3000)]) {
      const box = set(tex);
      expect(Number.isFinite(box.width + box.ascent + box.descent)).toBe(true);
    }
  });

  it('keeps every character through escaping', () => {
    const text = '50% of {a_b} & c#d $e ~ f^g \\ h';
    expect(read(`\\text{${escapeTex(text)}}`)).toBe(text);
  });

  it('sets fractions, limits and scripts where they belong', () => {
    const fraction = set('\\frac{a}{b}');
    const [a, b] = fraction.fragments;
    expect(a!.dy).toBeLessThan(-2);
    expect(b!.dy).toBeGreaterThan(2);
    expect(fraction.shapes).toHaveLength(1);
    const displayed = set('\\sum_{i}^{n}').fragments;
    const inline = set('\\sum_{i}^{n}', false).fragments;
    // Above and below in a displayed formula, beside the sign within a line.
    expect(displayed[1]!.x).toBeLessThan(displayed[0]!.size * 0.5);
    expect(inline[1]!.x).toBeGreaterThan(inline[0]!.size * 0.4);
    const power = set('x^2').fragments;
    expect(power[1]!.size).toBe(7);
    expect(power[1]!.dy).toBeLessThan(0);
  });

  it('draws tall delimiters and leaves short ones to the font', () => {
    expect(set('(a)').shapes).toHaveLength(0);
    expect(set('\\left(\\frac{a}{b}\\right)').shapes.filter((s) => s.type === 'path')).toHaveLength(2);
  });
});
