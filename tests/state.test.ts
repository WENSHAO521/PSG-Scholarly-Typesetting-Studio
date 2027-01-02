import 'fake-indexeddb/auto';
import { set } from 'idb-keyval';
import { createStore } from 'idb-keyval';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { inlineText, plain } from '../src/document/model';
import { PRESETS } from '../src/master/presets';
import { instantiate } from '../src/master/template';
import { createProject } from '../src/project/model';
import type { Resource } from '../src/resources/resource';
import { flushSave, startAutosave } from '../src/state/autosave';
import { useEditor } from '../src/state/store';
import * as db from '../src/storage/db';

const create = (name = 'Test') => createProject({ name, language: 'en', master: instantiate(PRESETS[0]!) });
const editor = () => useEditor.getState();
const title = () => inlineText(editor().project!.article.title);
const type = (value: string, key = 'title') => editor().edit(key, (p) => void (value !== inlineText(p.article.title) && (p.article.title = plain(value))));

beforeEach(() => {
  vi.useRealTimers();
  editor().close();
});

describe('undo history', () => {
  it('joins quick edits of one field, and separates fields and pauses', () => {
    vi.useFakeTimers();
    editor().open(create());
    type('a');
    type('ab');
    vi.advanceTimersByTime(1000);
    type('abc');
    type('X', 'other');
    editor().undo();
    expect(title()).toBe('abc');
    editor().undo();
    expect(title()).toBe('ab');
    editor().undo();
    expect(title()).toBe('');
    editor().undo();
    editor().redo();
    editor().redo();
    expect(title()).toBe('abc');
    type('new');
    expect(editor().future).toEqual([]);
  });

  it('ignores edits that change nothing', () => {
    editor().open(create());
    type('');
    expect(editor().past).toEqual([]);
  });
});

describe('storage', () => {
  it('autosaves edits and reads them back', async () => {
    const stop = startAutosave();
    const project = create();
    await db.saveProject(project);
    editor().open(project);
    type('Saved title');
    expect(editor().saveState).toBe('saving');
    expect(await flushSave()).toBe(true);
    expect(editor().saveState).toBe('saved');
    expect((await db.loadProject(project.id))!.article.title).toEqual(plain('Saved title'));
    stop();
  });

  it('keeps changes and says so when the browser refuses to store them', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const stop = startAutosave();
    const project = create();
    editor().open(project);
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
    type('Unsaved');
    expect(await flushSave()).toBe(false);
    expect(editor().saveState).toBe('error');
    expect(title()).toBe('Unsaved');
    put.mockRestore();
    expect(await flushSave()).toBe(true);
    expect((await db.loadProject(project.id))!.article.title).toEqual(plain('Unsaved'));
    stop();
  });

  it('lists a damaged record instead of hiding or opening it', async () => {
    await set('project:bad', { name: 'Broken', updatedAt: 5 }, createStore('psg-scholarly-typesetting-studio', 'records'));
    const entry = (await db.listProjects()).find((p) => p.id === 'bad');
    expect(entry).toMatchObject({ name: 'Broken', damaged: true });
    await expect(db.loadProject('bad')).rejects.toThrow();
    await db.deleteProject('bad');
  });

  it('removes a resource only when nothing refers to it any more', async () => {
    const id = 'a'.repeat(64);
    const resource: Resource = { id, type: 'image/png', bytes: new Uint8Array([1]) };
    const [first, second] = [create('1'), create('2')];
    for (const p of [first, second]) {
      p.master.logo = { resource: id, width: 1, height: 1 };
      await db.saveProject(p);
    }
    await db.saveResource(resource);
    await db.deleteProject(first.id);
    expect(await db.loadResource(id)).toBeDefined();
    await db.deleteProject(second.id, [id]);
    expect(await db.loadResource(id)).toBeDefined();
    await db.deleteProject('none', null);
    expect(await db.loadResource(id)).toBeDefined();
    await db.deleteProject('none');
    expect(await db.loadResource(id)).toBeUndefined();
  });
});
