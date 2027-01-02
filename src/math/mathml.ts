import { child, elementsOf, parseXml, textOf, type XmlElement } from '../docx/xml';
import { FUNCTIONS, LIMIT_FUNCTIONS } from './symbols';
import { escapeTex, type MathNode } from './tex';

/** MathML in and out: from other programs into the TeX subset the article keeps, and from there for the screen and for web pages. */

const ACCENTS: Record<string, string> = { '^': 'hat', '\u0302': 'hat', '~': 'tilde', '˜': 'tilde', '\u0303': 'tilde', '¯': 'bar', '‾': 'overline', '\u0304': 'bar', '\u0305': 'overline', '˙': 'dot', '\u0307': 'dot', '¨': 'ddot', '\u0308': 'ddot', ˇ: 'check', '˘': 'breve', '→': 'vec', '\u20d7': 'vec' };
const FENCE: Record<string, string> = { '{': '\\{', '}': '\\}', '‖': '\\|', '∥': '\\|', '': '.' };
const VARIANT: Record<string, string> = { bold: 'mathbf', italic: 'mathit', 'bold-italic': 'boldsymbol', 'double-struck': 'mathbb', script: 'mathcal', fraktur: 'mathfrak', 'sans-serif': 'mathsf', monospace: 'mathtt' };
/** Invisible multiplication, function application and the like say nothing on paper. */
const INVISIBLE = /[\u2061-\u2064]/g;

