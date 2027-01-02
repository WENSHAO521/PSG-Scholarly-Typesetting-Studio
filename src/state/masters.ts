import { t } from '../i18n';
import { MASTER_EXTENSION, missingFonts, readMasterFile, type MasterFile } from '../master/file';
import { ProjectFileError } from '../files/container';
import type { Resource } from '../resources/resource';
import { loadLocalFonts } from '../fonts/local';
import { design, isDirty, openDesigner, useDesigner } from './designer';
import { importMaster, loadLibrary, useLibrary } from './library';
import { pickFile } from './session';
import { useUi } from './ui';

/** Bringing in master files. */

export interface OpenedMaster {
  file: MasterFile;
  resources: Resource[];
}

export async function openMasterFile(chosen: File): Promise<void> {
  // The imported master takes the place of the one on the drawing board.
  if (useDesigner.getState().open && isDirty(useDesigner.getState()) && !window.confirm(t('designer.discard'))) return;
  const fail = (message: string) => useUi.getState().show({ kind: 'error', message, untouched: true });
  let opened: OpenedMaster;
  try {
    opened = await readMasterFile(new Uint8Array(await chosen.arrayBuffer()));
  } catch (error) {
    console.warn('Master not opened', error);
    const problem = error instanceof ProjectFileError ? error.problem : 'damaged';
    return fail(problem === 'not-project' ? t('error.not-master', { file: chosen.name }) : t(`error.${problem}`, { file: chosen.name }));
  }
  await Promise.all([loadLibrary(), loadLocalFonts()]);
  const known = useLibrary.getState().templates.find((m) => m.id === opened.file.template.id);
  if (known || missingFonts(opened.file).length) return useUi.getState().show({ kind: 'import-master', opened });
  await finishMasterImport(opened, { asCopy: false });
}

export async function finishMasterImport({ file, resources }: OpenedMaster, options: Parameters<typeof importMaster>[2]): Promise<void> {
  const { show, notify } = useUi.getState();
  try {
    // A built-in master that was passed on becomes an ordinary one here.
    const made = await importMaster(file, resources, { ...options, asCopy: options.asCopy || file.template.id.startsWith('builtin:') });
    show(null);
    if (useDesigner.getState().open) design(made);
    else await openDesigner(made.id);
    notify(t('designer.imported', { name: made.name }));
  } catch (error) {
    console.error('Importing the master failed', error);
    show({ kind: 'error', message: t('error.storage'), untouched: true });
  }
}

export async function importMasterFile(): Promise<void> {
  const file = await pickFile(MASTER_EXTENSION);
  if (file) await openMasterFile(file);
}
