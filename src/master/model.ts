import { z } from 'zod';
import { resourceIdSchema } from '../resources/resource';

/** The journal master: journal identity plus every layout decision. It holds no article content. */

export const FONT_IDS = ['source-serif', 'eb-garamond', 'source-sans'] as const;
export type BuiltInFont = (typeof FONT_IDS)[number];
/** A bundled font, or `local:` and the family name of a font the user added. The file itself is never part of a project. */
export const fontIdSchema = z.union([z.enum(FONT_IDS), z.templateLiteral(['local:', z.string().min(1).max(200)])]);
export type FontId = z.infer<typeof fontIdSchema>;

/** Upright, in millimetres. */
export const PAPER = { A4: [210, 297], A5: [148, 210], Letter: [215.9, 279.4] } as const;
export const PAGE_SIZES = ['A4', 'A5', 'Letter', 'custom'] as const;
export type PageSizeName = (typeof PAGE_SIZES)[number];

export const RUNNING_FIELDS = ['none', 'journal', 'issue', 'title', 'authors', 'page', 'doi'] as const;
export const runningFieldSchema = z.enum(RUNNING_FIELDS);
export type RunningField = z.infer<typeof runningFieldSchema>;

const short = z.string().max(1_000);
/** Limits are shared by the file schema and the property panel, so the panel cannot produce a file that will not open. */
export const RANGE = {
  pageMm: { min: 90, max: 450, step: 0.1 },
  gutterMm: { min: 2, max: 25, step: 0.5 },
  tracking: { min: -0.05, max: 0.2, step: 0.005 },
  wordSpacing: { min: -0.1, max: 0.5, step: 0.01 },
  marginMm: { min: 8, max: 60, step: 0.5 },
  bodySize: { min: 7, max: 16, step: 0.25 },
  leading: { min: 1, max: 2.6, step: 0.05 },
  indentEm: { min: 0, max: 6, step: 0.5 },
  paragraphGap: { min: 0, max: 24, step: 0.5 },
  titleSize: { min: 10, max: 40, step: 0.5 },
  headingSize: { min: 7, max: 30, step: 0.5 },
  headingGap: { min: 0, max: 48, step: 0.5 },
  abstractInsetMm: { min: 0, max: 30, step: 0.5 },
  logoHeightMm: { min: 4, max: 40, step: 0.5 },
} as const;
const within = ({ min, max }: { min: number; max: number }) => z.number().min(min).max(max);

export const journalSchema = z.strictObject({ title: short, publisher: short, issn: short, eissn: short, website: short });
export type Journal = z.infer<typeof journalSchema>;

const headingStyleSchema = z.strictObject({
  size: within(RANGE.headingSize),
  weight: z.union([z.literal(400), z.literal(700)]),
  italic: z.boolean(),
  align: z.enum(['left', 'center']),
  before: within(RANGE.headingGap),
  after: within(RANGE.headingGap),
});
export type HeadingStyle = z.infer<typeof headingStyleSchema>;

export const layoutStyleSchema = z.strictObject({
  page: z.strictObject({
    /** The size's name; `width` and `height` always hold it in millimetres, upright. */
    size: z.enum(PAGE_SIZES),
    width: within(RANGE.pageMm),
    height: within(RANGE.pageMm),
    margins: z.strictObject({ top: within(RANGE.marginMm), bottom: within(RANGE.marginMm), left: within(RANGE.marginMm), right: within(RANGE.marginMm) }),
    /** Top margin of the first page; null for the same as on the others. */
    firstTop: within(RANGE.marginMm).nullable(),
    /** Left and right margins and running heads change sides on left-hand pages. */
    facing: z.boolean(),
    columns: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    gutter: within(RANGE.gutterMm),
    /** Statements, notes and references may stand in one column after a body in several. */
    backColumns: z.enum(['body', 'one']),
    /** Columns on the last page end at the same height. */
    balance: z.boolean(),
  }),
  accent: z.string().regex(/^#[0-9a-f]{6}$/),
  fonts: z.strictObject({ body: fontIdSchema, heading: fontIdSchema }),
  title: z.strictObject({ size: within(RANGE.titleSize), align: z.enum(['left', 'center']), showType: z.boolean() }),
  abstract: z.strictObject({ size: within(RANGE.bodySize), inset: within(RANGE.abstractInsetMm), rules: z.boolean() }),
  body: z.strictObject({
    size: within(RANGE.bodySize),
    leading: within(RANGE.leading),
    align: z.enum(['justify', 'left']),
    indent: within(RANGE.indentEm),
    indentAfterHeading: z.boolean(),
    paragraphGap: within(RANGE.paragraphGap),
    /** Added between letters and between words, in em. */
    tracking: within(RANGE.tracking),
    wordSpacing: within(RANGE.wordSpacing),
    kerning: z.boolean(),
    hyphenate: z.boolean(),
    /** No single first or last line of a paragraph alone in a column. */
    keepLines: z.boolean(),
    /** Punctuation at the end of a line may stand slightly outside it. */
    overhang: z.boolean(),
  }),
  headings: z.strictObject({ numbering: z.enum(['none', 'decimal']), h1: headingStyleSchema, h2: headingStyleSchema, h3: headingStyleSchema }),
  /** Numbered lists are cited by number, the others by author and year. */
  references: z.strictObject({ numbering: z.enum(['brackets', 'none']) }),
  masthead: z.strictObject({ show: z.boolean(), logoHeight: within(RANGE.logoHeightMm) }),
  header: z.strictObject({ left: runningFieldSchema, right: runningFieldSchema, rule: z.boolean() }),
  footer: z.strictObject({ left: runningFieldSchema, center: runningFieldSchema, right: runningFieldSchema }),
});
export type LayoutStyle = z.infer<typeof layoutStyleSchema>;

export const masterSchema = z.strictObject({
  id: z.string().min(1).max(64),
  name: short,
  journal: journalSchema,
  style: layoutStyleSchema,
  /** An image in the resource store, by content hash, with its pixel size so layout does not need the bytes. */
  logo: z.strictObject({ resource: resourceIdSchema, width: z.number().int().min(1).max(20_000), height: z.number().int().min(1).max(20_000) }).nullable(),
});
export type JournalMaster = z.infer<typeof masterSchema>;

/** Layout decisions about single parts of one article. They live beside the article, whose content they never touch. */
export const adjustmentSchema = z.strictObject({
  breakBefore: z.enum(['page', 'column']).optional(),
  /** On a figure or table: over all columns. */
  span: z.literal(true).optional(),
  /** On a figure or table: moves to the head or foot of a column, so the text around it closes up. */
  float: z.literal(true).optional(),
  /** Width of the images of a figure in millimetres. */
  width: z.number().min(5).max(450).optional(),
  /** On a first-level heading: this section stands in one column, on pages of its own. */
  columns: z.literal(1).optional(),
});
export type Adjustment = z.infer<typeof adjustmentSchema>;
/** By block id. */
export const adjustmentsSchema = z.record(z.string(), adjustmentSchema);
export type Adjustments = z.infer<typeof adjustmentsSchema>;
