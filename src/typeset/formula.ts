import { FUNCTIONS, LIMIT_FUNCTIONS } from '../math/symbols';
import type { MathNode } from '../math/tex';

/** Combining characters for the accents the formula reader knows, as the engine expects them. */
const ACCENT: Record<string, string> = { '^': '\u0302', '¯': 'overline', '→': '\u20d7', '~': '\u0303', '˙': '\u0307', '¨': '\u0308', _: 'underline', ˇ: '\u030c', '˘': '\u0306' };
const VARIANT: Record<string, string> = { mathrm: 'upright', text: 'upright', operatorname: 'upright', mathbf: 'boldUpright', mathit: 'italic', mathbb: 'bb', mathcal: 'cal', mathfrak: 'frak', mathsf: 'sans', mathtt: 'mono', boldsymbol: 'boldItalic' };

type Json = Record<string, unknown>;

/** The formula tree in the shape template.typ reads: the same structure, with the engine's names. */
export function formula(node: MathNode): Json {
  switch (node.kind) {
    case 'row':
      return { kind: 'row', items: node.items.map(formula) };
    case 'symbol': {
      const op = FUNCTIONS.has(node.text) || node.variant === 'operatorname';
      return { kind: 'symbol', text: node.text, ...(op ? { op: true } : node.variant ? { variant: VARIANT[node.variant] } : {}) };
    }
    case 'fraction':
      return { kind: node.kind, line: node.line, top: formula(node.top), bottom: formula(node.bottom) };
    case 'root':
      return { kind: node.kind, body: formula(node.body), ...(node.index ? { index: formula(node.index) } : {}) };
    case 'scripts': {
      const limits = node.limits ?? (node.base.kind === 'symbol' && LIMIT_FUNCTIONS.has(node.base.text) ? true : undefined);
      return { kind: node.kind, base: formula(node.base), ...(node.sub ? { sub: formula(node.sub) } : {}), ...(node.sup ? { sup: formula(node.sup) } : {}), ...(limits === undefined ? {} : { limits }) };
    }
    case 'stack':
      return { kind: node.kind, base: formula(node.base), ...(node.over ? { over: formula(node.over) } : {}), ...(node.under ? { under: formula(node.under) } : {}), ...(node.brace ? { brace: node.brace } : {}) };
    case 'fence':
      return { kind: node.kind, open: node.open, close: node.close, body: formula(node.body) };
    case 'accent':
      return { kind: node.kind, accent: ACCENT[node.accent] ?? node.accent, body: formula(node.body) };
    case 'matrix':
      return { kind: node.kind, align: node.align, rows: node.rows.map((row) => row.map(formula)) };
    case 'space':
      return { ...node };
  }
}
