import { STYLE_IDS } from '../citation/list';
import { z } from 'zod';
import { fontIdSchema } from './font-id';
import { imageSchema, journalSchema } from './journal';

/**
 * The journal master: who publishes, and every layout decision. It holds no article content.
 * A project keeps a whole copy of one (`masterSchema`); masters to choose from are made in template.ts.
 */

export * from './font-id';

/** Upright, in millimetres. */
export const PAPER = { A4: [210, 297], A5: [148, 210], Letter: [215.9, 279.4] } as const;
export const PAGE_SIZES = ['A4', 'A5', 'Letter', 'custom'] as const;
export type PageSizeName = (typeof PAGE_SIZES)[number];

/** What may stand in a running head or foot, or in a fixed element. `text` is the element's own wording. */
export const RUNNING_FIELDS = ['none', 'journal', 'abbreviation', 'issue', 'title', 'authors', 'page', 'doi', 'issn', 'publisher', 'type', 'article-number', 'published', 'rights', 'citation', 'website', 'text'] as const;
export const runningFieldSchema = z.enum(RUNNING_FIELDS);
export type RunningField = z.infer<typeof runningFieldSchema>;

const short = z.string().max(1_000);
/** Limits are shared by the file schema and the property panel, so the panel cannot produce a file that will not open. */
export const RANGE = {
  pageMm: { min: 90, max: 450, step: 0.1 },
  gutterMm: { min: 2, max: 25, step: 0.5 },
  tracking: { min: -0.05, max: 0.2, step: 0.005 },
  wordSpacing: { min: -0.1, max: 0.5, step: 0.01 },
  marginMm: { min: 8, max: 90, step: 0.5 },
  bodySize: { min: 7, max: 16, step: 0.25 },
  leading: { min: 1, max: 2.6, step: 0.05 },
  indentEm: { min: 0, max: 6, step: 0.5 },
  paragraphGap: { min: 0, max: 24, step: 0.5 },
  titleSize: { min: 10, max: 40, step: 0.5 },
  headingSize: { min: 7, max: 30, step: 0.5 },
  headingGap: { min: 0, max: 48, step: 0.5 },
  abstractInsetMm: { min: 0, max: 30, step: 0.5 },
  logoHeightMm: { min: 4, max: 40, step: 0.5 },
  smallSize: { min: 5, max: 16, step: 0.25 },
  titleLeading: { min: 1, max: 1.8, step: 0.01 },
  /** Lines of text that the first letter of an article takes; 0 for none. */
  dropCap: { min: 0, max: 5, step: 1 },
  titleGap: { min: 0, max: 60, step: 1 },
  ruleWidth: { min: 0, max: 6, step: 0.25 },
  sideMm: { min: 20, max: 80, step: 1 },
  runningGapMm: { min: 2, max: 35, step: 0.5 },
  tableRule: { min: 0.25, max: 3, step: 0.05 },
  /** Fixed elements are placed from the top left corner of the page. */
  placeMm: { min: 0, max: 450, step: 0.5 },
} as const;
const within = ({ min, max }: { min: number; max: number }) => z.number().min(min).max(max);

const align = z.enum(['left', 'center']);
const tint = z.enum(['ink', 'accent']);

const headingStyleSchema = z.strictObject({
  size: within(RANGE.headingSize),
  weight: z.union([z.literal(400), z.literal(700)]),
  italic: z.boolean(),
  align: z.enum(['left', 'center']),
  before: within(RANGE.headingGap),
  after: within(RANGE.headingGap),
  color: tint,
  capitals: z.boolean(),
  /** Stands at the beginning of the paragraph it belongs to. */
  runIn: z.boolean(),
});
export type HeadingStyle = z.infer<typeof headingStyleSchema>;

/** One line of running text: three places, and a rule on its side towards the body. */
const bandSchema = z.strictObject({ left: runningFieldSchema, center: runningFieldSchema, right: runningFieldSchema, rule: z.boolean() });
export type Band = z.infer<typeof bandSchema>;

export const FIXED_KINDS = ['field', 'logo', 'publisher-logo', 'rule', 'box'] as const;
export const FIXED_PAGES = ['first', 'later', 'all', 'odd', 'even'] as const;
export const MAX_FIXED = 24;
/**
 * A publishing element at a fixed place on the page. It lies under the text and never moves it:
 * the body flows through its own margins whatever stands here.
 */
