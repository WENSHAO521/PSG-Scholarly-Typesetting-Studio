import { z } from 'zod';
import { newId } from '../document/model';
import { FONTS, isLocal, localFamily } from '../fonts/catalog';
import { embeddingOf, useFonts } from '../fonts/local';
import { fileName, parsed, ProjectFileError, readContainer, writeContainer, type Format } from '../files/container';
import { completeProfile, completeStyle } from '../project/migrate';
import type { Resource } from '../resources/resource';
import { type BuiltInFont, type FontId } from './font-id';
import { profileSchema, type BrandImage, type JournalProfile } from './journal';
import { layoutStyleSchema } from './model';
import { applyOverrides, differences, standardStyle, standardVersion, templateSchema, type GroupStandard, type Template } from './template';

/**
 * .psgmst master files: one master, the group standard it was made on, the images it uses, and optionally the journal it belongs to.
 * They use the container of project files. Fonts are named with what is known of their licence, and never included.
 */
export const MASTER_EXTENSION = '.psgmst';
export const MASTER_SCHEMA = 3;
const FORMAT: Format = { name: 'psgmst', version: 1, content: 'master.json', extension: MASTER_EXTENSION, mime: 'application/vnd.psg.mst+zip' };

const fontSchema = z.strictObject({
  id: z.string().max(210),
  family: z.string().max(200),
  /** Bundled with the app, or added by whoever made the master. */
  source: z.enum(['bundled', 'added']),
  copyright: z.string().max(4_000),
  license: z.string().max(4_000),
  embedding: z.string().max(40),
});
export type NeededFont = z.infer<typeof fontSchema>;

const masterFileSchema = z.strictObject({
  schema: z.literal(MASTER_SCHEMA),
  template: templateSchema,
  standard: z.strictObject({ version: z.number().int().min(0), style: layoutStyleSchema }),
  journal: profileSchema.nullable(),
  fonts: z.array(fontSchema).max(20),
});
export type MasterFile = z.infer<typeof masterFileSchema>;

const imagesOf = (...owners: ({ logo: BrandImage | null; publisherLogo: BrandImage | null } | null)[]) => [...new Set(owners.flatMap((o) => [o?.logo, o?.publisherLogo]).flatMap((i) => (i ? [i.resource] : [])))];
export const templateImages = (template: Template) => imagesOf(template);
export const masterFileImages = ({ template, journal }: Pick<MasterFile, 'template' | 'journal'>) => imagesOf(template, journal);

/** The fonts of the TeX Gyre project; all others that come with the app are under the SIL licence. */
const GUST: ReadonlySet<BuiltInFont> = new Set<BuiltInFont>(['termes', 'pagella', 'heros', 'heros-condensed']);

/** Fonts a master asks for, with the licence facts that the font files themselves state. */
export function neededFonts(ids: readonly (FontId | null)[]): NeededFont[] {
  const { families } = useFonts.getState();
  return [...new Set(ids)].flatMap((id): NeededFont[] => {
    if (!id) return [];
    if (!isLocal(id)) return [{ id, family: FONTS[id as BuiltInFont].family, source: 'bundled', copyright: '', license: GUST.has(id as BuiltInFont) ? 'GUST Font License' : 'SIL Open Font License 1.1', embedding: 'installable' }];
    const face = families.get(localFamily(id))?.faces[0];
    return [{ id, family: localFamily(id), source: 'added', copyright: (face?.copyright ?? '').slice(0, 4_000), license: (face?.license ?? '').slice(0, 4_000), embedding: face ? embeddingOf(face) : 'unknown' }];
  });
}

export async function writeMasterFile(template: Template, standard: GroupStandard, journal: JournalProfile | null, resources: readonly Resource[]): Promise<Uint8Array<ArrayBuffer>> {
  const base = standardStyle(standard);
  const style = applyOverrides(base, template.overrides);
  const brand = journal?.journal.brand;
  const file: MasterFile = { schema: MASTER_SCHEMA, template, standard: { version: standardVersion(standard), style: base }, journal, fonts: neededFonts([style.fonts.body, style.fonts.heading, style.fonts.title, style.fonts.detail, brand?.body ?? null, brand?.heading ?? null]) };
  return writeContainer(FORMAT, masterFileSchema.parse(file), masterFileImages(file), resources);
}

/** Earlier files state the group standard and the journal without the settings that came later. */
function migrated(raw: unknown): unknown {
  const file = raw as { schema?: unknown; standard?: { style?: unknown }; journal?: unknown } | null;
  return (file?.schema === 1 || file?.schema === 2) && file.standard ? { ...file, schema: MASTER_SCHEMA, standard: { ...file.standard, style: completeStyle(file.standard.style) }, journal: completeProfile(file.journal) } : raw;
}

export async function readMasterFile(bytes: Uint8Array): Promise<{ file: MasterFile; resources: Resource[] }> {
  const { value, resources } = await readContainer(
    FORMAT,
    bytes,
    (raw) => {
      if (typeof raw === 'object' && raw !== null && 'schema' in raw && typeof raw.schema === 'number' && raw.schema > MASTER_SCHEMA) throw new ProjectFileError('newer', 'master schema');
      return parsed(masterFileSchema, migrated(raw));
    },
    masterFileImages,
  );
  return { file: value, resources };
}

/** Fonts that are not in this browser, each of which needs a file or a substitute. */
export const missingFonts = (file: MasterFile) => file.fonts.filter((f) => f.source === 'added' && !useFonts.getState().families.has(f.family));

/**
 * The master as this library can keep it. Where the two group standards differ, the difference becomes part of the master,
 * so it looks the same as where it was made. `substitutes` replace fonts by id.
 */
export function adopt(file: MasterFile, standard: GroupStandard, options: { asCopy: boolean; substitutes?: ReadonlyMap<string, FontId> }): { template: Template; journal: JournalProfile | null } {
  const style = applyOverrides(file.standard.style, file.template.overrides);
  const swap = (font: FontId): FontId => options.substitutes?.get(font) ?? font;
  const { body, heading, title, detail } = style.fonts;
  style.fonts = { body: swap(body), heading: swap(heading), title: title && swap(title), detail: detail && swap(detail) };
  const template = { ...file.template, overrides: differences(standardStyle(standard), style), ...(options.asCopy ? { id: newId(), version: 1, basedOn: file.template.id } : {}) };
  const journal = file.journal && structuredClone(file.journal);
  if (journal) {
    const { brand } = journal.journal;
    brand.body = brand.body && swap(brand.body);
    brand.heading = brand.heading && swap(brand.heading);
    if (options.asCopy && journal.journal.master === file.template.id) journal.journal.master = template.id;
    for (const section of journal.journal.sections) if (options.asCopy && section.master === file.template.id) section.master = template.id;
  }
  return { template, journal };
}

export const masterFileName = (name: string) => fileName(name, MASTER_EXTENSION);
export const MASTER_MIME = FORMAT.mime;
