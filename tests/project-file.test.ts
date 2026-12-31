// @vitest-environment node
import { strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { sampleArticle } from '../src/document/sample';
import { PRESETS } from '../src/master/presets';
import { fileNameFor, FORMAT_VERSION, ProjectFileError, readProjectFile, writeProjectFile } from '../src/project/file';
import { createProject, type Project } from '../src/project/model';
import { imageResource, sniffImage } from '../src/resources/resource';

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

async function example() {
  const logo = (await imageResource(PNG))!;
  const project = createProject({ name: '範例', language: 'zh-Hant', master: PRESETS[2], article: sampleArticle('zh-Hant') });
  project.master.logo = { resource: logo.id, width: 1, height: 1 };
  return { project, logo, bytes: await writeProjectFile(project, [logo]) };
}
const problem = async (bytes: Uint8Array) => {
  const error: unknown = await readProjectFile(bytes).then(() => null, (e: unknown) => e);
  expect(error).toBeInstanceOf(ProjectFileError);
  return (error as ProjectFileError).problem;
};
/** Rewrites entries of a valid file. */
const tampered = (bytes: Uint8Array, change: (files: Record<string, Uint8Array>) => void) => {
  const files = unzipSync(bytes);
  change(files);
  return zipSync(files);
};
const json = (files: Record<string, Uint8Array>, name: string) => JSON.parse(new TextDecoder().decode(files[name])) as Record<string, unknown>;

describe('.psgsts files', () => {
  it('round-trips a project with its resources', async () => {
    const { project, logo, bytes } = await example();
    const opened = await readProjectFile(bytes);
    expect(opened.project).toEqual(project);
    expect(opened.resources).toEqual([logo]);
  });

  it('reports files that are not projects', async () => {
    expect(await problem(new Uint8Array())).toBe('not-project');
    expect(await problem(strToU8('plain text'))).toBe('not-project');
    expect(await problem(zipSync({ 'word/document.xml': strToU8('<w/>') }))).toBe('not-project');
    expect(await problem(zipSync({ 'manifest.json': strToU8('{"format":"other","version":1}') }))).toBe('not-project');
  });

  it('reports damage anywhere in the file', async () => {
    const { bytes } = await example();
    expect(await problem(bytes.slice(0, bytes.length - 40))).toBe('damaged');
    expect(await problem(bytes.slice(0, bytes.length >> 1))).toBe('damaged');
    expect(await problem(tampered(bytes, (f) => (f['project.json']![200]! ^= 1)))).toBe('damaged');
    expect(await problem(tampered(bytes, (f) => delete f['project.json']))).toBe('damaged');
    expect(await problem(tampered(bytes, (f) => Object.keys(f).filter((n) => n.startsWith('resources/')).forEach((n) => delete f[n])))).toBe('damaged');
    expect(await problem(tampered(bytes, (f) => (f['manifest.json'] = strToU8('{'))))).toBe('damaged');
  });

  it('never returns a project when any single byte region is corrupted', async () => {
    const { project, bytes } = await example();
    for (let at = 0; at < bytes.length; at += 97) {
      const copy = bytes.slice();
      copy[at]! ^= 0xff;
      // Some bytes carry no content (ZIP timestamps); then the project must still be exactly right.
      const opened = await readProjectFile(copy).catch((e: unknown) => (expect(e).toBeInstanceOf(ProjectFileError), null));
      if (opened) expect(opened.project).toEqual(project);
    }
  });

  it('distinguishes a newer format from a damaged one', async () => {
    const { bytes } = await example();
    expect(await problem(tampered(bytes, (f) => (f['manifest.json'] = strToU8(JSON.stringify({ ...json(f, 'manifest.json'), version: FORMAT_VERSION + 1, entries: 'changed' })))))).toBe('newer');
  });

  it('refuses entries that would expand beyond the limit', async () => {
    const { bytes } = await example();
    expect(await problem(tampered(bytes, (f) => (f['project.json'] = new Uint8Array(65 * 1024 * 1024))))).toBe('too-large');
  });

  it('will not write a file that lacks a resource', async () => {
    const { project } = await example();
    await expect(writeProjectFile(project, [])).rejects.toThrow();
  });

  it('will not write an invalid project', async () => {
    const { project, logo } = await example();
    await expect(writeProjectFile({ ...project, extra: 1 } as Project, [logo])).rejects.toThrow();
  });

  it('makes safe file names', () => {
    expect(fileNameFor('a/b:c?')).toBe('a_b_c_.psgsts');
    expect(fileNameFor('  ')).toBe('article.psgsts');
    expect(fileNameFor('論文 1')).toBe('論文 1.psgsts');
  });

  it('recognises images by content', () => {
    expect(sniffImage(PNG)).toBe('image/png');
    expect(sniffImage(strToU8('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
  });
});
