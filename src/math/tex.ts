import { ACCENTS, FUNCTIONS, LIMIT_FUNCTIONS, SYMBOLS, VARIANTS, type Variant } from './symbols';

/** A formula as a tree. Layout draws it; a MathML writer could walk the same tree. */
export type MathNode =
  | { kind: 'row'; items: MathNode[] }
  | { kind: 'symbol'; text: string; variant?: Variant }
  | { kind: 'space'; width: number }
  | { kind: 'fraction'; top: MathNode; bottom: MathNode; line: boolean }
  | { kind: 'root'; body: MathNode; index?: MathNode }
  | { kind: 'scripts'; base: MathNode; sub?: MathNode; sup?: MathNode; limits?: boolean }
  | { kind: 'stack'; base: MathNode; over?: MathNode; under?: MathNode; brace?: 'over' | 'under' }
  | { kind: 'fence'; open: string; close: string; body: MathNode }
  | { kind: 'accent'; accent: string; body: MathNode }
  | { kind: 'matrix'; rows: MathNode[][]; align: 'center' | 'left' | 'aligned' };

export interface ParsedMath {
  node: MathNode;
  /** Commands this reader does not know. They are shown by name, so nothing disappears. */
  unknown: string[];
}

const SPACES: Record<string, number> = { ',': 0.167, ':': 0.222, ';': 0.278, '!': -0.167, ' ': 0.25, quad: 1, qquad: 2, enspace: 0.5, thinspace: 0.167 };
const MATRICES: Record<string, [string, string]> = { matrix: ['', ''], pmatrix: ['(', ')'], bmatrix: ['[', ']'], Bmatrix: ['{', '}'], vmatrix: ['|', '|'], Vmatrix: ['‖', '‖'], cases: ['{', ''], aligned: ['', ''], array: ['', ''] };
/** Deeper than any real formula, and shallow enough for the typesetting engine, which refuses data nested more than 127 levels. */
const MAX_DEPTH = 20;

