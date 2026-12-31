import { z } from 'zod';
import { resourceIdSchema } from '../resources/resource';

/** The journal master: journal identity plus every layout decision. It holds no article content. */

export const FONT_IDS = ['source-serif', 'eb-garamond', 'source-sans'] as const;
export const fontIdSchema = z.enum(FONT_IDS);
export type FontId = z.infer<typeof fontIdSchema>;

export const RUNNING_FIELDS = ['none', 'journal', 'issue', 'title', 'authors', 'page', 'doi'] as const;
export const runningFieldSchema = z.enum(RUNNING_FIELDS);
export type RunningField = z.infer<typeof runningFieldSchema>;

const short = z.string().max(1_000);
/** Limits are shared by the file schema and the property panel, so the panel cannot produce a file that will not open. */
export const RANGE = {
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
    size: z.literal('A4'),
    margins: z.strictObject({ top: within(RANGE.marginMm), bottom: within(RANGE.marginMm), left: within(RANGE.marginMm), right: within(RANGE.marginMm) }),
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
