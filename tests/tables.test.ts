// @vitest-environment node
import { expect, it } from 'vitest';
import { emptyArticle, type BlockOf } from '../src/document/model';
import { decimalSplit, fillTable, readDelimited, transpose } from '../src/document/table';
import { mathmlToTex, toMathml, writeMathml } from '../src/math/mathml';
import { parseTex } from '../src/math/tex';
import { set, words } from './typesetting';

const table: BlockOf<'table'> = { id: 't', type: 'table', caption: [{ text: 'Values' }], columns: [1, 1], headerRows: 1, rows: [[{ content: [] }, { content: [] }]], notes: [] };

it('reads CSV, TSV and clipboard cells without touching a value', () => {
  expect(readDelimited('a,b\r\n"1,5","say ""hi"""\n"two\nlines",\n')).toEqual([['a', 'b'], ['1,5', 'say "hi"'], ['two\nlines', '']]);
  expect(readDelimited('x\ty\n0.050*\t 1 200 ')).toEqual([['x', 'y'], ['0.050*', ' 1 200 ']]);
  expect(readDelimited('a;b\n1,5;2,5')).toEqual([['a', 'b'], ['1,5', '2,5']]);
  expect(readDelimited('')).toEqual([]);
  const filled = fillTable(table, readDelimited('Group,Value,P\nA,12.50,<0.001***\nB,3.1,0.04*'));
  expect(filled.rows.map((r) => r.map((c) => (c.content[0] as { text: string }).text))).toEqual([['Group', 'Value', 'P'], ['A', '12.50', '<0.001***'], ['B', '3.1', '0.04*']]);
  expect(filled.rows[1]!.map((c) => c.align)).toEqual([undefined, 'decimal', 'decimal']);
  const turned = transpose(filled);
  expect([turned.rows.length, turned.columns.length]).toEqual([3, 3]);
  expect(transpose(turned).rows).toEqual(filled.rows);
});
it('finds where a number is aligned', () => {
  expect(['12.5', '1,234.5', '−0.05**', '12 (34.5%)', '1 234 567', 'n/a', '<0.001'].map((s) => decimalSplit(s))).toEqual([2, 5, 2, 2, 9, null, 2]);
});
it('puts decimal points under each other', async () => {
  const body = fillTable(table, [['Name', 'Value'], ['a', '1.25'], ['b', '1234.5'], ['c', '−0.125*'], ['d', '17']]);
  const { text } = await set({ ...emptyArticle('en'), body: [body] });
  const items = text.flat();
  const at = (t: string) => { const i = items.find((x) => x.text === t)!; return { from: i.x, to: i.x + i.width }; };
  const ends = ['1', '1234', '−0', '17'].map((t) => at(t).to);
  for (const end of ends) expect(end).toBeCloseTo(ends[0]!, 1);
  expect(at('.25').from).toBeCloseTo(ends[0]!, 1);
  expect(words(text)).toContain('.125*');
});

it('takes MathML and gives it back', () => {
  const quadratic = '<math xmlns="http://www.w3.org/1998/Math/MathML"><mi>x</mi><mo>=</mo><mfrac><mrow><mo>−</mo><mi>b</mi><mo>±</mo><msqrt><msup><mi>b</mi><mn>2</mn></msup><mo>−</mo><mn>4</mn><mi>a</mi><mi>c</mi></msqrt></mrow><mrow><mn>2</mn><mi>a</mi></mrow></mfrac></math>';
  const { tex, lost } = mathmlToTex(quadratic);
  expect(lost).toEqual([]);
  expect(tex).toBe('x = \\frac{− b ± \\sqrt{b^{2} − 4 a c}}{2 a}');
  expect(parseTex(tex).unknown).toEqual([]);
  // There and back again, nothing changes.
  for (const source of [tex, '\\sum_{i=1}^{n} x_i', '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', '\\hat{x} + \\mathbf{v} \\cdot \\sin \\theta', '\\sqrt[3]{x}', '\\left[ \\frac{1}{2} \\right]', '\\lim_{x \\to 0} f(x)']) {
    const first = writeMathml(toMathml(parseTex(source).node, true));
    const again = mathmlToTex(first);
    expect(again.lost, source).toEqual([]);
    expect(writeMathml(toMathml(parseTex(again.tex).node, true)).replace(/<\/?mrow>/g, '')).toBe(first.replace(/<\/?mrow>/g, '').replace(/𝐯/, '𝐯'));
  }
  expect(mathmlToTex('<math><mlongdiv><mn>3</mn></mlongdiv></math>').lost).toEqual(['mlongdiv']);
});