export const fixedSchema = z.strictObject({
  id: z.string().min(1).max(64),
  kind: z.enum(FIXED_KINDS),
  pages: z.enum(FIXED_PAGES),
  x: within(RANGE.placeMm),
  y: within(RANGE.placeMm),
  /** Logos keep their proportions within width and height; a rule is as thick as its height. */
  width: z.number().min(0.1).max(450),
  height: z.number().min(0.1).max(450),
  field: runningFieldSchema,
  text: z.string().max(300),
  size: within(RANGE.smallSize),
  align: z.enum(['left', 'center', 'right']),
  color: z.enum(['ink', 'muted', 'accent', 'paper']),
  /** Turned a quarter to the left, as for a journal's name along the edge. */
  turned: z.boolean(),
});
export type FixedElement = z.infer<typeof fixedSchema>;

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
    /** A fine line between columns. */
    columnRule: z.boolean(),
  }),
  accent: z.string().regex(/^#[0-9a-f]{6}$/),
  /**
   * `title` is the font of the article's title, null for that of the headings. `detail` is for everything small around the text:
   * authors and dates, captions, tables, running heads. Null leaves them in the fonts of the text and the headings.
   */
  fonts: z.strictObject({ body: fontIdSchema, heading: fontIdSchema, title: fontIdSchema.nullable(), detail: fontIdSchema.nullable() }),
  title: z.strictObject({
    size: within(RANGE.titleSize),
    align,
    showType: z.boolean(),
    /** The kind of article as plain words, on a coloured ground, in spaced capitals, or over a line across the page. */
    typeStyle: z.enum(['text', 'badge', 'capitals', 'ruled']),
    typeSize: within(RANGE.smallSize),
    typeColor: tint,
    /** What stands at the other end of that line. */
    typeBeside: runningFieldSchema,
    leading: within(RANGE.titleLeading),
    weight: z.union([z.literal(400), z.literal(700)]),
    italic: z.boolean(),
    color: tint,
    before: within(RANGE.titleGap),
    after: within(RANGE.titleGap),
  }),
  /** Beside means above the abstract, next to the column of details. */
  authors: z.strictObject({ size: within(RANGE.bodySize), noteSize: within(RANGE.smallSize), align, /** Comments and reviews often name their author at the end. */ place: z.enum(['front', 'beside', 'end']),
    /** All names in one paragraph with numbered affiliations, or a line for each author that names the affiliation. */
    list: z.enum(['run', 'lines']),
    /** Affiliations and addresses below the names, in the narrow column of details, or at the foot of the first page or of its first column. */
    details: z.enum(['under', 'beside', 'foot', 'column']),
    weight: z.union([z.literal(400), z.literal(700)]),
    italic: z.boolean(),
    color: tint,
    capitals: z.boolean(),
  }),
  front: z.strictObject({
    /**
     * One below the other; publication details in a narrow column beside the abstract; or beside the text in a wide margin,
     * which then stays free on the pages that follow. It is the left margin, or the outer one where pages face each other.
     */
    layout: z.enum(['stack', 'side', 'rail']),
    /** Where the narrow column beside the abstract stands. */
    sideAt: z.enum(['left', 'right']),
    sideWidth: within(RANGE.sideMm),
    /** The narrow column begins beside the abstract, or already beside the title. */
    sideFrom: z.enum(['abstract', 'title']),
    /** A fine line under each detail in the narrow column. */
    sideLines: z.boolean(),
    /** With three columns, the front matter may keep to the first two while the text runs in the third from the top. */
    over: z.enum(['all', 'two']),
    /** Dates stand with the front matter, above the title, or at the end. */
    dates: z.enum(['front', 'top', 'end', 'none']),
    rights: z.enum(['front', 'foot', 'none']),
    /** Titles and abstracts in other languages: each after the other, or in two columns. */
    translations: z.enum(['stack', 'columns']),
    /** A list of the main sections with their pages, for long articles. */
    contents: z.boolean(),
  }),
  abstract: z.strictObject({ size: within(RANGE.bodySize), font: z.enum(['body', 'heading']), weight: z.union([z.literal(400), z.literal(700)]), inset: within(RANGE.abstractInsetMm), rules: z.boolean(), box: z.boolean(), heading: z.enum(['above', 'run-in', 'none']), headingAlign: align,
    /** Null for the size of the text below it. */
    headingSize: within(RANGE.headingSize).nullable(),
    italic: z.boolean(),
    color: tint,
    /** Line height; null for that of the text. */
    leading: within(RANGE.leading).nullable(),
    columns: z.union([z.literal(1), z.literal(2)]),
    /** The inset on both sides or on the right only. */
    insetAt: z.enum(['both', 'right']),
    /** Parts of a structured abstract begin with a line of their own, or with a word in the line. */
    parts: z.enum(['line', 'run-in']),
  }),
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
    dropCap: z.number().int().min(RANGE.dropCap.min).max(RANGE.dropCap.max),
  }),
  headings: z.strictObject({
    /** 1.2, or with a point after it as in 1.2., or I, A, 1. */
    numbering: z.enum(['none', 'decimal', 'points', 'roman']),
    /** Headings the app adds after the body, such as that of the reference list: like a first-level heading, or always bold. */
    endings: z.enum(['same', 'bold']),
    h1: headingStyleSchema, h2: headingStyleSchema, h3: headingStyleSchema }),
  /** Numbered lists are cited by number, the others by author and year. */
  references: z.strictObject({
    /** A citation style that words citations and list. Null for the authors' wording and the plain forms below. `custom` is the one kept with the journal. */
    csl: z.enum([...STYLE_IDS, 'custom']).nullable(),
    numbering: z.enum(['brackets', 'none']), size: within(RANGE.smallSize), leading: within(RANGE.leading), gap: within(RANGE.paragraphGap),
    /** How numbers stand in the text, [1], raised or (1), and in the list, [1] or 1. */
    marks: z.enum(['brackets', 'superscript', 'parentheses']),
    label: z.enum(['brackets', 'points']),
    font: z.enum(['body', 'detail']),
  }),
  notes: z.strictObject({ size: within(RANGE.smallSize), rule: z.enum(['short', 'full', 'none']) }),
  captions: z.strictObject({ size: within(RANGE.smallSize), figureAlign: align, tableAlign: align, labelColor: tint,
    /** Figure 1, Figure 1. or Figure 1 | */
    label: z.enum(['plain', 'point', 'bar']),
    capitals: z.boolean(),
  }),
  tables: z.strictObject({
    size: within(RANGE.smallSize),
    /** Head and foot only, a fine line under every row, or a full grid. */
    lines: z.enum(['three', 'rows', 'grid']),
    weight: within(RANGE.tableRule),
    headFill: z.boolean(),
  }),
  equations: z.strictObject({ align, number: z.enum(['left', 'right']) }),
  masthead: z.strictObject({
    show: z.boolean(),
    /** Left aligned, logo beside the journal's name, centred, or on a coloured ground. */
    layout: z.enum(['left', 'split', 'center', 'band']),
    logoHeight: within(RANGE.logoHeightMm),
    titleSize: within(RANGE.headingSize),
    showTitle: z.boolean(),
    publisher: z.boolean(),
    issn: z.boolean(),
    issue: z.boolean(),
    doi: z.boolean(),
    /** In the split arrangement: ISSN, issue and DOI on the right, or under the journal's name. */
    facts: z.enum(['right', 'under']),
    rule: within(RANGE.ruleWidth),
    after: within(RANGE.titleGap),
  }),
  running: z.strictObject({
    size: within(RANGE.smallSize),
    color: z.enum(['muted', 'ink', 'accent']),
    pages: z.enum(['plain', 'dashes', 'total']),
    /** The editor's own wording, for the field `text`. */
    text: z.string().max(300),
    headerGap: within(RANGE.runningGapMm),
    footerGap: within(RANGE.runningGapMm),
  }),
  header: bandSchema,
  footer: bandSchema,
  first: z.strictObject({ header: z.enum(['none', 'same', 'own']), footer: z.enum(['none', 'same', 'own']), ownHeader: bandSchema, ownFooter: bandSchema }),
  /** Left-hand pages with a head and foot of their own; otherwise they follow the others, mirrored when pages face each other. */
  even: z.strictObject({ own: z.boolean(), header: bandSchema, footer: bandSchema }),
  fixed: z.array(fixedSchema).max(MAX_FIXED),
});
export type LayoutStyle = z.infer<typeof layoutStyleSchema>;

