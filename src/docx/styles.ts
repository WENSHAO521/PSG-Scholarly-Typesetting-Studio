import type { ListMarker } from '../document/model';
import { roman } from '../document/numbering';
import type { SourceList } from './manuscript';
import { child, childrenNamed, down, type XmlElement } from './xml';

/** Formatting after following the chain from document defaults through styles to the run itself. */
export interface RunLook {
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  underline?: boolean;
  smallCaps?: boolean;
  hidden?: boolean;
  raised?: 'sup' | 'sub' | null;
  size?: number;
  font?: string;
}

export interface ParagraphLook {
  align?: string;
  outline?: number;
  numId?: string;
  level?: number;
}

export interface Style {
  name: string;
  run: RunLook;
  paragraph: ParagraphLook;
}

const on = (element: XmlElement | undefined) => (element ? !['0', 'false', 'off'].includes(element.attrs['w:val'] ?? '1') : undefined);

export function readRunLook(rPr: XmlElement | undefined): RunLook {
  if (!rPr) return {};
  const look: RunLook = {
    bold: on(child(rPr, 'w:b')),
    italic: on(child(rPr, 'w:i')),
    strike: on(child(rPr, 'w:strike')) ?? on(child(rPr, 'w:dstrike')),
    smallCaps: on(child(rPr, 'w:smallCaps')),
    hidden: on(child(rPr, 'w:vanish')),
  };
  const underline = child(rPr, 'w:u');
  if (underline) look.underline = (underline.attrs['w:val'] ?? 'none') !== 'none';
  const vertical = child(rPr, 'w:vertAlign')?.attrs['w:val'];
  if (vertical) look.raised = vertical === 'superscript' ? 'sup' : vertical === 'subscript' ? 'sub' : null;
  const size = Number(child(rPr, 'w:sz')?.attrs['w:val']);
  if (size) look.size = size / 2;
  const fonts = child(rPr, 'w:rFonts')?.attrs;
  const font = fonts?.['w:ascii'] ?? fonts?.['w:hAnsi'];
  if (font) look.font = font;
  return defined(look);
}

export function readParagraphLook(pPr: XmlElement | undefined): ParagraphLook {
  const outline = child(pPr, 'w:outlineLvl')?.attrs['w:val'];
  const numbering = child(pPr, 'w:numPr');
  const level = child(numbering, 'w:ilvl')?.attrs['w:val'];
  return defined<ParagraphLook>({
    align: child(pPr, 'w:jc')?.attrs['w:val'],
    outline: outline === undefined ? undefined : Number(outline),
    numId: child(numbering, 'w:numId')?.attrs['w:val'],
    level: level === undefined ? undefined : Number(level),
  });
}

const defined = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;

export class Styles {
  private readonly raw = new Map<string, XmlElement>();
  private readonly resolved = new Map<string, Style>();
  readonly defaultParagraph: string;
  private readonly defaults: RunLook;

  constructor(root: XmlElement | null) {
    let first = '';
    for (const style of childrenNamed(root ?? undefined, 'w:style')) {
      const id = style.attrs['w:styleId'] ?? '';
      this.raw.set(id, style);
      if (style.attrs['w:type'] === 'paragraph' && ['1', 'true', 'on'].includes(style.attrs['w:default'] ?? '')) first ||= id;
    }
    this.defaultParagraph = first;
    this.defaults = { size: 10, ...readRunLook(down(root ?? undefined, 'w:docDefaults', 'w:rPrDefault', 'w:rPr')) };
  }

  get(id: string | undefined): Style {
    return this.resolve(id ?? this.defaultParagraph, new Set());
  }

  private resolve(id: string, seen: Set<string>): Style {
    const known = this.resolved.get(id);
    if (known) return known;
    const element = this.raw.get(id);
    if (!element || seen.has(id)) return { name: id, run: this.defaults, paragraph: {} };
    seen.add(id);
    const parent = child(element, 'w:basedOn')?.attrs['w:val'];
    const base = parent ? this.resolve(parent, seen) : { run: this.defaults, paragraph: {} };
    const style: Style = {
      name: child(element, 'w:name')?.attrs['w:val'] ?? id,
      run: { ...base.run, ...readRunLook(child(element, 'w:rPr')) },
      paragraph: { ...base.paragraph, ...readParagraphLook(child(element, 'w:pPr')) },
    };
    this.resolved.set(id, style);
    return style;
  }

  /** What a character style adds on its own. */
  character(id: string | undefined): RunLook & { name?: string } {
    const element = id ? this.raw.get(id) : undefined;
    if (!element) return {};
    const parent = child(element, 'w:basedOn')?.attrs['w:val'];
    const base = parent && parent !== id && this.raw.get(parent)?.attrs['w:type'] === 'character' ? readRunLook(child(this.raw.get(parent), 'w:rPr')) : {};
    return { ...base, ...readRunLook(child(element, 'w:rPr')), name: child(element, 'w:name')?.attrs['w:val'] };
  }
}

// -------------------------------------------------------------- numbering

interface Level {
  format: string;
  text: string;
  start: number;
  /** Paragraph style tied to this level. */
  style?: string;
}

const MARKERS: Record<string, ListMarker> = { bullet: 'bullet', none: 'bullet', decimal: 'decimal', decimalZero: 'decimal', lowerLetter: 'lower-alpha', upperLetter: 'upper-alpha', lowerRoman: 'lower-roman', upperRoman: 'upper-roman' };

