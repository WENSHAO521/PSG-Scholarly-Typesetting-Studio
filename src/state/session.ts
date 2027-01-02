import type { Article, ArticleLanguage } from '../document/model';
import { t } from '../i18n';
import type { JournalMaster } from '../master/model';
import { FILE_MIME, fileNameFor, ProjectFileError, readProjectFile, writeProjectFile, type OpenedFile } from '../project/file';
import { copyProject, createProject, projectResources, type Origin, type Project } from '../project/model';
import { deleteProject, listVersions, loadProject, loadResources, requestPersistence, saveProject, saveResources, saveVersion, type ResourcesInUse } from '../storage/db';
import { flushSave } from './autosave';
import { startImport, useImport } from './manuscript';
import { useEditor } from './store';
import { useUi } from './ui';

/** Opening, saving and exchanging projects. Each action either completes or leaves the open project exactly as it was. */

const LAST = 'psgsts.last';

function fail(message: string) {
  useUi.getState().show({ kind: 'error', message, untouched: useEditor.getState().project !== null });
}

// ------------------------------------------------------- one tab per project

const LOCK = 'psgsts:';
let unlock: (() => void) | null = null;

/** A tab that has just been closed or reloaded can hold its lock a moment longer. */
const LOCK_WAIT_MS = 1_000;

/** Two tabs autosaving one project would silently overwrite each other, so the open project holds a browser-wide lock. Null when another tab has it. */
function acquire(id: string): Promise<(() => void) | null> {
  if (!('locks' in navigator)) return Promise.resolve(() => {});
  return new Promise((resolve, reject) => {
    const signal = AbortSignal.timeout(LOCK_WAIT_MS);
    // The signal ends the waiting only; a lock once granted is held until it is released.
    navigator.locks.request(LOCK + id, { signal }, () => new Promise<void>((release) => resolve(release))).catch((error: unknown) => (signal.aborted ? resolve(null) : reject(error)));
  });
}

/** Images held by something else than the open project, such as a master being designed. */
export const alsoInUse = new Set<() => string[]>();

/**
 * What undo can still bring back in this tab. Another tab's history cannot be seen from here,
 * so the answer is null while any other tab has a project open. `releasing` is a project this tab locked only to delete it.
 */
export async function resourcesInUse(releasing?: string): Promise<ResourcesInUse> {
  if (!('locks' in navigator)) return null;
  const { project, past, future } = useEditor.getState();
  const own = [project?.id, releasing].map((id) => LOCK + id);
  const { held = [] } = await navigator.locks.query();
  if (held.some(({ name }) => name?.startsWith(LOCK) && !own.includes(name))) return null;
  return [...[project, ...past, ...future].flatMap((p) => (p ? projectResources(p) : [])), ...[...alsoInUse].flatMap((list) => list())];
}

/** Opens a project after storing the current one. `prepare` runs once the project is locked and returns what to show. */
async function switchTo(id: string, name: string, prepare: () => Promise<Project | null>): Promise<boolean> {
  if (!(await flushSave())) {
    fail(t('error.storage'));
    return false;
  }
  const current = useEditor.getState().project;
  const release = current?.id === id ? unlock : await acquire(id);
  if (!release) {
    fail(t('error.locked', { name }));
    return false;
  }
  let project: Project | null;
  try {
    project = await prepare();
  } catch (error) {
    console.error('Opening failed', error);
    if (release !== unlock) release();
    fail(t(error instanceof DOMException ? 'error.storage' : 'error.load'));
    return false;
  }
  if (!project) {
    if (release !== unlock) release();
    return false;
  }
  if (release !== unlock) unlock?.();
  unlock = release;
  show(project);
  useUi.getState().show(null);
  remember(id);
  return true;
}

function remember(id: string | null) {
  try {
    if (id) localStorage.setItem(LAST, id);
    else localStorage.removeItem(LAST);
  } catch {
    // Only affects which project opens next time.
  }
}

// ------------------------------------------------------------------ actions

export async function newProject(options: { name: string; language: ArticleLanguage; master: JournalMaster; article?: Article; origin?: Origin; section?: string | null }): Promise<boolean> {
  const project = createProject(options);
  const stored = await store(project);
  if (stored) void requestPersistence();
  return stored;
}

const store = (project: Project) =>
  switchTo(project.id, project.name, async () => {
    await saveProject(project);
    return project;
  });

export const openStored = (id: string, name: string) => switchTo(id, name, () => loadProject(id));

/** Reopens the project from the last visit. Quietly shows the start page when that is not possible. */
export async function reopenLast(): Promise<void> {
  let id: string | null;
  try {
    id = localStorage.getItem(LAST);
  } catch {
    return;
  }
  if (!id) return;
  const release = await acquire(id).catch(() => null);
  if (!release) return;
  const project = await loadProject(id).catch(() => null);
  if (!project || useEditor.getState().project) {
    release();
    return;
  }
  unlock = release;
  show(project);
}