/**
 * The copy of a master that a project keeps. `style` is what its pages are set with. `inherited` is what the master prescribed
 * when it was applied, so the difference between the two is what was changed for this article alone.
 * Nothing here looks anything up in the library, so later versions of a master never move finished pages.
 */
export const masterSchema = z.strictObject({
  id: z.string().min(1).max(64),
  name: short,
  /** Version of the master and of the group standard below it. */
  version: z.number().int().min(1),
  standard: z.number().int().min(0),
  journal: journalSchema,
  style: layoutStyleSchema,
  inherited: layoutStyleSchema,
  logo: imageSchema.nullable(),
  publisherLogo: imageSchema.nullable(),
});
export type JournalMaster = z.infer<typeof masterSchema>;

/** Layout decisions about single parts of one article. They live beside the article, whose content they never touch. */
export const adjustmentSchema = z.strictObject({
  breakBefore: z.enum(['page', 'column']).optional(),
  /** On a figure or table: over all columns. */
  span: z.literal(true).optional(),
  /** On a figure or table: moves to the head or foot of a column, so the text around it closes up. */
  float: z.literal(true).optional(),
  /** On a figure or table: a page of its own, with the text going on around it. */
  ownPage: z.literal(true).optional(),
  /** Width of the images of a figure in millimetres. */
  width: z.number().min(5).max(450).optional(),
  /** On a first-level heading: this section stands in one column, on pages of its own. */
  columns: z.literal(1).optional(),
});
export type Adjustment = z.infer<typeof adjustmentSchema>;
/** By block id. */
export const adjustmentsSchema = z.record(z.string(), adjustmentSchema);
export type Adjustments = z.infer<typeof adjustmentsSchema>;
