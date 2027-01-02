import { z } from 'zod';
import { ARTICLE_TYPES, LICENSES, STATEMENT_KINDS } from '../document/model';
import { resourceIdSchema } from '../resources/resource';
import { MAX_STYLE_SIZE, STYLE_IDS } from '../citation/list';
import { fontIdSchema } from './font-id';

/** What belongs to a journal whatever its pages look like: its identity, and the rules its articles are published by. */

const short = z.string().max(1_000);
/** An image in the resource store, by content hash, with its pixel size so layout does not need the bytes. */
export const imageSchema = z.strictObject({ resource: resourceIdSchema, width: z.number().int().min(1).max(20_000), height: z.number().int().min(1).max(20_000) });
export type BrandImage = z.infer<typeof imageSchema>;

export const IDENTIFIER_SCHEMES = ['doi', 'handle', 'ark', 'none'] as const;
export const DATE_KINDS = ['received', 'revised', 'accepted', 'published'] as const;
export const DATE_FORMATS = ['as-entered', 'iso', 'long'] as const;

/** A column of the journal, with the kind of article it takes and the master it is set with. */
const sectionSchema = z.strictObject({ id: z.string().min(1).max(64), name: short, type: z.enum(ARTICLE_TYPES).nullable(), master: z.string().max(64).nullable() });
export type JournalSection = z.infer<typeof sectionSchema>;

/** `show: false` keeps a statement off the page, never out of the article. */
const statementRuleSchema = z.strictObject({ show: z.boolean(), requiredFor: z.array(z.enum(ARTICLE_TYPES)) });
export type StatementRule = z.infer<typeof statementRuleSchema>;

export const journalSchema = z.strictObject({
  /** The profile this was copied from; null when the details were only entered in the article. */
  profile: z.string().min(1).max(64).nullable(),
  title: short,
  abbreviation: short,
  publisher: short,
  issn: short,
  eissn: short,
  website: short,
  brand: z.strictObject({ accent: z.string().regex(/^#[0-9a-f]{6}$/).nullable(), body: fontIdSchema.nullable(), heading: fontIdSchema.nullable() }),
  citations: z.enum(['brackets', 'none']).nullable(),
  /** The journal's citation style, over that of its master, and a CSL file of its own. */
  citationStyle: z.enum([...STYLE_IDS, 'custom']).nullable(),
  customStyle: z.strictObject({ title: short, kind: z.enum(['author-date', 'numeric', 'note']), xml: z.string().max(MAX_STYLE_SIZE) }).nullable(),
  /** Articles are found by their pages in an issue, or by a number of their own. */
  locator: z.enum(['pages', 'number']),
  /** Wording of volume and issue, with {volume}, {issue} and {year}; empty for the usual wording of the article's language. */
  issuePattern: short,
  identifier: z.strictObject({ scheme: z.enum(IDENTIFIER_SCHEMES), prefix: short, required: z.boolean() }),
  rights: z.strictObject({ license: z.enum(LICENSES), licenseText: short, copyright: short }),
  dates: z.strictObject({ show: z.array(z.enum(DATE_KINDS)), format: z.enum(DATE_FORMATS) }),
  statements: z.partialRecord(z.enum(STATEMENT_KINDS), statementRuleSchema),
  master: z.string().max(64).nullable(),
  sections: z.array(sectionSchema).max(100),
});
export type Journal = z.infer<typeof journalSchema>;

/** The publisher of every journal that names no other. */
export const DEFAULT_PUBLISHER = 'Panorama Scholarly Group Limited';

export const emptyJournal = (): Journal => ({
  profile: null,
  title: '',
  abbreviation: '',
  publisher: DEFAULT_PUBLISHER,
  issn: '',
  eissn: '',
  website: '',
  brand: { accent: null, body: null, heading: null },
  citations: null,
  citationStyle: null,
  customStyle: null,
  locator: 'pages',
  issuePattern: '',
  identifier: { scheme: 'doi', prefix: '', required: false },
  rights: { license: '', licenseText: '', copyright: '' },
  dates: { show: [...DATE_KINDS], format: 'as-entered' },
  statements: {},
  master: null,
  sections: [],
});

/** A journal kept in this browser. Projects copy `journal`, and never follow later changes by themselves. */
export const profileSchema = z.strictObject({
  id: z.string().min(1).max(64),
  updatedAt: z.number().int().nonnegative(),
  journal: journalSchema,
  logo: imageSchema.nullable(),
  publisherLogo: imageSchema.nullable(),
});
export type JournalProfile = z.infer<typeof profileSchema>;
