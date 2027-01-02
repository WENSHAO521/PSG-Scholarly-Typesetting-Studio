import { createStore, del, get, promisifyRequest, set, setMany } from 'idb-keyval';
import { inlineText, newId } from '../document/model';
import { profileSchema, type JournalProfile } from '../master/journal';
import { masterSchema } from '../master/model';
import { DEFAULT_STANDARD, differences, standardSchema, standardStyle, templateSchema, type GroupStandard, type Template } from '../master/template';
import { completeProfile, migrateMaster, migrateProject } from '../project/migrate';
import { projectResources, projectSchema, type Project } from '../project/model';
import type { Resource } from '../resources/resource';
import type { FontFace } from '../typeset/protocol';

/**
 * Everything the user makes stays in this browser's IndexedDB. One key per record:
 *   project:<id>          the project
 *   version:<id>:<time>   an earlier state of a project, for recovery
 *   template:<id>         a master the user made, in its newest version
 *   template-version:<id>:<version>  each version of it that was saved
 *   journal:<id>          a journal profile
 *   standard:group        what the user changed in the group standard
 *   master:<id>           a master saved before masters had levels; turned into the records above when masters are first listed
 *   resource:<id>         a binary resource, by content hash
 *   font:<id>             a font file the user added, by content hash
 * Records are validated on the way out, so a damaged record is reported and never reaches the editor.
 */
const store = createStore('psg-scholarly-typesetting-studio', 'records');
const PROJECT = 'project:';
const VERSION = 'version:';
const MASTER = 'master:';
const TEMPLATE = 'template:';
const TEMPLATE_VERSION = 'template-version:';
const JOURNAL = 'journal:';
const STANDARD = 'standard:group';
/** Earlier versions kept per master. */
const MAX_TEMPLATE_VERSIONS = 50;
const RESOURCE = 'resource:';
const FONT = 'font:';
/** Earlier states kept per project. */
const MAX_VERSIONS = 12;

export interface ProjectSummary {
  id: string;
  name: string;
  title: string;
  updatedAt: number;
  /** The record exists but cannot be read by this version. */
  damaged: boolean;
}

const range = (prefix: string) => IDBKeyRange.bound(prefix, `${prefix}\uffff`);
/** Keys only, so listing never loads images or manuscripts. */
const keys = (prefix: string): Promise<string[]> => store('readonly', async (s) => ((await promisifyRequest(s.getAllKeys(range(prefix)))) as string[]).map((key) => key.slice(prefix.length)));
const records = (prefix: string): Promise<[string, unknown][]> =>
  store('readonly', async (s) => {
    const [names, values] = await Promise.all([promisifyRequest(s.getAllKeys(range(prefix))), promisifyRequest(s.getAll(range(prefix)) as IDBRequest<unknown[]>)]);
    return names.map((key, i) => [(key as string).slice(prefix.length), values[i]]);
  });

const readProject = (value: unknown) => projectSchema.safeParse(migrateProject(value));