/** Automatic numbers are not in the text of a Word file; this works them out the way Word does. */
export class Numbering {
  private readonly abstracts = new Map<string, Map<number, Level>>();
  private readonly instances = new Map<string, { abstract: string; starts: Map<number, number> }>();
  private readonly counters = new Map<string, (number | undefined)[]>();
  private readonly begun = new Set<string>();
  /** Set when a list uses a number format that has no counterpart here. */
  unusual = 0;

  constructor(root: XmlElement | null) {
    const byStyle = new Map<string, string>();
    const linked = new Map<string, string>();
    for (const element of childrenNamed(root ?? undefined, 'w:abstractNum')) {
      const id = element.attrs['w:abstractNumId'] ?? '';
      this.abstracts.set(id, new Map(childrenNamed(element, 'w:lvl').map((level) => [Number(level.attrs['w:ilvl']), readLevel(level)])));
      const styleLink = child(element, 'w:styleLink')?.attrs['w:val'];
      if (styleLink) byStyle.set(styleLink, id);
      const numStyle = child(element, 'w:numStyleLink')?.attrs['w:val'];
      if (numStyle) linked.set(id, numStyle);
    }
    for (const [id, style] of linked) {
      const target = byStyle.get(style);
      if (target) this.abstracts.set(id, this.abstracts.get(target)!);
    }
    for (const element of childrenNamed(root ?? undefined, 'w:num')) {
      const abstract = child(element, 'w:abstractNumId')?.attrs['w:val'] ?? '';
      const starts = new Map<number, number>();
      for (const override of childrenNamed(element, 'w:lvlOverride')) {
        const start = child(override, 'w:startOverride')?.attrs['w:val'];
        if (start !== undefined) starts.set(Number(override.attrs['w:ilvl']), Number(start));
      }
      this.instances.set(element.attrs['w:numId'] ?? '', { abstract, starts });
    }
  }

  /** Level that a list ties to a paragraph style, when the paragraph itself does not say. */
  levelOf(numId: string, styleId: string): number {
    const levels = this.abstracts.get(this.instances.get(numId)?.abstract ?? '');
    return [...(levels ?? [])].find(([, level]) => level.style === styleId)?.[0] ?? 0;
  }

  /** Counts one paragraph of a list. */
  next(numId: string, depth: number): SourceList | null {
    const instance = this.instances.get(numId);
    const levels = instance && this.abstracts.get(instance.abstract);
    const level = levels?.get(depth);
    if (!instance || !levels || !level) return null;
    const counters = this.counters.get(instance.abstract) ?? [];
    this.counters.set(instance.abstract, counters);
    if (!this.begun.has(numId)) {
      this.begun.add(numId);
      for (const [at] of instance.starts) counters[at] = undefined;
    }
    const start = (at: number) => instance.starts.get(at) ?? levels.get(at)?.start ?? 1;
    counters[depth] = counters[depth] === undefined ? start(depth) : counters[depth] + 1;
    counters.length = depth + 1;
    for (let at = 0; at < depth; at++) counters[at] ??= start(at);
    const marker = MARKERS[level.format];
    if (!marker) this.unusual += 1;
    const label = level.format === 'bullet' || level.format === 'none' ? '' : level.text.replace(/%(\d)/g, (_, n: string) => formatNumber(counters[Number(n) - 1] ?? 1, levels.get(Number(n) - 1)?.format ?? 'decimal'));
    return { marker: marker ?? 'decimal', level: depth + 1, value: counters[depth] ?? 1, label };
  }
}

const readLevel = (level: XmlElement): Level => ({
  format: child(level, 'w:numFmt')?.attrs['w:val'] ?? 'decimal',
  text: child(level, 'w:lvlText')?.attrs['w:val'] ?? '',
  start: Number(child(level, 'w:start')?.attrs['w:val'] ?? 1),
  style: child(level, 'w:pStyle')?.attrs['w:val'],
});

export function formatNumber(n: number, format: string): string {
  switch (format) {
    case 'lowerLetter':
    case 'upperLetter': {
      const letter = String.fromCharCode(97 + ((n - 1) % 26)).repeat(Math.floor((n - 1) / 26) + 1);
      return format === 'lowerLetter' ? letter : letter.toUpperCase();
    }
    case 'lowerRoman':
    case 'upperRoman': {
      const text = roman(n);
      return format === 'lowerRoman' ? text : text.toUpperCase();
    }
    case 'decimalZero':
      return String(n).padStart(2, '0');
    case 'decimalEnclosedCircle':
    case 'decimalEnclosedCircleChinese':
      return n >= 1 && n <= 20 ? String.fromCodePoint(0x245f + n) : `(${n})`;
    case 'chineseCounting':
    case 'chineseCountingThousand':
    case 'ideographDigital':
    case 'japaneseCounting':
    case 'taiwaneseCounting':
    case 'taiwaneseCountingThousand':
      return chinese(n);
    case 'ganada':
      return '가나다라마바사아자차카타파하'[(n - 1) % 14]!;
    default:
      return String(n);
  }
}

function chinese(n: number): string {
  const digits = '〇一二三四五六七八九';
  if (n < 10) return digits[n]!;
  if (n < 20) return `十${n % 10 ? digits[n % 10] : ''}`;
  if (n < 100) return `${digits[Math.floor(n / 10)]}十${n % 10 ? digits[n % 10] : ''}`;
  return Array.from(String(n), (d) => digits[Number(d)]).join('');
}
