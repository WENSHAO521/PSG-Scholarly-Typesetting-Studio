import { z } from 'zod';
import { emptyJournal, imageSchema, type Journal, type JournalProfile } from './journal';
import { layoutStyleSchema, type JournalMaster, type LayoutStyle } from './model';
import { STANDARD_STYLE, STANDARD_VERSION } from './standard';

/**
 * Three levels decide how an article looks:
 *   the group standard   every value there is
 *   a master             only what it prescribes differently
 *   the article          only what was changed for it alone
 * Each level stores differences, so a change further up reaches everything that does not say otherwise.
 */

type Partly<T> = T extends readonly unknown[] ? T : T extends object ? { [K in keyof T]?: Partly<T[K]> | undefined } : T;
export type Overrides = Partly<LayoutStyle>;

const isPlain = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** A plain copy. Unlike structuredClone it also takes values that are being edited. */
export function copyOf<T>(value: T): T {
  if (Array.isArray(value)) return value.map(copyOf) as T;
  return isPlain(value) ? (Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, copyOf(inner)])) as T) : value;
}
const same = (a: unknown, b: unknown): boolean => a === b || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));

/** Lists count as one value. */
export function applyOverrides(base: LayoutStyle, overrides: Overrides): LayoutStyle {
  const merge = (under: unknown, over: unknown): unknown => {
    if (over === undefined) return copyOf(under);
    if (!isPlain(under) || !isPlain(over)) return copyOf(over);
    return Object.fromEntries(Object.keys(under).map((key) => [key, merge(under[key], over[key])]));
  };
  return merge(base, overrides) as LayoutStyle;
}

/** What `style` says differently from `base`. */
export function differences(base: LayoutStyle, style: LayoutStyle): Overrides {
  const compare = (under: unknown, over: unknown): unknown => {
    if (!isPlain(under) || !isPlain(over)) return same(under, over) ? undefined : copyOf(over);
    const entries = Object.keys(over).flatMap((key) => {
      const value = compare(under[key], over[key]);
      return value === undefined ? [] : [[key, value] as const];
    });
    return entries.length ? Object.fromEntries(entries) : undefined;
  };
  return (compare(base, style) ?? {}) as Overrides;
}

/** Names of the values that are overridden, such as `page.margins.top`. */
export function overriddenPaths(overrides: Overrides): string[] {
  const walk = (value: unknown, path: string): string[] => (isPlain(value) ? Object.entries(value).flatMap(([key, inner]) => walk(inner, path ? `${path}.${key}` : key)) : value === undefined ? [] : [path]);
  return walk(overrides, '');
}

export const at = (style: unknown, path: string): unknown => path.split('.').reduce<unknown>((value, key) => (isPlain(value) ? value[key] : undefined), style);
/** Takes one value, or everything below a group such as `headings.h1`, back from `source`. */
export function restore(style: LayoutStyle, source: LayoutStyle, path: string): void {
  const keys = path.split('.');
  const last = keys.pop()!;
  const parent = keys.length ? at(style, keys.join('.')) : style;
  if (isPlain(parent)) parent[last] = copyOf(at(source, path));
}

/** The style schema with every value optional, for what a master stores. */
function partly(schema: z.core.$ZodType): z.ZodType {
  if (!(schema instanceof z.ZodObject)) return schema as z.ZodType;
  return z.strictObject(Object.fromEntries(Object.entries(schema.shape as Record<string, z.core.$ZodType>).map(([key, inner]) => [key, partly(inner).optional()])));
}
export const overridesSchema = partly(layoutStyleSchema) as z.ZodType<Overrides>;

export const MAX_MASTER_VERSION = 1_000_000;
export const templateSchema = z.strictObject({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(1_000),
  description: z.string().max(2_000),
  /** Goes up by one each time the master is saved. */
  version: z.number().int().min(1).max(MAX_MASTER_VERSION),
  updatedAt: z.number().int().nonnegative(),
  /** The master this one was copied from. */
  basedOn: z.string().max(64).nullable(),
  overrides: overridesSchema,
  /** Used where the journal has no images of its own. */
  logo: imageSchema.nullable(),
  publisherLogo: imageSchema.nullable(),
});
export type Template = z.infer<typeof templateSchema>;

/** The group standard as an editor has set it. Without changes it is the one that comes with the app. */
export const standardSchema = z.strictObject({ version: z.number().int().min(0), updatedAt: z.number().int().nonnegative(), overrides: overridesSchema });
export type GroupStandard = z.infer<typeof standardSchema>;
export const DEFAULT_STANDARD: GroupStandard = { version: 0, updatedAt: 0, overrides: {} };

export const standardStyle = (standard: GroupStandard): LayoutStyle => applyOverrides(STANDARD_STYLE, standard.overrides);
export const standardVersion = (standard: GroupStandard) => STANDARD_VERSION + standard.version;
export const templateStyle = (template: Pick<Template, 'overrides'>, standard: GroupStandard): LayoutStyle => applyOverrides(standardStyle(standard), template.overrides);

/** Colour, fonts and way of citing that a journal keeps whichever master an article uses. */
function withBrand(style: LayoutStyle, journal: Journal): LayoutStyle {
  const { brand, citations, citationStyle } = journal;
  const next = copyOf(style);
  if (brand.accent) next.accent = brand.accent;
  if (brand.body) next.fonts.body = brand.body;
  if (brand.heading) next.fonts.heading = brand.heading;
  if (citations) next.references.numbering = citations;
  // A journal that only says brackets or none means the plain forms.
  if (citationStyle || citations) next.references.csl = citationStyle;
  return next;
}

export type Identity = Pick<JournalProfile, 'journal' | 'logo' | 'publisherLogo'>;
export const NO_IDENTITY: Identity = { journal: emptyJournal(), logo: null, publisherLogo: null };

/** The copy a project keeps. `changes` are the article's own, kept when its master or journal changes. */
export function instantiate(template: Template, standard: GroupStandard = DEFAULT_STANDARD, identity: Identity = NO_IDENTITY, changes: Overrides = {}): JournalMaster {
  const inherited = withBrand(templateStyle(template, standard), identity.journal);
  return copyOf({
    id: template.id,
    name: template.name,
    version: template.version,
    standard: standardVersion(standard),
    journal: identity.journal,
    style: applyOverrides(inherited, changes),
    inherited,
    logo: identity.logo ?? template.logo,
    publisherLogo: identity.publisherLogo ?? template.publisherLogo,
  });
}

/** The same design under another journal. `plain` is the master without any journal, for what the former journal had replaced. */
export function rebrand(master: JournalMaster, identity: Identity, plain: LayoutStyle | null, images: Pick<Template, 'logo' | 'publisherLogo'> | null): JournalMaster {
  const inherited = copyOf(master.inherited);
  const former = master.journal;
  if (plain) {
    if (former.brand.accent) inherited.accent = plain.accent;
    if (former.brand.body) inherited.fonts.body = plain.fonts.body;
    if (former.brand.heading) inherited.fonts.heading = plain.fonts.heading;
    if (former.citations) inherited.references.numbering = plain.references.numbering;
    if (former.citations || former.citationStyle) inherited.references.csl = plain.references.csl;
  }
  const next = withBrand(inherited, identity.journal);
  return copyOf({ ...master, journal: identity.journal, inherited: next, style: applyOverrides(next, articleChanges(master)), logo: identity.logo ?? images?.logo ?? null, publisherLogo: identity.publisherLogo ?? images?.publisherLogo ?? null });
}

/** What was changed for this article alone. */
export const articleChanges = (master: JournalMaster): Overrides => differences(master.inherited, master.style);
