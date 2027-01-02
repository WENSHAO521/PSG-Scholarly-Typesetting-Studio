import { create } from 'zustand';
import { newId } from '../document/model';
import { t } from '../i18n';
import { emptyJournal, type JournalProfile } from '../master/journal';
import type { JournalMaster, LayoutStyle } from '../master/model';
import { adopt, type MasterFile } from '../master/file';
import { isPreset, PRESETS } from '../master/presets';
import { articleChanges, DEFAULT_STANDARD, differences, instantiate, NO_IDENTITY, rebrand, standardStyle, standardVersion, templateStyle, type GroupStandard, type Identity, type Template } from '../master/template';
import type { Resource } from '../resources/resource';
import { deleteJournal, deleteTemplate, listJournals, listTemplates, loadStandard, saveJournal, saveResources, saveStandard, saveTemplate } from '../storage/db';
import { resourcesInUse } from './session';
import { useEditor } from './store';

/** The masters, journals and group standard of this browser. Open projects only ever hold copies of them. */
interface Library {
  templates: Template[];
  journals: JournalProfile[];
  standard: GroupStandard;
  ready: boolean;
}
export const useLibrary = create<Library>(() => ({ templates: [], journals: [], standard: DEFAULT_STANDARD, ready: false }));

/** Another tab may have changed the library, so it is read again whenever it comes into view. */
export async function loadLibrary(): Promise<void> {
  const [templates, journals, standard] = await Promise.all([listTemplates(), listJournals(), loadStandard()]);
  useLibrary.setState({ templates, journals, standard, ready: true });
}

export const allTemplates = ({ templates }: Pick<Library, 'templates'>): Template[] => [...PRESETS, ...templates];
export const findTemplate = (id: string | null | undefined, library: Pick<Library, 'templates'> = useLibrary.getState()) => allTemplates(library).find((m) => m.id === id);

/** A name that no other master has. */
export function freeName(name: string): string {
  const taken = new Set(useLibrary.getState().templates.map((m) => m.name));
  if (!taken.has(name)) return name;
  for (let n = 2; ; n += 1) if (!taken.has(`${name} ${n}`)) return `${name} ${n}`;
}

// ---------------------------------------------------------------- masters

export async function keepTemplate(template: Template): Promise<Template> {
  await saveTemplate(template);
  await loadLibrary();
  return template;
}

export const makeTemplate = (name: string, from: Pick<Template, 'id' | 'overrides' | 'logo' | 'publisherLogo'> & Partial<Template> | null): Template => ({
  id: newId(),
  name: freeName(name),
  description: from?.description ?? '',
  version: 1,
  updatedAt: Date.now(),
  basedOn: from?.id ?? null,
  overrides: structuredClone(from?.overrides ?? {}),
  logo: from?.logo ?? null,
  publisherLogo: from?.publisherLogo ?? null,
});

/** The next version of a master. Its number is never used twice, even if another tab saved one in between. */
export async function saveNextVersion(template: Template): Promise<Template> {
  const newest = (await listTemplates()).find((m) => m.id === template.id);
  return keepTemplate({ ...template, version: Math.max(template.version, newest?.version ?? 0) + 1, updatedAt: Date.now() });
}

export async function removeTemplate(id: string): Promise<void> {
  await deleteTemplate(id, await resourcesInUse());
  await loadLibrary();
}

export async function saveGroupStandard(style: LayoutStyle | null): Promise<GroupStandard> {
  const { standard } = useLibrary.getState();
  const next: GroupStandard = { version: standard.version + 1, updatedAt: Date.now(), overrides: style ? differences(standardStyle(DEFAULT_STANDARD), style) : {} };
  await saveStandard(next);
  await loadLibrary();
  return next;
}

// --------------------------------------------------------------- journals

export async function keepJournal(profile: JournalProfile): Promise<JournalProfile> {
  const next = { ...profile, updatedAt: Date.now(), journal: { ...profile.journal, profile: profile.id } };
  await saveJournal(next);
  await loadLibrary();
  return next;
}
export const makeJournal = (): JournalProfile => {
  const id = newId();
  return { id, updatedAt: Date.now(), journal: { ...emptyJournal(), profile: id }, logo: null, publisherLogo: null };
};
export async function removeJournal(id: string): Promise<void> {
  await deleteJournal(id, await resourcesInUse());
  await loadLibrary();
}

// ------------------------------------------------------- the open project

const identityOf = (master: JournalMaster): Identity => ({ journal: master.journal, logo: master.logo, publisherLogo: master.publisherLogo });

/** One undoable step, and the article keeps what was changed for it alone only when `keep` says so. */
function put(make: (master: JournalMaster) => JournalMaster) {
  useEditor.getState().edit(`master.apply.${Date.now()}`, (draft) => void (draft.master = make(draft.master)));
}

/** Another design for the same article. Its text, structure and the journal it belongs to stay as they are. */
export function applyTemplate(template: Template, options: { keep?: boolean } = {}): void {
  const { standard, templates } = useLibrary.getState();
  put((master) => {
    // Images that came with the former master go with it; those of the journal or the article stay.
    const former = allTemplates({ templates }).find((m) => m.id === master.id);
    const own = identityOf(master);
    const identity = { ...own, logo: own.logo?.resource === former?.logo?.resource ? null : own.logo, publisherLogo: own.publisherLogo?.resource === former?.publisherLogo?.resource ? null : own.publisherLogo };
    return instantiate(template, standard, identity, options.keep ? articleChanges(master) : {});
  });
}

/** Sections carry the master their articles are set with. */
export function applyJournal(profile: JournalProfile | null, sectionId: string | null = null): void {
  const { standard } = useLibrary.getState();
  const section = profile?.journal.sections.find((s) => s.id === sectionId);
  useEditor.getState().edit(`master.journal.${Date.now()}`, (draft) => {
    const wanted = findTemplate(section?.master ?? profile?.journal.master);
    const identity = profile ?? NO_IDENTITY;
    const current = findTemplate(draft.master.id);
    // The version the article was set with stays: a journal changes its name and colours, not the layout.
    draft.master = wanted && wanted.id !== draft.master.id ? instantiate(wanted, standard, identity) : rebrand(draft.master, identity, current ? templateStyle(current, standard) : null, current ?? null);
    draft.section = section?.id ?? null;
    if (section?.type) draft.article.type = section.type;
  });
}

/** Whether the library holds a newer version than the article uses. Nothing changes until someone asks for it. */
export function newerVersion(master: JournalMaster, { templates, standard }: Pick<Library, 'templates' | 'standard'>): Template | null {
  const template = findTemplate(master.id, { templates });
  return template && (template.version > master.version || standardVersion(standard) > master.standard) ? template : null;
}

// ---------------------------------------------------------------- exchange

export async function importMaster(file: MasterFile, resources: readonly Resource[], options: Parameters<typeof adopt>[2]): Promise<Template> {
  const { standard, templates } = useLibrary.getState();
  const { template, journal } = adopt(file, standard, options);
  const existing = templates.find((m) => m.id === template.id);
  await saveResources(resources);
  if (journal) await saveJournal({ ...journal, id: options.asCopy ? newId() : journal.id, updatedAt: Date.now() });
  // Replacing continues the count, so articles set with the former one are told of a newer version.
  return keepTemplate({ ...template, name: options.asCopy ? freeName(template.name) : template.name, version: existing ? Math.max(existing.version + 1, template.version) : template.version, updatedAt: Date.now() });
}

export const templateName = (template: Pick<Template, 'id' | 'name'>) => (isPreset(template.id) ? t(`master.${template.id}` as 'master.builtin:a01') : template.name);