/** `lost` names elements without a counterpart. Then the formula is not taken, because it could mean something else. */
export function mathmlToTex(source: string): { tex: string; lost: string[] } {
  const lost = new Set<string>();
  const nameOf = (node: XmlElement) => node.name.replace(/^.*:/, '');
  const all = (nodes: readonly XmlElement[]) => nodes.map(convert).filter(Boolean).join(' ');
  const inside = (node: XmlElement | undefined) => all(elementsOf(node));
  const group = (node: XmlElement | undefined) => `{${node ? convert(node) : ''}}`;
  const isText = (node: XmlElement | undefined, text: RegExp) => !!node && nameOf(node) === 'mo' && text.test(textOf(node).trim());

  function row(nodes: readonly XmlElement[]): string {
    const first = nodes[0];
    const last = nodes.at(-1);
    // Brackets around a whole row grow with it.
    if (nodes.length > 2 && isText(first, /^[([{|‖⌊⌈⟨]$/) && isText(last, /^[)\]}|‖⌋⌉⟩]$/)) {
      const [open, close] = [textOf(first!).trim(), textOf(last!).trim()];
      return `\\left${FENCE[open] ?? open} ${all(nodes.slice(1, -1))} \\right${FENCE[close] ?? close}`;
    }
    return all(nodes);
  }

  function convert(node: XmlElement): string {
    const name = nameOf(node);
    const kids = elementsOf(node);
    const words = textOf(node).replace(INVISIBLE, '').trim();
    switch (name) {
      case 'math':
      case 'mrow':
      case 'mstyle':
      case 'mpadded':
      case 'mtd':
        return row(kids);
      case 'semantics':
        return kids[0] ? convert(kids[0]) : '';
      case 'mi': {
        if (!words) return '';
        if (FUNCTIONS.has(words)) return `\\${words}`;
        const variant = VARIANT[node.attrs.mathvariant ?? ''];
        if (variant) return `\\${variant}{${escapeTex(words)}}`;
        if (node.attrs.mathvariant === 'normal' || [...words].length > 1) return `\\${[...words].length > 1 ? 'operatorname' : 'mathrm'}{${escapeTex(words)}}`;
        return escapeTex(words);
      }
      case 'mn': {
        const variant = VARIANT[node.attrs.mathvariant ?? ''];
        return variant ? `\\${variant}{${escapeTex(words)}}` : escapeTex(words);
      }
      case 'mo':
        return FUNCTIONS.has(words) ? `\\${words}` : /^[a-z]{2,}$/i.test(words) ? `\\operatorname{${words}}` : escapeTex(words);
      case 'mtext':
      case 'ms':
        return textOf(node).trim() ? `\\text{${escapeTex(textOf(node))}}` : '\\,';
      case 'mspace':
        return '\\,';
      case 'mfrac':
        if (/^0(?:\D|$)/.test(node.attrs.linethickness ?? '')) return `\\begin{matrix} ${group(kids[0])} \\\\ ${group(kids[1])} \\end{matrix}`;
        return `\\frac${group(kids[0])}${group(kids[1])}`;
      case 'msqrt':
        return `\\sqrt{${row(kids)}}`;
      case 'mroot':
        return `\\sqrt[${kids[1] ? convert(kids[1]) : ''}]${group(kids[0])}`;
      case 'msub':
        return `${base(kids[0])}_${group(kids[1])}`;
      case 'msup':
        return `${base(kids[0])}^${group(kids[1])}`;
      case 'msubsup':
        return `${base(kids[0])}_${group(kids[1])}^${group(kids[2])}`;
      case 'munder':
      case 'mover': {
        const mark = kids[1] && textOf(kids[1]).trim();
        if (name === 'mover' && mark && mark in ACCENTS) return `\\${ACCENTS[mark]}${group(kids[0])}`;
        if (name === 'munder' && mark && /^(?:_|\u0332)$/.test(mark)) return `\\underline${group(kids[0])}`;
        if (mark === '⏞' || mark === '⏟') return `\\${mark === '⏞' ? 'over' : 'under'}brace${group(kids[0])}`;
        if (operator(kids[0])) return `${base(kids[0])}\\limits${name === 'munder' ? '_' : '^'}${group(kids[1])}`;
        return `\\${name === 'munder' ? 'under' : 'over'}set${group(kids[1])}${group(kids[0])}`;
      }
      case 'munderover':
        return operator(kids[0]) ? `${base(kids[0])}\\limits_${group(kids[1])}^${group(kids[2])}` : `\\overset${group(kids[2])}{\\underset${group(kids[1])}${group(kids[0])}}`;
      case 'mfenced': {
        const [open, close] = [node.attrs.open ?? '(', node.attrs.close ?? ')'];
        const marks = [...(node.attrs.separators ?? ',').replace(/\s/g, '')];
        return `\\left${FENCE[open] ?? open} ${kids.map((k, i) => `${i && marks.length ? `${marks[Math.min(i - 1, marks.length - 1)]} ` : ''}${convert(k)}`).join(' ')} \\right${FENCE[close] ?? close}`;
      }
      case 'mtable':
        return `\\begin{${/\b(?:left|right)\b/.test(node.attrs.columnalign ?? '') ? 'aligned' : 'matrix'}} ${kids.map((r) => elementsOf(r).map((c) => convert(c)).join(' & ')).join(' \\\\ ')} \\end{${/\b(?:left|right)\b/.test(node.attrs.columnalign ?? '') ? 'aligned' : 'matrix'}}`;
      case 'none':
      case 'mprescripts':
        return '';
      default:
        lost.add(name);
        return inside(node);
    }
  }
  const operator = (node: XmlElement | undefined) => !!node && ['mo', 'mi'].includes(nameOf(node)) && (/^[∑∏∐∫∬∭∮⋃⋂⨁⨂⋁⋀]$/.test(textOf(node).trim()) || LIMIT_FUNCTIONS.has(textOf(node).trim()));
  const base = (node: XmlElement | undefined) => (node && ['mi', 'mn', 'mo'].includes(nameOf(node)) ? convert(node) : group(node));

  const root = parseXml(source.trim().replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);)\w+;/gi, (e) => { lost.add(e); return ''; }));
  const math = nameOf(root) === 'math' ? root : child(root, 'math');
  if (!math) return { tex: '', lost: ['math'] };
  return { tex: convert(math).replace(/ +/g, ' ').trim(), lost: [...lost] };
}

/** An element of MathML Core, which browsers draw themselves. */
export interface MathElement {
  name: string;
  attrs?: Record<string, string>;
  children: (MathElement | string)[];
}
const el = (name: string, children: (MathElement | string)[], attrs?: Record<string, string>): MathElement => ({ name, children, ...(attrs ? { attrs } : {}) });