/** Reads the TeX subset described in docs/document-model.md. Never fails: what cannot be read is shown as it stands. */
export function parseTex(source: string): ParsedMath {
  const tokens = source.match(/\\(?:[a-zA-Z]+|[\s\S])|[{}^_&]|\s+|[\uD800-\uDBFF][\uDC00-\uDFFF]|[\s\S]/g) ?? [];
  const unknown: string[] = [];
  let at = 0;
  let depth = 0;

  const peek = () => tokens[at];
  const skipSpace = () => {
    while (/^\s+$/.test(tokens[at] ?? '')) at += 1;
  };
  const row = (items: MathNode[]): MathNode => (items.length === 1 ? items[0]! : { kind: 'row', items });

  function list(stop: (token: string) => boolean): MathNode {
    const items: MathNode[] = [];
    for (;;) {
      skipSpace();
      if (at >= tokens.length || stop(tokens[at]!)) return row(items);
      const node = item();
      if (node) items.push(node);
    }
  }

  /** `{…}` or a single token. */
  function argument(): MathNode {
    skipSpace();
    if (peek() === undefined) return row([]);
    if (peek() !== '{') return atom() ?? row([]);
    at += 1;
    const node = list((t) => t === '}');
    at += 1;
    return node;
  }

  function item(): MathNode | null {
    skipSpace();
    let base = peek() === '^' || peek() === '_' ? row([]) : atom();
    if (!base) return null;
    let limits: boolean | undefined;
    let sub: MathNode | undefined;
    let sup: MathNode | undefined;
    for (;;) {
      const mark = at;
      skipSpace();
      const token = peek();
      if (token === '\\limits' || token === '\\nolimits') {
        limits = token === '\\limits';
        at += 1;
      } else if (token === '_' && !sub) {
        at += 1;
        sub = argument();
      } else if (token === '^' && !sup) {
        at += 1;
        sup = argument();
      } else if (token === "'" || token === '′') {
        at += 1;
        const primes = sup?.kind === 'symbol' && /^′+$/.test(sup.text) ? sup.text : '';
        if (sup && !primes) base = { kind: 'scripts', base, sub, sup };
        sup = { kind: 'symbol', text: `${primes}′` };
      } else {
        at = mark;
        break;
      }
    }
    if (!sub && !sup) return base;
    if (base.kind === 'stack' && base.brace && !base.over && !base.under) return { ...base, over: sup, under: sub };
    return { kind: 'scripts', base, sub, sup, limits };
  }

  function delimiter(): string {
    skipSpace();
    const token = tokens[at++] ?? '.';
    if (token === '.') return '';
    if (token.startsWith('\\')) return token === '\\|' ? '‖' : token.length === 2 && !/[a-z]/i.test(token[1]!) ? token[1]! : (SYMBOLS[token.slice(1)] ?? '');
    return token;
  }

  function rawGroup(): string {
    skipSpace();
    if (peek() !== '{') return tokens[at++] ?? '';
    at += 1;
    let level = 0;
    let out = '';
    for (; at < tokens.length; at++) {
      const token = tokens[at]!;
      if (token === '{') level += 1;
      else if (token === '}' && level-- === 0) break;
      if (token === '\\backslash') {
        // One space ends the command's name and is not part of the text.
        tokens[at + 1] = tokens[at + 1]?.replace(/^\s/, '') ?? '';
        out += '\\';
      } else out += /^\\[^a-zA-Z]$/.test(token) ? token[1] : token;
    }
    at += 1;
    return out;
  }

  function environment(name: string): MathNode {
    if (name === 'array') rawGroup();
    const rows: MathNode[][] = [[]];
    while (at < tokens.length) {
      const cell = list((t) => t === '&' || t === '\\\\' || t === '\\end');
      rows.at(-1)!.push(cell);
      const token = tokens[at++];
      if (token === '\\\\') rows.push([]);
      else if (token !== '&') {
        rawGroup();
        break;
      }
    }
    const last = rows.at(-1)!;
    if (rows.length > 1 && last.every((c) => c.kind === 'row' && !c.items.length)) rows.pop();
    const matrix: MathNode = { kind: 'matrix', rows, align: name === 'cases' ? 'left' : name === 'aligned' ? 'aligned' : 'center' };
    const [open, close] = MATRICES[name] ?? ['', ''];
    return open || close ? { kind: 'fence', open, close, body: matrix } : matrix;
  }

  /** Formulas nested deeper than anyone writes are shown as they stand rather than followed down. */
  function atom(): MathNode | null {
    if (depth >= MAX_DEPTH) {
      const rest = tokens.slice(at).join('');
      at = tokens.length;
      return rest ? { kind: 'symbol', text: rest, variant: 'text' } : null;
    }
    depth += 1;
    const node = readAtom();
    depth -= 1;
    return node;
  }

  function readAtom(): MathNode | null {
    const token = tokens[at];
    if (token === undefined) return null;
    if (token === '{') return argument();
    at += 1;
    if (token === '}' || token === '&') return null;
    if (!token.startsWith('\\') || token === '\\') {
      if (/\d/.test(token)) {
        let number = token;
        while (/^[\d.]$/.test(peek() ?? '') && (peek() !== '.' || /\d/.test(tokens[at + 1] ?? ''))) number += tokens[at++]!;
        return { kind: 'symbol', text: number };
      }
      return { kind: 'symbol', text: token === '-' ? '−' : token };
    }
    const name = token.slice(1);
    if (name in SPACES) return { kind: 'space', width: SPACES[name]! };
    if (name === '\\') return null;
    if (!/^[a-zA-Z]+$/.test(name)) return { kind: 'symbol', text: name === '|' ? '‖' : name };
    if (name in SYMBOLS) return { kind: 'symbol', text: SYMBOLS[name]! };
    if (FUNCTIONS.has(name)) return { kind: 'symbol', text: name, variant: 'operatorname' };
    if (name in ACCENTS) return { kind: 'accent', accent: ACCENTS[name]!, body: argument() };
    if ((VARIANTS as readonly string[]).includes(name)) return styled(name as Variant);
    switch (name) {
      case 'frac':
      case 'dfrac':
      case 'tfrac':
        return { kind: 'fraction', top: argument(), bottom: argument(), line: true };
      case 'binom':
        return { kind: 'fence', open: '(', close: ')', body: { kind: 'fraction', top: argument(), bottom: argument(), line: false } };
      case 'sqrt': {
        skipSpace();
        let index: MathNode | undefined;
        if (peek() === '[') {
          at += 1;
          index = list((t) => t === ']');
          at += 1;
        }
        return { kind: 'root', body: argument(), index };
      }
      case 'left': {
        const open = delimiter();
        const body = list((t) => t === '\\right');
        at += 1;
        return { kind: 'fence', open, close: delimiter(), body };
      }
      case 'right':
        delimiter();
        return null;
      case 'overset':
      case 'stackrel': {
        const over = argument();
        return { kind: 'stack', over, base: argument() };
      }
      case 'underset': {
        const under = argument();
        return { kind: 'stack', under, base: argument() };
      }
      case 'overbrace':
      case 'underbrace':
        return { kind: 'stack', base: argument(), brace: name === 'overbrace' ? 'over' : 'under' };
      case 'begin': {
        const kind = rawGroup().replace('*', '');
        return environment(kind in MATRICES ? kind : 'matrix');
      }
      case 'displaystyle':
      case 'limits':
      case 'nolimits':
      case 'end':
        return null;
      default:
        unknown.push(token);
        return { kind: 'symbol', text: token, variant: 'text' };
    }
  }

  function styled(variant: Variant): MathNode {
    if (variant === 'text' || variant === 'operatorname') return { kind: 'symbol', text: rawGroup(), variant };
    return restyle(argument(), variant);
  }

  const items: MathNode[] = [];
  while (at < tokens.length) {
    const node = item();
    if (node) items.push(node);
  }
  return { node: row(items), unknown };
}

function restyle(node: MathNode, variant: Variant): MathNode {
  if (node.kind === 'symbol') return node.variant ? node : { ...node, variant };
  if (node.kind !== 'row') return node;
  const items = node.items.map((n) => restyle(n, variant));
  return { kind: 'row', items };
}

export const takesLimits = (node: MathNode): boolean => node.kind === 'symbol' && node.variant === 'operatorname' && LIMIT_FUNCTIONS.has(node.text);

const ESCAPES: Record<string, string> = { '\\': '\\backslash ', '{': '\\{', '}': '\\}', '^': '\\^', _: '\\_', '&': '\\&', '%': '\\%', '#': '\\#', $: '\\$', '~': '\\~' };
/** Plain characters written so that they read back as themselves. */
export const escapeTex = (text: string) => text.replace(/[\\{}^_&%#$~]/g, (c) => ESCAPES[c]!);
