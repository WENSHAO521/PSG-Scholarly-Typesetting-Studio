// @vitest-environment node
import { readFileSync } from 'node:fs';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { sampleArticle } from '../src/document/sample';
import { PRESETS } from '../src/master/presets';
import { instantiate } from '../src/master/template';
import { fileNameFor, FORMAT_VERSION, ProjectFileError, readProjectFile, writeProjectFile } from '../src/project/file';
import { inlineText } from '../src/document/model';
import { migrateProject } from '../src/project/migrate';
import { createProject, PROJECT_SCHEMA, projectSchema, type Project } from '../src/project/model';
import { imageResource, sha256, sniffImage } from '../src/resources/resource';

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

async function example() {
  const logo = (await imageResource(PNG))!;
  const project = createProject({ name: '範例', language: 'zh-Hant', master: instantiate(PRESETS[2]!), article: sampleArticle('zh-Hant') });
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

describe('projects of earlier versions', () => {
  it.each(['en', 'zh-Hant', 'ko'])('opens a file written by version 1 (%s) with everything in it', async (language) => {
    const { project, resources } = await readProjectFile(new Uint8Array(readFileSync(`tests/fixtures/v1-${language}.psgsts`)));
    const { article, master, origin } = project;
    expect(project.schema).toBe(PROJECT_SCHEMA);
    expect(inlineText(article.title).length).toBeGreaterThan(5);
    // Three authors; the first and the last shared one affiliation.
    expect(article.authors).toHaveLength(3);
    expect(article.affiliations).toHaveLength(2);
    expect(article.authors[2]!.affiliations).toEqual(article.authors[0]!.affiliations);
    expect(article.authors[0]).toMatchObject({ corresponding: true, roles: [] });
    expect(article.abstract).toHaveLength(2);
    expect(article.keywords.length).toBeGreaterThan(3);
    expect(article.body.length).toBeGreaterThan(8);
    expect(article.publication).toMatchObject({ volume: '3', firstPage: 41, doi: '10.5555/sample.1', published: '', license: '' });
    expect(master.journal).toMatchObject({ title: 'Journal of Sample Studies', issn: '1234-5679', eissn: '' });
    expect(master.style.references.numbering).toBe('brackets');
    expect(origin).toBeNull();
    expect(resources).toHaveLength(1);
    // And it can be written and read again as the current version.
    expect((await readProjectFile(await writeProjectFile(project, resources))).project).toEqual(project);
  });

  it.each(['en', 'zh-Hans', 'ko'])('opens a file written by version 2 (%s) and keeps its design', async (language) => {
    const { project, resources } = await readProjectFile(new Uint8Array(readFileSync(`tests/fixtures/v2-${language}.psgsts`)));
    expect(project.schema).toBe(PROJECT_SCHEMA);
    expect(project.adjustments).toEqual({});
    expect(project.master.style.page).toMatchObject({ size: 'A4', width: 210, height: 297, columns: 1 });
    expect(project.article.body.some((b) => b.type === 'figure')).toBe(true);
    expect(project.article.statements).toHaveLength(1);
    expect(resources).toHaveLength(1);
    expect((await readProjectFile(await writeProjectFile(project, resources))).project).toEqual(project);
  });

  it('leaves damaged data damaged', () => {
    for (const bad of [null, 3, {}, { article: 1 }, { article: { authors: 'x' } }]) expect(projectSchema.safeParse(migrateProject(bad)).success).toBe(false);
  });
});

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
  }, 30_000);

  it('refuses many small entries that together expand beyond the limit', async () => {
    const { bytes } = await example();
    const filler = new Uint8Array(55 * 1024 * 1024);
    const bomb = tampered(bytes, (f) => Array.from({ length: 5 }, (_, i) => (f[`resources/${i}.png`] = filler)));
    expect(bomb.byteLength).toBeLessThan(2 * 1024 * 1024);
    expect(await problem(bomb)).toBe('too-large');
  }, 30_000);

  it('refuses an article without any body block', async () => {
    const { project, bytes } = await example();
    const content = strToU8(JSON.stringify({ ...project, article: { ...project.article, body: [] } })) as Uint8Array<ArrayBuffer>;
    const hash = await sha256(content);
    const file = tampered(bytes, (f) => {
      const manifest = json(f, 'manifest.json');
      manifest.entries = { ...(manifest.entries as object), 'project.json': { sha256: hash, size: content.byteLength } };
      f['project.json'] = content;
      f['manifest.json'] = strToU8(JSON.stringify(manifest));
    });
    expect(await problem(file)).toBe('damaged');
  });

  it('writes and reads back whatever length of text the editor accepts', async () => {
    const { project, logo } = await example();
    project.article.body = [
      { id: 'long', type: 'paragraph', content: [{ text: '長'.repeat(250_000) }] },
      { id: 'runs', type: 'paragraph', content: Array.from({ length: 6_000 }, (_, i) => (i % 2 ? { text: 'x', marks: ['bold' as const] } : { text: 'y' })) },
      ...Array.from({ length: 21_000 }, (_, i) => ({ id: `p${i}`, type: 'paragraph' as const, content: [] })),
    ];
    const opened = await readProjectFile(await writeProjectFile(project, [logo]));
    expect(opened.project).toEqual(project);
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
    expect(sniffImage(strToU8('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe('image/svg+xml');
    expect(sniffImage(strToU8('<html><svg/></html>'))).toBeNull();
  });
});