export async function listProjects(): Promise<ProjectSummary[]> {
  const summaries = (await records(PROJECT)).map(([id, value]) => {
    const parsed = readProject(value);
    if (parsed.success) return { id, name: parsed.data.name, title: inlineText(parsed.data.article.title), updatedAt: parsed.data.updatedAt, damaged: false };
    const raw = value as { name?: unknown; updatedAt?: unknown } | null;
    return { id, name: typeof raw?.name === 'string' ? raw.name : id, title: '', updatedAt: typeof raw?.updatedAt === 'number' ? raw.updatedAt : 0, damaged: true };
  });
  return summaries.sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Null when there is no such project; throws when the record is damaged. */
export async function loadProject(id: string): Promise<Project | null> {
  const value = await get(PROJECT + id, store);
  return value === undefined ? null : projectSchema.parse(migrateProject(value));
}

/** Commits at once instead of waiting for the write to be reported back: a page that is just closing gets no further turn. */
export const saveProject = (project: Project): Promise<void> =>
  store('readwrite', (s) => {
    s.put(project, PROJECT + project.id);
    s.transaction.commit();
    return promisifyRequest(s.transaction);
  });

/** Resources that an open editor can still reach through undo; null when that cannot be known, and then none are removed. */
export type ResourcesInUse = Iterable<string> | null;

export async function deleteProject(id: string, keep: ResourcesInUse = []): Promise<void> {
  await del(PROJECT + id, store);
  await Promise.all((await keys(`${VERSION}${id}:`)).map((time) => del(`${VERSION}${id}:${time}`, store)));
  await removeUnusedResources(keep);
}

// --------------------------------------------------------------- versions

/** Keeps a state of the project for later. The oldest ones make room. */
export async function saveVersion(project: Project): Promise<void> {
  const prefix = `${VERSION}${project.id}:`;
  await set(`${prefix}${String(project.updatedAt).padStart(15, '0')}`, project, store);
  const times = await keys(prefix);
  await Promise.all(times.slice(0, -MAX_VERSIONS).map((time) => del(prefix + time, store)));
}

/** Readable earlier states, newest first. */
export async function listVersions(id: string): Promise<Project[]> {
  return (await records(`${VERSION}${id}:`)).flatMap(([, value]) => {
    const parsed = readProject(value);
    return parsed.success ? [parsed.data] : [];
  }).reverse();
}

// ---------------------------------------------------------------- masters

const read = <T>(prefix: string, schema: { safeParse: (value: unknown) => { success: true; data: T } | { success: false } }): Promise<T[]> =>
  records(prefix).then((all) => all.flatMap(([, value]) => {
    const parsed = schema.safeParse(value);
    return parsed.success ? [parsed.data] : [];
  }));

/**
 * Masters saved by earlier versions held the journal's identity as well. Each becomes a master and, where it named a journal, a journal profile.
 * A record that cannot be read stays where it is.
 */
async function upgradeMasters(): Promise<void> {
  for (const [id, value] of await records(MASTER)) {
    const parsed = masterSchema.safeParse(migrateMaster(value));
    if (!parsed.success) continue;
    const { name, style, journal, logo } = parsed.data;
    const now = Date.now();
    const template: Template = { id, name: name.trim() || id, description: '', version: 1, updatedAt: now, basedOn: null, overrides: differences(standardStyle(DEFAULT_STANDARD), style), logo, publisherLogo: null };
    const named = Boolean(journal.title.trim() || journal.issn.trim() || journal.eissn.trim());
    const profile: JournalProfile = { id: newId(), updatedAt: now, journal: { ...journal, master: id }, logo, publisherLogo: null };
    await store('readwrite', (s) => {
      s.put(template, TEMPLATE + id);
      if (named) s.put(profile, JOURNAL + profile.id);
      s.delete(MASTER + id);
      return promisifyRequest(s.transaction);
    });
  }
}

let upgrade: Promise<void> | null = null;
export async function listTemplates(): Promise<Template[]> {
  upgrade ??= upgradeMasters();
  await upgrade.catch((error: unknown) => console.error('Masters of an earlier version could not be converted', error));
  return (await read(TEMPLATE, templateSchema)).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Writes the master and keeps this version of it for later. With `next` its number follows the newest one there is;
 * reading and writing in one transaction keeps two tabs from giving the same number to two designs.
 */
export async function saveTemplate(template: Template, options: { next?: boolean } = {}): Promise<Template> {
  const old = (await keys(`${TEMPLATE_VERSION}${template.id}:`)).slice(0, -(MAX_TEMPLATE_VERSIONS - 1));
  let saved = template;
  await store('readwrite', async (s) => {
    if (options.next) {
      const newest = (await promisifyRequest(s.get(TEMPLATE + template.id) as IDBRequest<{ version?: number } | undefined>))?.version ?? 0;
      saved = { ...template, version: Math.max(template.version, newest) + 1 };
    }
    s.put(saved, TEMPLATE + template.id);
    s.put(saved, `${TEMPLATE_VERSION}${template.id}:${String(saved.version).padStart(8, '0')}`);
    for (const n of old) s.delete(`${TEMPLATE_VERSION}${template.id}:${n}`);
    return promisifyRequest(s.transaction);
  });
  return saved;
}

/** Every image that a version of each master has carried, so that an article's logo can be told from its master's. */
export async function templateImageHistory(): Promise<Map<string, Set<string>>> {
  const all = new Map<string, Set<string>>();
  for (const { id, logo, publisherLogo } of await read(TEMPLATE_VERSION, templateSchema)) {
    const images = all.get(id) ?? new Set();
    for (const image of [logo, publisherLogo]) if (image) images.add(image.resource);
    all.set(id, images);
  }
  return all;
}

/** Saved versions of a master, newest first. */
export const listTemplateVersions = async (id: string): Promise<Template[]> => (await read(`${TEMPLATE_VERSION}${id}:`, templateSchema)).reverse();

export async function deleteTemplate(id: string, keep: ResourcesInUse = []): Promise<void> {
  await store('readwrite', (s) => {
    s.delete(TEMPLATE + id);
    s.delete(range(`${TEMPLATE_VERSION}${id}:`));
    return promisifyRequest(s.transaction);
  });
  await removeUnusedResources(keep);
}

const storedProfile = { safeParse: (value: unknown) => profileSchema.safeParse(completeProfile(value)) };
export const listJournals = async (): Promise<JournalProfile[]> => (await read(JOURNAL, storedProfile)).sort((a, b) => a.journal.title.localeCompare(b.journal.title));
export const saveJournal = (profile: JournalProfile): Promise<void> => set(JOURNAL + profile.id, profile, store);
export async function deleteJournal(id: string, keep: ResourcesInUse = []): Promise<void> {
  await del(JOURNAL + id, store);
  await removeUnusedResources(keep);
}

export async function loadStandard(): Promise<GroupStandard> {
  const parsed = standardSchema.safeParse(await get(STANDARD, store));
  return parsed.success ? parsed.data : DEFAULT_STANDARD;
}
export const saveStandard = (standard: GroupStandard): Promise<void> => set(STANDARD, standard, store);

// -------------------------------------------------------------- resources

export const saveResource = (resource: Resource): Promise<void> => set(RESOURCE + resource.id, resource, store);
/** All or none, so an import never leaves some of its images behind. */
export const saveResources = (resources: readonly Resource[]): Promise<void> => setMany(resources.map((r) => [RESOURCE + r.id, r]), store);

export const loadResource = (id: string): Promise<Resource | undefined> => get<Resource>(RESOURCE + id, store);

export async function loadResources(ids: readonly string[]): Promise<Resource[]> {
  const found = await Promise.all(ids.map(loadResource));
  return found.filter((r): r is Resource => r !== undefined);
}

/**
 * Runs only when a project, master or journal is deleted. If any record cannot be read, nothing is removed:
 * its resources are unknown. Whatever is left behind goes with the next deletion.
 */
async function removeUnusedResources(keep: ResourcesInUse): Promise<void> {
  if (!keep) return;
  const [projects, versions, old, templates, templateVersions, journals, resources] = await Promise.all([records(PROJECT), records(VERSION), records(MASTER), records(TEMPLATE), records(TEMPLATE_VERSION), records(JOURNAL), keys(RESOURCE)]);
  const used = new Set(keep);
  for (const [, value] of [...projects, ...versions]) {
    const parsed = readProject(value);
    if (!parsed.success) return;
    projectResources(parsed.data).forEach((id) => used.add(id));
  }
  for (const [schema, list] of [[masterSchema, old.map(([id, value]) => [id, migrateMaster(value)] as const)], [templateSchema, [...templates, ...templateVersions]], [storedProfile, journals]] as const) {
    for (const [, value] of list) {
      const parsed = schema.safeParse(value);
      if (!parsed.success) return;
      for (const image of [parsed.data.logo, parsed.data.publisherLogo]) if (image) used.add(image.resource);
    }
  }
  await Promise.all(resources.filter((id) => !used.has(id)).map((id) => del(RESOURCE + id, store)));
}

/** Asks the browser not to evict our data under storage pressure. Chrome decides silently; Firefox asks the user. */
export async function requestPersistence(): Promise<void> {
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // Unsupported: storage stays best-effort.
  }
}

// ------------------------------------------------------------------ fonts

/** A font file the user added. It serves every project in this browser and is never written into a project file. */
export interface StoredFont {
  id: string;
  fileName: string;
  bytes: Uint8Array<ArrayBuffer>;
  faces: FontFace[];
}
export const saveFont = (font: StoredFont): Promise<void> => set(FONT + font.id, font, store);
export const listFonts = async (): Promise<StoredFont[]> => (await records(FONT)).map(([, value]) => value as StoredFont);
export const deleteFont = (id: string): Promise<void> => del(FONT + id, store);
