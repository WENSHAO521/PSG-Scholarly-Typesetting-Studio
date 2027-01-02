import { strFromU8, strToU8, zipSync, type Zippable } from 'fflate';
import { z } from 'zod';
import { unzip, ZipLimitError } from '../files/zip';
import { MAX_DOCX_BYTES, RESOURCE_TYPES, resourceFrom, sha256, type Resource } from '../resources/resource';

/**
 * The container of project files and master files: a ZIP archive.
 *   manifest.json            format name, format version, and SHA-256 and size of every other entry
 *   <content>.json           the project or the master
 *   resources/<sha256>.<ext> binary resources it refers to
 * docs/project-file.md is the reference. A format version changes only when older apps could no longer read the file.
 */
export interface Format {
  name: string;
  version: number;
  content: string;
  extension: string;
  mime: string;
}
const MANIFEST = 'manifest.json';
const MAX_FILE_BYTES = 256 * 1024 * 1024;
const MAX_ENTRY_BYTES = 64 * 1024 * 1024;
/** All entries together, unpacked. Images are stored uncompressed, so this leaves the same room as the file limit. */
const MAX_UNPACKED_BYTES = MAX_FILE_BYTES;
const MAX_ENTRIES = 5_000;

/** `not-project` stands for any file of another kind. */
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
const headSchema = z.object({ format: z.string(), version: z.number().int().min(1) });
const manifestSchema = z.object({
  format: z.string(),
  version: z.number().int().min(1),
  app: z.string(),
  savedAt: z.string(),
  entries: z.record(z.string(), z.object({ sha256: z.string(), size: z.number().int().nonnegative() })),
});

export async function writeContainer(format: Format, value: unknown, needed: readonly string[], resources: readonly Resource[]): Promise<Uint8Array<ArrayBuffer>> {
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  const content = encode(value);
  // Never write a file that readContainer would refuse.
  if (content.byteLength > MAX_ENTRY_BYTES) throw new ProjectFileError('too-large', format.content);
  files.set(format.content, content);
  for (const id of needed) {
    const resource = resources.find((r) => r.id === id);
    if (!resource) throw new Error(`Missing resource ${id}`);
    files.set(`resources/${id}.${RESOURCE_TYPES[resource.type]}`, resource.bytes);
  }
  // A little room is left for the manifest.
  if ([...files.values()].reduce((sum, b) => sum + b.byteLength, 0) > MAX_UNPACKED_BYTES - 1024 * 1024) throw new ProjectFileError('too-large', 'resources');
  const entries: Record<string, { sha256: string; size: number }> = {};
  for (const [name, bytes] of files) entries[name] = { sha256: await sha256(bytes), size: bytes.byteLength };
  const manifest = { format: format.name, version: format.version, app: `PSG Scholarly Typesetting Studio ${__APP_VERSION__}`, savedAt: new Date().toISOString(), entries };
  // The manifest goes first and uncompressed so the file can be identified without unpacking it.
  const contents: Zippable = { [MANIFEST]: [encode(manifest), { level: 0 }] };
  for (const [name, bytes] of files) contents[name] = [bytes, { level: name === format.content ? 6 : 0 }];
  return zipSync(contents) as Uint8Array<ArrayBuffer>;
}

/** Checks the whole file before returning anything, so a bad file can never leave something half loaded behind. */
export async function readContainer<T>(format: Format, bytes: Uint8Array, parse: (raw: unknown) => T, needed: (value: T) => readonly string[]): Promise<{ value: T; resources: Resource[] }> {
  if (bytes.byteLength > MAX_FILE_BYTES) throw new ProjectFileError('too-large', `${bytes.byteLength} bytes`);
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new ProjectFileError('not-project', 'not a ZIP container');
  const files = unpack(bytes, format.content);
  const manifestBytes = files[MANIFEST];
  if (!manifestBytes) throw new ProjectFileError('not-project', 'no manifest');
  const rawManifest = decode(manifestBytes, MANIFEST);
  const head = headSchema.safeParse(rawManifest);
  if (!head.success || head.data.format !== format.name) throw new ProjectFileError('not-project', 'unknown manifest');
  if (head.data.version > format.version) throw new ProjectFileError('newer', `format version ${head.data.version}`);
  const manifest = manifestSchema.safeParse(rawManifest);
  if (!manifest.success) throw new ProjectFileError('damaged', 'invalid manifest');

  for (const [name, expected] of Object.entries(manifest.data.entries)) {
    const entry = files[name];
    if (!entry) throw new ProjectFileError('damaged', `missing ${name}`);
    if (entry.byteLength !== expected.size || (await sha256(entry)) !== expected.sha256) throw new ProjectFileError('damaged', `checksum of ${name}`);
  }
  const content = manifest.data.entries[format.content] && files[format.content];
  if (!content) throw new ProjectFileError('damaged', 'no content');
  const value = parse(decode(content, format.content));

  const resources: Resource[] = [];
  const names = new Map(Object.keys(manifest.data.entries).map((n) => [/^resources\/([0-9a-f]{64})\./.exec(n)?.[1], n]));
  for (const id of needed(value)) {
    const name = names.get(id);
    const resource = name ? await resourceFrom(files[name]!) : null;
    if (!resource || resource.id !== id) throw new ProjectFileError('damaged', `resource ${id}`);
    resources.push(resource);
  }
  return { value, resources };
}

/** A parsed value, or an error that says the file is damaged. */
export function parsed<T>(schema: z.ZodType<T>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success) throw new ProjectFileError('damaged', z.prettifyError(result.error));
  return result.data;
}

const encode = (value: unknown) => strToU8(JSON.stringify(value)) as Uint8Array<ArrayBuffer>;

function decode(bytes: Uint8Array, name: string): unknown {
  try {
    return JSON.parse(strFromU8(bytes));
  } catch {
    throw new ProjectFileError('damaged', `${name} is not JSON`);
  }
}

function unpack(bytes: Uint8Array, content: string): Record<string, Uint8Array<ArrayBuffer>> {
  try {
    return unzip(bytes, { entries: MAX_ENTRIES, total: MAX_UNPACKED_BYTES, entry: (name) => (name.startsWith('resources/') ? MAX_DOCX_BYTES : name === MANIFEST || name === content ? MAX_ENTRY_BYTES : 0) });
  } catch (error) {
    if (error instanceof ZipLimitError) throw new ProjectFileError('too-large', error.message);
    throw new ProjectFileError('damaged', error instanceof Error ? error.message : String(error));
  }
}

export const fileName = (name: string, extension: string) => `${name.trim().replace(/[\\/:*?"<>|\p{Cc}]/gu, '_').slice(0, 120) || 'article'}${extension}`;