/** Bold, script and other letters have characters of their own in Unicode; MathML Core knows no other way. */
const PLANES: Record<string, { upper: number; lower: number; digit?: number; holes?: Record<string, string> }> = {
  mathbf: { upper: 0x1d400, lower: 0x1d41a, digit: 0x1d7ce },
  boldsymbol: { upper: 0x1d468, lower: 0x1d482, digit: 0x1d7ce },
  mathbb: { upper: 0x1d538, lower: 0x1d552, digit: 0x1d7d8, holes: { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' } },
  mathcal: { upper: 0x1d49c, lower: 0x1d4b6, holes: { B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ', e: 'ℯ', g: 'ℊ', o: 'ℴ' } },
  mathfrak: { upper: 0x1d504, lower: 0x1d51e, holes: { C: 'ℭ', H: 'ℌ', I: 'ℑ', R: 'ℜ', Z: 'ℨ' } },
  mathsf: { upper: 0x1d5a0, lower: 0x1d5ba, digit: 0x1d7e2 },
  mathtt: { upper: 0x1d670, lower: 0x1d68a, digit: 0x1d7f6 },
};
function inPlane(text: string, variant: string): string {
  const plane = PLANES[variant];
  if (!plane) return text;
  return [...text].map((c) => {
    if (plane.holes?.[c]) return plane.holes[c];
    const code = c.charCodeAt(0);
    if (c >= 'A' && c <= 'Z') return String.fromCodePoint(plane.upper + code - 65);
    if (c >= 'a' && c <= 'z') return String.fromCodePoint(plane.lower + code - 97);
    return plane.digit && c >= '0' && c <= '9' ? String.fromCodePoint(plane.digit + code - 48) : c;
  }).join('');
}

export function toMathml(node: MathNode, display = false): MathElement {
  const walk = (n: MathNode): MathElement => {
    switch (n.kind) {
      case 'row':
        return el('mrow', n.items.map(walk));
      case 'symbol': {
        if (n.variant === 'text') return el('mtext', [n.text]);
        if (n.variant === 'operatorname') return el('mi', [n.text], { mathvariant: 'normal' });
        const text = n.variant ? inPlane(n.text, n.variant) : n.text;
        if (/^[\d.]+$/.test(n.text)) return el('mn', [text]);
        if (/^\p{L}/u.test(n.text) || n.text === '∞' || n.text === '∅') return el('mi', [text], n.variant === 'mathrm' ? { mathvariant: 'normal' } : undefined);
        return el('mo', [text]);
      }
      case 'space':
        return el('mspace', [], { width: `${n.width}em` });
      case 'fraction':
        return el('mfrac', [walk(n.top), walk(n.bottom)], n.line ? undefined : { linethickness: '0' });
      case 'root':
        return n.index ? el('mroot', [walk(n.body), walk(n.index)]) : el('msqrt', [walk(n.body)]);
      case 'scripts': {
        const above = n.limits ?? (display && n.base.kind === 'symbol' && (/^[∑∏∐⋃⋂⨁⨂⋁⋀]$/.test(n.base.text) || LIMIT_FUNCTIONS.has(n.base.text)));
        const both = n.sub && n.sup;
        const name = above ? (both ? 'munderover' : n.sub ? 'munder' : 'mover') : both ? 'msubsup' : n.sub ? 'msub' : 'msup';
        return el(name, [walk(n.base), ...(n.sub ? [walk(n.sub)] : []), ...(n.sup ? [walk(n.sup)] : [])]);
      }
      case 'stack': {
        const brace = n.brace && el('mo', [n.brace === 'over' ? '⏞' : '⏟'], { stretchy: 'true' });
        let made = walk(n.base);
        if (brace) made = el(n.brace === 'over' ? 'mover' : 'munder', [made, brace]);
        if (n.under) made = el('munder', [made, walk(n.under)]);
        return n.over ? el('mover', [made, walk(n.over)]) : made;
      }
      case 'fence':
        return el('mrow', [...(n.open ? [el('mo', [n.open], { stretchy: 'true' })] : []), walk(n.body), ...(n.close ? [el('mo', [n.close], { stretchy: 'true' })] : [])]);
      case 'accent':
        return n.accent === '_' ? el('munder', [walk(n.body), el('mo', ['_'], { stretchy: 'true' })]) : el('mover', [walk(n.body), el('mo', [n.accent], { stretchy: n.accent === '¯' ? 'true' : 'false' })], { accent: 'true' });
      case 'matrix':
        return el('mtable', n.rows.map((r) => el('mtr', r.map((c) => el('mtd', [walk(c)])))));
    }
  };
  return el('math', [walk(node)], { xmlns: 'http://www.w3.org/1998/Math/MathML', ...(display ? { display: 'block' } : {}) });
}

const escapeXml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const writeMathml = (node: MathElement | string): string =>
  typeof node === 'string' ? escapeXml(node) : `<${node.name}${Object.entries(node.attrs ?? {}).map(([k, v]) => ` ${k}="${escapeXml(v)}"`).join('')}>${node.children.map(writeMathml).join('')}</${node.name}>`;
