import { escapeTex } from '../math/tex';
import { FUNCTIONS } from '../math/symbols';
import { child, childrenNamed, elementsOf, textOf, type XmlElement } from './xml';

/** Turns a Word formula (Office Math Markup, ECMA-376 part 1, 22.1) into the TeX subset of src/math. */

const value = (properties: XmlElement | undefined, name: string) => child(properties, name)?.attrs['m:val'];
const isOff = (v: string | undefined) => v === '0' || v === 'false' || v === 'off';

const ACCENTS: Record<string, string> = { '\u0302': 'hat', '^': 'hat', '\u0303': 'tilde', '~': 'tilde', '\u0304': 'bar', '\u0305': 'overline', '¯': 'bar', '\u0307': 'dot', '\u0308': 'ddot', '\u030c': 'check', '\u0306': 'breve', '\u20d7': 'vec', '→': 'vec' };
const FENCES: Record<string, string> = { '{': '\\{', '}': '\\}', '‖': '\\|', '': '.' };
const VARIANT: Record<string, string> = { 'double-struck': 'mathbb', script: 'mathcal', fraktur: 'mathfrak', 'sans-serif': 'mathsf', monospace: 'mathtt' };

/** `onUnknown` hears of elements that have no counterpart; their text is kept. */
export function ommlToTex(element: XmlElement, onUnknown: (name: string) => void = () => {}): string {
  const inside = (parent: XmlElement | undefined): string => elementsOf(parent).map(convert).filter(Boolean).join(' ').replace(/ +/g, ' ').trim();
  const group = (parent: XmlElement | undefined) => `{${inside(parent)}}`;
  const part = (parent: XmlElement, name: string) => group(child(parent, name));

  function convert(node: XmlElement): string {
    const properties = child(node, `${node.name}Pr`);
    switch (node.name) {
      case 'm:oMath':
        return inside(node);
      case 'm:oMathPara':
        return childrenNamed(node, 'm:oMath').map(inside).join(' \\quad ');
      case 'm:r':
        return run(node);
      case 'm:f': {
        const type = value(properties, 'm:type');
        if (type === 'lin') return `${part(node, 'm:num')} / ${part(node, 'm:den')}`;
        if (type === 'noBar') return `\\begin{matrix} ${inside(child(node, 'm:num'))} \\\\ ${inside(child(node, 'm:den'))} \\end{matrix}`;
        return `\\frac${part(node, 'm:num')}${part(node, 'm:den')}`;
      }
      case 'm:rad': {
        const index = inside(child(node, 'm:deg'));
        return `\\sqrt${index && !['1', 'on', 'true'].includes(value(properties, 'm:degHide') ?? '') ? `[${index}]` : ''}${part(node, 'm:e')}`;
      }
      case 'm:sSup':
        return `${part(node, 'm:e')}^${part(node, 'm:sup')}`;
      case 'm:sSub':
        return `${part(node, 'm:e')}_${part(node, 'm:sub')}`;
      case 'm:sSubSup':
        return `${part(node, 'm:e')}_${part(node, 'm:sub')}^${part(node, 'm:sup')}`;
      case 'm:sPre':
        return `{}_${part(node, 'm:sub')}^${part(node, 'm:sup')}${part(node, 'm:e')}`;
      case 'm:nary': {
        const sign = child(properties, 'm:chr') ? (value(properties, 'm:chr') ?? '') : '∫';
        const place = value(properties, 'm:limLoc');
        const sub = inside(child(node, 'm:sub'));
        const sup = inside(child(node, 'm:sup'));
        return `${sign}${place === 'undOvr' && sign === '∫' ? '\\limits' : place === 'subSup' && sign !== '∫' ? '\\nolimits' : ''}${sub && `_{${sub}}`}${sup && `^{${sup}}`} ${part(node, 'm:e')}`;
      }
      case 'm:d': {
        const open = child(properties, 'm:begChr') ? (value(properties, 'm:begChr') ?? '') : '(';
        const close = child(properties, 'm:endChr') ? (value(properties, 'm:endChr') ?? '') : ')';
        const separator = value(properties, 'm:sepChr') ?? '|';
        const body = childrenNamed(node, 'm:e').map(inside).join(` ${FENCES[separator] ?? separator} `);
        return `\\left${FENCES[open] ?? open} ${body} \\right${FENCES[close] ?? close}`;
      }
      case 'm:m': {
        const rows = childrenNamed(node, 'm:mr').map((row) => childrenNamed(row, 'm:e').map(inside).join(' & '));
        return `\\begin{matrix} ${rows.join(' \\\\ ')} \\end{matrix}`;
      }
      case 'm:eqArr':
        // Word marks alignment points with an ampersand inside the text.
        return `\\begin{aligned} ${childrenNamed(node, 'm:e').map((e) => inside(e).replaceAll('\\&', '&')).join(' \\\\ ')} \\end{aligned}`;
      case 'm:func': {
        const name = child(node, 'm:fName');
        const plain = textOf(name).trim();
        const simple = elementsOf(name).every((n) => n.name === 'm:r');
        return `${simple && FUNCTIONS.has(plain) ? `\\${plain}` : simple && /^[a-z]+$/i.test(plain) ? `\\operatorname{${plain}}` : inside(name)} ${part(node, 'm:e')}`;
      }
      case 'm:limLow':
        return `\\underset${part(node, 'm:lim')}{${limitBase(node)}}`;
      case 'm:limUpp':
        return `\\overset${part(node, 'm:lim')}{${limitBase(node)}}`;
      case 'm:acc': {
        const accent = child(properties, 'm:chr') ? (value(properties, 'm:chr') ?? '') : '\u0302';
        const known = ACCENTS[accent];
        return known ? `\\${known}${part(node, 'm:e')}` : `\\overset{${escapeTex(accent)}}${part(node, 'm:e')}`;
      }
      case 'm:bar':
        return `\\${value(properties, 'm:pos') === 'top' ? 'overline' : 'underline'}${part(node, 'm:e')}`;
      case 'm:groupChr': {
        const sign = child(properties, 'm:chr') ? (value(properties, 'm:chr') ?? '') : '⏟';
        const top = value(properties, 'm:pos') === 'top';
        if (sign === '⏟' || sign === '⏞') return `\\${top || sign === '⏞' ? 'over' : 'under'}brace${part(node, 'm:e')}`;
        return `\\${top ? 'over' : 'under'}set{${escapeTex(sign)}}${part(node, 'm:e')}`;
      }
      case 'm:box':
      case 'm:borderBox':
      case 'm:phant':
        return part(node, 'm:e');
      case 'm:e':
      case 'm:num':
      case 'm:den':
      case 'w:ins':
      case 'w:moveTo':
      case 'w:hyperlink':
      case 'w:smartTag':
        return inside(node);
      case 'w:del':
      case 'w:moveFrom':
        return '';
      case 'w:r':
        return words(elementsOf(node).filter((n) => n.name === 'w:t').map(textOf).join(''));
      default:
        if (/^m:.*Pr$/.test(node.name) || /^w:(?:bookmark|comment|proofErr|perm)/.test(node.name)) return '';
        onUnknown(node.name);
        return textOf(node) ? words(textOf(node)) : '';
    }
  }

  /** The name a limit belongs to, so that `lim` keeps its upright form. */
  function limitBase(node: XmlElement): string {
    const base = child(node, 'm:e');
    const name = textOf(base).trim();
    return elementsOf(base).every((n) => n.name === 'm:r') && FUNCTIONS.has(name) ? `\\${name}` : inside(base);
  }

  return convert(element).trim();
}

const words = (text: string) => (text.trim() ? `\\text{${escapeTex(text)}}` : '');

function run(node: XmlElement): string {
  const properties = child(node, 'm:rPr');
  const text = elementsOf(node).map((n) => (n.name === 'm:t' || n.name === 'w:t' ? textOf(n) : n.name === 'w:tab' || n.name === 'w:br' ? ' ' : '')).join('');
  if (!text) return '';
  const normal = child(properties, 'm:nor');
  if (normal && !isOff(normal.attrs['m:val'])) return words(text);
  const plain = escapeTex(text);
  const variant = VARIANT[value(properties, 'm:scr') ?? ''];
  if (variant) return `\\${variant}{${plain}}`;
  const style = value(properties, 'm:sty');
  if (style === 'p' && /[a-zA-Zα-ω]/.test(text)) return FUNCTIONS.has(text.trim()) ? `\\${text.trim()} ` : `\\mathrm{${plain}}`;
  if (style === 'b') return `\\mathbf{${plain}}`;
  if (style === 'bi') return `\\boldsymbol{${plain}}`;
  return plain;
}
