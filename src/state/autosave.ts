import { saveProject, saveVersion } from '../storage/db';
import type { Project } from '../project/model';
import { useEditor } from './store';

/**
 * Autosave to IndexedDB, outside any component so nothing pending is lost when a view unmounts.
 * Adapted from PSG Book Cover Studio, src/ui/saver.ts (AGPL-3.0-only, © 2026 Panorama Scholarly Group Limited).
 */
const DELAY_MS = 500;
/** How often a state is kept as an earlier version while someone is working. */
const VERSION_MS = 10 * 60_000;
let pending: Project | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let inflight: Promise<void> = Promise.resolve();
let kept = { id: '', at: 0 };

function schedule(project: Project) {
  pending = project;
  useEditor.getState().setSaveState('saving');
  clearTimeout(timer);
  timer = setTimeout(() => void flushSave(), DELAY_MS);
}

/** Writes pending changes now. Resolves once they are stored; false means the browser refused and the changes are still pending. */
export async function flushSave(): Promise<boolean> {
  clearTimeout(timer);
  inflight = inflight.then(async () => {
    const project = pending;
    if (!project) return;
    pending = null;
    try {
      await saveProject(project);
      if (kept.id !== project.id) kept = { id: project.id, at: Date.now() };
      else if (Date.now() - kept.at > VERSION_MS) {
        kept.at = Date.now();
        await saveVersion(project);
      }
      if (!pending) useEditor.getState().setSaveState('saved');
    } catch (error) {
      console.error('Autosave failed', error);
      // Keep the unsaved version so the next edit, Save or page hide tries again.
      pending ??= project;
      useEditor.getState().setSaveState('error');
    }
  });
  await inflight;
  return pending === null;
}

export function startAutosave(): () => void {
  const unsubscribe = useEditor.subscribe((next, previous) => {
    if (next.project && next.project !== previous.project && next.project.id === previous.project?.id) schedule(next.project);
  });
  // The page may get no further turn, so this does not queue behind a write under way; the browser keeps writes in order.
  const saveAtOnce = () => {
    if (pending) saveProject(pending).catch((error: unknown) => console.error('Saving on leaving failed', error));
    void flushSave();
  };
  const onHide = () => {
    if (document.visibilityState === 'hidden') saveAtOnce();
  };
  const onPageHide = saveAtOnce;
  const onBeforeUnload = (event: BeforeUnloadEvent) => {
    if (!pending) return;
    saveAtOnce();
    event.preventDefault();
  };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('beforeunload', onBeforeUnload);
  return () => {
    unsubscribe();
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('beforeunload', onBeforeUnload);
  };
}
