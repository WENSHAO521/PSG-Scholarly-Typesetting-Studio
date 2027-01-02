// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readProjectFile } from '../src/project/file';
import digests from './fixtures/v3-digests.json';
import { PLACEHOLDERS, produce } from './typesetting';

describe('projects made before masters had levels', () => {
  it.each(Object.entries(digests))('sets %s exactly as Phase 03 did', async (language, pages) => {
    const { project } = await readProjectFile(new Uint8Array(readFileSync(`tests/fixtures/v3-${language}.psgsts`)));
    const made = (await produce(project, PLACEHOLDERS))!;
    expect(made.inspection.pages.map((p) => p.digest)).toEqual(pages);
  });
});