/** Puts a project on screen, and keeps the state it was opened in, so a session that went wrong can be taken back. */
function show(project: Project) {
  useEditor.getState().open(project);
  useImport.setState({ current: null });
  void saveVersion(project).catch((error: unknown) => console.error('Keeping an earlier version failed', error));
}

export async function closeProject(): Promise<void> {
  if (!(await flushSave())) return fail(t('error.storage'));
  useEditor.getState().close();
  unlock?.();
  unlock = null;
  remember(null);
}

export async function saveNow(): Promise<void> {
  if (!useEditor.getState().project) return;
  if (await flushSave()) useUi.getState().notify(t('notice.saved'));
  else fail(t('error.storage'));
}

export async function removeProject(id: string, name: string): Promise<void> {
  if (useEditor.getState().project?.id === id) {
    await closeProject();
    if (useEditor.getState().project) return;
  }
  await flushSave();
  // Another tab that still has it open would only save it again.
  const release = await acquire(id);
  if (!release) return fail(t('error.locked', { name }));
  try {
    await deleteProject(id, await resourcesInUse(id));
  } finally {
    release();
  }
}

export async function exportProject(): Promise<void> {
  const { project } = useEditor.getState();
  if (!project) return;
  try {
    const bytes = await writeProjectFile(project, await loadResources(projectResources(project)));
    const name = fileNameFor(project.name);
    download(name, bytes);
    useUi.getState().notify(t('notice.exported', { file: name }));
  } catch (error) {
    console.error('Export failed', error);
    fail(t('error.export'));
  }
}

export function download(name: string, bytes: Uint8Array<ArrayBuffer>, type = FILE_MIME) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * `open` keeps the project's identity, so the same project can travel between machines;
 * `import` always makes an independent copy.
 */
export async function openFile(file: File, mode: 'open' | 'import'): Promise<void> {
  let opened: OpenedFile;
  try {
    opened = await readProjectFile(new Uint8Array(await file.arrayBuffer()));
  } catch (error) {
    console.warn('File not opened', error);
    return fail(t(`error.${error instanceof ProjectFileError ? error.problem : 'damaged'}`, { file: file.name }));
  }
  if (mode === 'import') return void (await openAsCopy(opened));
  let local: Project | null;
  try {
    local = await loadProject(opened.project.id);
  } catch {
    // The stored version cannot be read; leave it alone.
    return void (await openAsCopy(opened));
  }
  if (!local) return void ((await keepResources(opened)) && (await store(opened.project)));
  if (local.updatedAt === opened.project.updatedAt && useEditor.getState().project?.id !== local.id) return void (await openStored(local.id, local.name));
  const open = useEditor.getState().project;
  const newest = open?.id === local.id ? open : local;
  if (newest.updatedAt === opened.project.updatedAt) return useUi.getState().show(null);
  useUi.getState().show({ kind: 'conflict', file: opened, local: newest });
}

export async function openAsCopy(opened: OpenedFile): Promise<void> {
  const copy = copyProject(opened.project);
  if ((await keepResources(opened)) && (await store(copy))) useUi.getState().notify(t('notice.imported'));
}

export async function replaceLocal(opened: OpenedFile): Promise<void> {
  if (!(await keepResources(opened))) return;
  const { project, edit } = useEditor.getState();
  if (project?.id !== opened.project.id) return void (await store(opened.project));
  // Already open: replace it as one edit, so Undo brings the previous version back.
  edit(`file:${Date.now()}`, (draft) => {
    const { name, article, master, section, adjustments, origin } = opened.project;
    Object.assign(draft, { name, article, master, section, adjustments, origin });
  });
  useUi.getState().show(null);
}

async function keepResources({ resources }: OpenedFile): Promise<boolean> {
  try {
    await saveResources(resources);
    return true;
  } catch (error) {
    console.error('Storing resources failed', error);
    fail(t('error.storage'));
    return false;
  }
}

// ---------------------------------------------------------- earlier versions

/** Takes an earlier state back as one edit, so Undo returns to the present. */
export function restoreVersion(version: Project): void {
  useEditor.getState().edit(`version:${Date.now()}`, (draft) => {
    const { name, article, master, section, adjustments, origin } = version;
    Object.assign(draft, { name, article, master, section, adjustments, origin });
  });
  useUi.getState().show(null);
}

/** For a project whose record cannot be read: its newest readable state, as a project of its own. The damaged record stays. */
export async function recoverProject(id: string): Promise<void> {
  const [newest] = await listVersions(id).catch(() => []);
  if (!newest) return fail(t('error.load'));
  if (await store(copyProject(newest))) useUi.getState().notify(t('notice.recovered'));
}

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export async function pickAndOpen(mode: 'open' | 'import'): Promise<void> {
  const file = await pickFile('.psgsts');
  if (file) await openFile(file, mode);
}

export const pickManuscript = async (): Promise<void> => {
  const file = await pickFile('.docx');
  if (file) await startImport(file);
};

/** A dropped file: a manuscript is imported, anything else is tried as a project. */
export const openDropped = (file: File): Promise<void> => (/\.docx?$/i.test(file.name) ? startImport(file) : openFile(file, 'open'));
