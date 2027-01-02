import { fileName, parsed, ProjectFileError, readContainer, writeContainer, type Format } from '../files/container';
import type { Resource } from '../resources/resource';
import { isNewer, migrateProject } from './migrate';
import { projectResources, projectSchema, type Project } from './model';

/** .psgsts project files: one article with its own copy of a journal master. Files of every earlier version still open (see migrate.ts). */
export const FILE_EXTENSION = '.psgsts';
export const FILE_MIME = 'application/vnd.psg.sts+zip';
export const FORMAT_VERSION = 2;
const FORMAT: Format = { name: 'psgsts', version: FORMAT_VERSION, content: 'project.json', extension: FILE_EXTENSION, mime: FILE_MIME };

export { ProjectFileError, type ProjectFileProblem } from '../files/container';

export interface OpenedFile {
  project: Project;
  resources: Resource[];
}

export const writeProjectFile = async (project: Project, resources: readonly Resource[]) => writeContainer(FORMAT, projectSchema.parse(project), projectResources(project), resources);

export async function readProjectFile(bytes: Uint8Array): Promise<OpenedFile> {
  const { value, resources } = await readContainer(
    FORMAT,
    bytes,
    (raw) => {
      if (isNewer(raw)) throw new ProjectFileError('newer', 'project schema');
      return parsed(projectSchema, migrateProject(raw));
    },
    projectResources,
  );
  return { project: value, resources };
}

export const fileNameFor = (name: string) => fileName(name, FILE_EXTENSION);
