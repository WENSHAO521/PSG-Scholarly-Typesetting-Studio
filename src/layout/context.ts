import { inlineText, type Article, type ArticlePart, type Block, type Inline } from '../document/model';
import { numberArticle, referenceText, type Numbering } from '../document/numbering';
import { WORDING } from '../document/wording';
import { familyList, MATH_FAMILY } from '../fonts/catalog';
import type { FontId, JournalMaster } from '../master/model';
import { setMath } from './math';
import type { Measure } from './measure';
import type { Font, Line, PageItem } from './model';
import { boxRun, breakParagraph, type ParagraphOptions, type Run, type TextStyle } from './paragraph';
import { A4, MM } from './units';

export const INK = '#16181d';
export const MUTED = '#5a6068';

interface FlowBase {
  before: number;
  after: number;
  source?: ArticlePart;
  /** Never the last thing on a page while something follows. */
  keepWithNext?: boolean;
}
export type FlowLines = FlowBase & {
  type: 'lines';
  lines: Line[];
  leading: number;
  size: number;
  x: number;
  color: string;
  placeholder?: boolean;
  /** Set beside the first line: a list marker or the number of a reference. */
  marker?: { line: Line; x: number };
};
/** Something that stays in one piece: a figure, a formula, a row of a table. */
export type FlowBlock = FlowBase & {
  type: 'block';
  height: number;
  draw: (y: number) => PageItem[];
  /** Repeated above this block when it starts a page, such as the header of a table. */
  repeat?: { height: number; draw: (y: number) => PageItem[] };
  /** Divides a block that is taller than a whole page. */
  split?: (room: number) => [FlowBlock, FlowBlock] | null;
  notes?: string[];
};
export type FlowRule = FlowBase & { type: 'rule'; x: number; width: number; thickness: number; color: string };
export type FlowItem = FlowLines | FlowBlock | FlowRule;

/** Work kept for unchanged blocks. Typing in one paragraph then costs one paragraph, not the whole article. */
export class LineCache {
  private key = '';
  private blocks = new WeakMap<object, { variant: string; value: unknown }>();

  /** `key` covers everything the whole article shares; `variant` what this block takes from its surroundings. */
  get<T>(block: object, key: string, variant: string, make: () => T): T {
    if (key !== this.key) {
      this.key = key;
      this.blocks = new WeakMap();
    }
    const cached = this.blocks.get(block);
    if (cached?.variant === variant) return cached.value as T;
    const value = make();
    this.blocks.set(block, { variant, value });
    return value;
  }

  clear() {
    this.key = '';
  }
}

/** What the text of a block takes from elsewhere: the numbers its references show. */
export const referencesIn = (context: Context, content: readonly Inline[]) => content.flatMap((run) => ('note' in run || 'cite' in run || 'xref' in run ? [context.shown(run)] : [])).join('|');

export class Context {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly bottom: number;
  readonly words;
  readonly numbering: Numbering;
  readonly cacheKey: string;
  private readonly fonts = new Map<string, { font: Font; eastAsianFont: Font }>();

  constructor(
    readonly article: Article,
    readonly master: JournalMaster,
    readonly measure: Measure,
    readonly cache: LineCache,
  ) {
    const { margins } = master.style.page;
    this.left = margins.left * MM;
    this.top = margins.top * MM;
    this.width = A4.width - (margins.left + margins.right) * MM;
    this.bottom = A4.height - margins.bottom * MM;
    this.words = WORDING[article.language];
    this.numbering = numberArticle(article);
    this.cacheKey = JSON.stringify([article.language, master.style]);
  }

  get style() {
    return this.master.style;
  }

  text(font: FontId, size: number, options: { weight?: 400 | 700; italic?: boolean; dy?: number; decoration?: TextStyle['decoration'] } = {}): TextStyle {
    const { weight = 400, italic = false, dy, decoration } = options;
    const key = `${font} ${weight} ${italic}`;
    let pair = this.fonts.get(key);
    if (!pair) {
      const { language } = this.article;
      pair = {
        font: { families: familyList(font, language, false), weight, italic },
        // Chinese has no italic; a slanted Han character is a rendering accident, not emphasis.
        eastAsianFont: { families: familyList(font, language, true), weight, italic: false },
      };
      this.fonts.set(key, pair);
    }
    return { ...pair, size, dy, decoration };
  }

  lines(runs: readonly Run[], options: Partial<ParagraphOptions> = {}): Line[] {
    const chinese = this.article.language === 'zh-Hans' || this.article.language === 'zh-Hant';
    return breakParagraph(runs.filter((r) => r.text), { width: this.width, align: 'left', chinese, ...options }, this.measure);
  }

  /** What a reference, citation or note mark shows. */
  shown(run: Extract<Inline, { note: string } | { cite: string[] } | { xref: string }>): string {
    if ('note' in run) return String(this.numbering.notes.get(run.note) ?? '?');
    return referenceText(run, this.numbering, this.article.references, this.style.references.numbering);
  }

  math(tex: string, font: FontId, size: number, display: boolean) {
    const { font: text } = this.text(font, size);
    return setMath(tex, { math: MATH_FONT, text, size, display }, this.measure);
  }

  runs(content: readonly Inline[], font: FontId, size: number, base: { weight?: 400 | 700; italic?: boolean } = {}): Run[] {
    return content.map((run): Run => {
      if ('math' in run) return boxRun(this.math(run.math, font, size, false), this.text(font, size));
      if ('note' in run) return { text: this.shown(run), style: this.text(font, size * 0.66, { dy: -0.34 * size }), note: run.note };
      const marks = run.marks ?? [];
      const raised = marks.includes('sup') ? -0.34 : marks.includes('sub') ? 0.16 : 0;
      const lines = [marks.includes('underline') && 'underline', marks.includes('strike') && 'line-through'].filter(Boolean).join(' ');
      return {
        text: 'text' in run && run.text !== undefined ? run.text : this.shown(run as Extract<Inline, { cite: string[] } | { xref: string }>),
        style: this.text(font, raised ? size * 0.66 : size, {
          weight: marks.includes('bold') ? 700 : base.weight,
          // Emphasis inside an italic heading goes upright.
          italic: marks.includes('italic') ? !base.italic : base.italic,
          dy: raised * size,
          decoration: (lines || undefined) as TextStyle['decoration'],
        }),
      };
    });
  }

  /** Plain text of rich content, with references spelled out, for running heads. */
  plain(content: readonly Inline[]): string {
    return content.map((run) => ('cite' in run || 'xref' in run ? this.shown(run) : 'note' in run ? '' : inlineText([run]))).join('').replace(/\s+/g, ' ').trim();
  }
}

const MATH_FONT: Font = { families: [MATH_FAMILY, 'Source Serif 4', 'Noto Serif SC', 'Noto Serif TC', 'Noto Serif KR'], weight: 400, italic: false };

export const sourceOf = (block: Block): ArticlePart => ({ block: block.id });
