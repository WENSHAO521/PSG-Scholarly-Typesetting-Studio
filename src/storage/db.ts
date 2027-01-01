import { createStore, del, get, promisifyRequest, set, setMany } from 'idb-keyval';
import { inlineText } from '../document/model';
import { masterSchema, type JournalMaster } from '../master/model';
import { migrateMaster, migrateProject } from '../project/migrate';
import { projectResources, projectSchema, type Project } from '../project/model';
import type { Resource } from '../resources/resource';
import type { FontFace } from '../typeset/protocol';

/**
 * Everything the user makes stays in this browser's IndexedDB. One key per record:
 *   project:<id>          the project
 *   version:<id>:<time>   an earlier state of a project, for recovery
 *   master:<id>           a journal master the user saved
 *   resource:<id>         a binary resource, by content hash
 *   font:<id>             a font file the user added, by content hash
 * Records are validated on the way out, so a damaged record is reported and never reaches the editor.
 */
const store = createStore('psg-scholarly-typesetting-studio', 'records');
const PROJECT = 'project:';
const VERSION = 'version:';
const MASTER = 'master:';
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

export async function listMasters(): Promise<JournalMaster[]> {
  const masters = (await records(MASTER)).flatMap(([, value]) => {
    const parsed = masterSchema.safeParse(migrateMaster(value));
    return parsed.success ? [parsed.data] : [];
  });
  return masters.sort((a, b) => a.name.localeCompare(b.name));
}

export const saveMaster = (master: JournalMaster): Promise<void> => set(MASTER + master.id, master, store);

export async function deleteMaster(id: string, keep: ResourcesInUse = []): Promise<void> {
  await del(MASTER + id, store);
  await removeUnusedResources(keep);
}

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
 * Runs only when a project or master is deleted. If any record cannot be read, nothing is removed:
 * its resources are unknown. Whatever is left behind goes with the next deletion.
 */
async function removeUnusedResources(keep: ResourcesInUse): Promise<void> {
  if (!keep) return;
  const [projects, versions, masters, resources] = await Promise.all([records(PROJECT), records(VERSION), records(MASTER), keys(RESOURCE)]);
  const used = new Set(keep);
  for (const [, value] of [...projects, ...versions]) {
    const parsed = readProject(value);
    if (!parsed.success) return;
    projectResources(parsed.data).forEach((id) => used.add(id));
  }
  for (const [, value] of masters) {
    const parsed = masterSchema.safeParse(migrateMaster(value));
    if (!parsed.success) return;
    if (parsed.data.logo) used.add(parsed.data.logo.resource);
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
