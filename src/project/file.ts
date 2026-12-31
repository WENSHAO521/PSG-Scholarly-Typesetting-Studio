import { strFromU8, strToU8, zipSync, type Zippable } from 'fflate';
import { z } from 'zod';
import { unzip, ZipLimitError } from '../files/zip';
import { MAX_DOCX_BYTES, RESOURCE_TYPES, resourceFrom, sha256, type Resource } from '../resources/resource';
import { isNewer, migrateProject } from './migrate';
import { projectResources, projectSchema, type Project } from './model';

/**
 * .psgsts project file: a ZIP container.
 *   manifest.json            format name, format version, and SHA-256 and size of every other entry
 *   project.json             the project (article and journal master)
 *   resources/<sha256>.<ext> binary resources the project refers to
 * docs/project-file.md is the reference. The format version changes only when older apps could no longer read the file;
 * files of every earlier version still open (see migrate.ts).
 */
export const FILE_EXTENSION = '.psgsts';
export const FILE_MIME = 'application/vnd.psg.sts+zip';
export const FORMAT = 'psgsts';
export const FORMAT_VERSION = 2;
const MANIFEST = 'manifest.json';
const PROJECT = 'project.json';
const MAX_FILE_BYTES = 256 * 1024 * 1024;
const MAX_ENTRY_BYTES = 64 * 1024 * 1024;
/** All entries together, unpacked. Images are stored uncompressed, so this leaves the same room as the file limit. */
const MAX_UNPACKED_BYTES = MAX_FILE_BYTES;
const MAX_ENTRIES = 5_000;

export type ProjectFileProblem = 'not-project' | 'damaged' | 'newer' | 'too-large';

export class ProjectFileError extends Error {
  readonly problem: ProjectFileProblem;
  constructor(problem: ProjectFileProblem, detail: string) {
    super(`${problem}: ${detail}`);
    this.name = 'ProjectFileError';
    this.problem = problem;
  }
}

/** Read loosely first: a newer format version must be reported as newer, not as damaged. */
const manifestHeadSchema = z.object({ format: z.literal(FORMAT), version: z.number().int().min(1) });
const manifestSchema = z.object({
  format: z.literal(FORMAT),
  version: z.number().int().min(1).max(FORMAT_VERSION),
  app: z.string(),
  savedAt: z.string(),
  entries: z.record(z.string(), z.object({ sha256: z.string(), size: z.number().int().nonnegative() })),
});

export interface OpenedFile {
  project: Project;
  resources: Resource[];
}

export async function writeProjectFile(project: Project, resources: readonly Resource[]): Promise<Uint8Array<ArrayBuffer>> {
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  const content = encode(projectSchema.parse(project));
  // Never write a file that readProjectFile would refuse.
  if (content.byteLength > MAX_ENTRY_BYTES) throw new ProjectFileError('too-large', PROJECT);
  files.set(PROJECT, content);
  for (const id of projectResources(project)) {
    const resource = resources.find((r) => r.id === id);
    if (!resource) throw new Error(`Missing resource ${id}`);
    files.set(`resources/${id}.${RESOURCE_TYPES[resource.type]}`, resource.bytes);
  }
  // A little room is left for the manifest.
  if ([...files.values()].reduce((sum, b) => sum + b.byteLength, 0) > MAX_UNPACKED_BYTES - 1024 * 1024) throw new ProjectFileError('too-large', 'resources');
  const entries: Record<string, { sha256: string; size: number }> = {};
  for (const [name, bytes] of files) entries[name] = { sha256: await sha256(bytes), size: bytes.byteLength };
  const manifest = { format: FORMAT, version: FORMAT_VERSION, app: `PSG Scholarly Typesetting Studio ${__APP_VERSION__}`, savedAt: new Date().toISOString(), entries };
  // The manifest goes first and uncompressed so the file can be identified without unpacking it.
  const contents: Zippable = { [MANIFEST]: [encode(manifest), { level: 0 }] };
  for (const [name, bytes] of files) contents[name] = [bytes, { level: name === PROJECT ? 6 : 0 }];
  return zipSync(contents) as Uint8Array<ArrayBuffer>;
}

/** Checks the whole file before returning anything, so a bad file can never leave a half-loaded project behind. */
export async function readProjectFile(bytes: Uint8Array): Promise<OpenedFile> {
  if (bytes.byteLength > MAX_FILE_BYTES) throw new ProjectFileError('too-large', `${bytes.byteLength} bytes`);
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new ProjectFileError('not-project', 'not a ZIP container');
  const files = unpack(bytes);
  const manifestBytes = files[MANIFEST];
  if (!manifestBytes) throw new ProjectFileError('not-project', 'no manifest');
  const rawManifest = decode(manifestBytes, MANIFEST);
  const head = manifestHeadSchema.safeParse(rawManifest);
  if (!head.success) throw new ProjectFileError('not-project', 'unknown manifest');
  if (head.data.version > FORMAT_VERSION) throw new ProjectFileError('newer', `format version ${head.data.version}`);
  const manifest = manifestSchema.safeParse(rawManifest);
  if (!manifest.success) throw new ProjectFileError('damaged', 'invalid manifest');

  for (const [name, expected] of Object.entries(manifest.data.entries)) {
    const entry = files[name];
    if (!entry) throw new ProjectFileError('damaged', `missing ${name}`);
    if (entry.byteLength !== expected.size || (await sha256(entry)) !== expected.sha256) throw new ProjectFileError('damaged', `checksum of ${name}`);
  }
  const projectBytes = manifest.data.entries[PROJECT] && files[PROJECT];
  if (!projectBytes) throw new ProjectFileError('damaged', 'no project');
  const raw = decode(projectBytes, PROJECT);
  if (isNewer(raw)) throw new ProjectFileError('newer', 'project schema');
  const parsed = projectSchema.safeParse(migrateProject(raw));
  if (!parsed.success) throw new ProjectFileError('damaged', z.prettifyError(parsed.error));

  const resources: Resource[] = [];
  const names = new Map(Object.keys(manifest.data.entries).map((n) => [/^resources\/([0-9a-f]{64})\./.exec(n)?.[1], n]));
  for (const id of projectResources(parsed.data)) {
    const name = names.get(id);
    const resource = name ? await resourceFrom(files[name]!) : null;
    if (!resource || resource.id !== id) throw new ProjectFileError('damaged', `resource ${id}`);
    resources.push(resource);
  }
  return { project: parsed.data, resources };
}

const encode = (value: unknown) => strToU8(JSON.stringify(value)) as Uint8Array<ArrayBuffer>;

function decode(bytes: Uint8Array, name: string): unknown {
  try {
    return JSON.parse(strFromU8(bytes));
  } catch {
    throw new ProjectFileError('damaged', `${name} is not JSON`);
  }
}

function unpack(bytes: Uint8Array): Record<string, Uint8Array<ArrayBuffer>> {
  try {
    return unzip(bytes, { entries: MAX_ENTRIES, total: MAX_UNPACKED_BYTES, entry: (name) => (name.startsWith('resources/') ? MAX_DOCX_BYTES : name === MANIFEST || name === PROJECT ? MAX_ENTRY_BYTES : 0) });
  } catch (error) {
    if (error instanceof ZipLimitError) throw new ProjectFileError('too-large', error.message);
    throw new ProjectFileError('damaged', error instanceof Error ? error.message : String(error));
  }
}

export const fileNameFor = (name: string) => `${name.trim().replace(/[\\/:*?"<>|\p{Cc}]/gu, '_').slice(0, 120) || 'article'}${FILE_EXTENSION}`;
