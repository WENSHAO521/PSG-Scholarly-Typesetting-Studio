import { createStore, del, entries, get, set } from 'idb-keyval';
import { masterSchema, type JournalMaster } from '../master/model';
import { projectResources, projectSchema, type Project } from '../project/model';
import type { Resource } from '../resources/resource';

/**
 * Everything the user makes stays in this browser's IndexedDB. One key per record:
 *   project:<id>   the project
 *   master:<id>    a journal master the user saved
 *   resource:<id>  a binary resource, by content hash
 * Records are validated on the way out, so a damaged record is reported and never reaches the editor.
 */
const store = createStore('psg-scholarly-typesetting-studio', 'records');
const PROJECT = 'project:';
const MASTER = 'master:';
const RESOURCE = 'resource:';

export interface ProjectSummary {
  id: string;
  name: string;
  title: string;
  updatedAt: number;
  /** The record exists but cannot be read by this version. */
  damaged: boolean;
}

async function records(prefix: string): Promise<[string, unknown][]> {
  const all = await entries<IDBValidKey, unknown>(store);
  return all.flatMap(([key, value]) => (typeof key === 'string' && key.startsWith(prefix) ? [[key.slice(prefix.length), value] as [string, unknown]] : []));
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const summaries = (await records(PROJECT)).map(([id, value]) => {
    const parsed = projectSchema.safeParse(value);
    if (parsed.success) return { id, name: parsed.data.name, title: parsed.data.article.title, updatedAt: parsed.data.updatedAt, damaged: false };
    const raw = value as { name?: unknown; updatedAt?: unknown } | null;
    return { id, name: typeof raw?.name === 'string' ? raw.name : id, title: '', updatedAt: typeof raw?.updatedAt === 'number' ? raw.updatedAt : 0, damaged: true };
  });
  return summaries.sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Null when there is no such project; throws when the record is damaged. */
export async function loadProject(id: string): Promise<Project | null> {
  const value = await get(PROJECT + id, store);
  return value === undefined ? null : projectSchema.parse(value);
}

export const saveProject = (project: Project): Promise<void> => set(PROJECT + project.id, project, store);

/** Resources that an open editor can still reach through undo; null when that cannot be known, and then none are removed. */
export type ResourcesInUse = Iterable<string> | null;

export async function deleteProject(id: string, keep: ResourcesInUse = []): Promise<void> {
  await del(PROJECT + id, store);
  await removeUnusedResources(keep);
}

export async function listMasters(): Promise<JournalMaster[]> {
  const masters = (await records(MASTER)).flatMap(([, value]) => {
    const parsed = masterSchema.safeParse(value);
    return parsed.success ? [parsed.data] : [];
  });
  return masters.sort((a, b) => a.name.localeCompare(b.name));
}

export const saveMaster = (master: JournalMaster): Promise<void> => set(MASTER + master.id, master, store);

export async function deleteMaster(id: string, keep: ResourcesInUse = []): Promise<void> {
  await del(MASTER + id, store);
  await removeUnusedResources(keep);
}

export const saveResource = (resource: Resource): Promise<void> => set(RESOURCE + resource.id, resource, store);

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
  const [projects, masters, resources] = await Promise.all([records(PROJECT), records(MASTER), records(RESOURCE)]);
  const used = new Set(keep);
  for (const [, value] of projects) {
    const parsed = projectSchema.safeParse(value);
    if (!parsed.success) return;
    projectResources(parsed.data).forEach((id) => used.add(id));
  }
  for (const [, value] of masters) {
    const parsed = masterSchema.safeParse(value);
    if (!parsed.success) return;
    if (parsed.data.logo) used.add(parsed.data.logo.resource);
  }
  await Promise.all(resources.filter(([id]) => !used.has(id)).map(([id]) => del(RESOURCE + id, store)));
}

/** Asks the browser not to evict our data under storage pressure. Chrome decides silently; Firefox asks the user. */
export async function requestPersistence(): Promise<void> {
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // Unsupported: storage stays best-effort.
  }
}
