// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { escapeTex, parseTex, type MathNode } from '../src/math/tex';
import { article, set, textOf } from './typesetting';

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

  it('survives broken and hostile input', async () => {
    const broken = ['', '{', '}', '^', '_{', '\\', '\\frac', '\\frac{a', '\\left(', '\\begin{matrix} a &', '\\sqrt[', '\\right)', '&', 'a^b^c'];
    const deep = ['{'.repeat(5000), '\\sqrt'.repeat(3000), '\\left('.repeat(3000), '\\begin{matrix}'.repeat(500), 'x^'.repeat(3000)];
    for (const tex of [...broken, ...deep]) expect(parseTex(tex).node).toBeTruthy();
    const { pages, produced } = await set(article([...broken, ...deep].map((tex, i) => ({ id: `f${i}`, type: 'equation', tex: `a${tex}` }))));
    expect(pages.length).toBeGreaterThan(0);
    expect(produced.warnings).toEqual([]);
  });

  it('keeps every character through escaping', () => {
    const text = '50% of {a_b} & c#d $e ~ f^g \\ h';
    expect(read(`\\text{${escapeTex(text)}}`)).toBe(text);
  });

  it('sets fractions, limits and scripts where they belong', async () => {
    const items = async (tex: string) => {
      const { produced } = await set(article([{ id: 'e', type: 'equation', tex }], { title: [] }));
      const at = produced.inspection.regions.find((r) => r.id === 'block:e')!;
      return textOf(produced.run, 0).filter((i) => i.y > at.y - 2 && i.y < at.y + at.height + 2 && i.font.includes('Math'));
    };
    const [a, b] = await items('\\frac{a}{b}');
    expect(b!.y - a!.y).toBeGreaterThan(8);
    expect(Math.abs(b!.x - a!.x)).toBeLessThan(3);
    const sum = await items('\\sum_{i}^{n}');
    const [sign, over, under] = ['∑', '𝑛', '𝑖'].map((c) => sum.find((i) => i.text === c)!);
    // Above and below in a displayed formula.
    expect(over!.y).toBeLessThan(sign!.y - 5);
    expect(under!.y).toBeGreaterThan(sign!.y + 5);
    const [x, two] = await items('x^2');
    expect(two!.size).toBeLessThan(x!.size * 0.8);
    expect(two!.y).toBeLessThan(x!.y);
  });
});
