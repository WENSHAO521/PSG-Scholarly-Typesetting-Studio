import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { isValidIssn } from '../document/identifiers';
import { newId } from '../document/model';
import { useT, type Translate } from '../i18n';
import { RANGE, type JournalMaster } from '../master/model';
import { isPreset, PRESETS } from '../master/presets';
import { projectResources, type Project } from '../project/model';
import { resourceUrl, subscribeResources } from '../render/resourceUrls';
import { imageResource, MAX_IMAGE_BYTES, type Resource } from '../resources/resource';
import { pickFile } from '../state/session';
import { useEditor } from '../state/store';
import { useUi } from '../state/ui';
import { deleteMaster, listMasters, saveMaster, saveResource } from '../storage/db';
import { Group, NumberField, TextField } from './fields';

export const masterName = (master: Pick<JournalMaster, 'id' | 'name'>, t: Translate) => (isPreset(master.id) ? t(`master.${master.id}`) : master.name);

const editMaster = (key: string, recipe: (master: JournalMaster) => void) => useEditor.getState().edit(`master.${key}`, (draft) => recipe(draft.master));

/** Saved masters, and a way to read them again after a change. */
export function useSavedMasters(): [JournalMaster[], () => Promise<void>] {
  const [masters, setMasters] = useState<JournalMaster[]>([]);
  const refresh = useCallback(async () => setMasters(await listMasters().catch(() => [])), []);
  useEffect(() => {
    let current = true;
    void listMasters().then(
      (list) => current && setMasters(list),
      () => {},
    );
    return () => {
      current = false;
    };
  }, []);
  return [masters, refresh];
}

export function MasterPanel({ project }: { project: Project }) {
  const t = useT();
  const { master } = project;
  const { notify, show } = useUi.getState();
  const [saved, refresh] = useSavedMasters();
  const [name, setName] = useState('');
  const current = saved.find((m) => m.id === master.id);
  const text = (key: keyof JournalMaster['journal'], label: string, extra: { hint?: string; error?: string | null; inputMode?: 'url' } = {}) => <TextField label={label} value={master.journal[key]} onChange={(v) => editMaster(`journal.${key}`, (m) => void (m.journal[key] = v))} {...extra} />;

  const apply = (next: JournalMaster) => {
    useEditor.getState().edit(`master.apply.${Date.now()}`, (draft) => {
      const { journal, logo } = draft.master;
      draft.master = structuredClone(next);
      // Built-in masters are designs without an identity: keep the journal already entered.
      if (isPreset(next.id)) Object.assign(draft.master, { journal, logo });
    });
    notify(t('master.applied', { name: masterName(next, t) }));
  };

  const store = async (next: JournalMaster) => {
    try {
      await saveMaster(next);
      await refresh();
      notify(t('master.savedNotice', { name: next.name }));
      return true;
    } catch (error) {
      console.error('Saving the master failed', error);
      show({ kind: 'error', message: t('error.storage'), untouched: false });
      return false;
    }
  };
  const saveAsNew = async () => {
    const next = { ...structuredClone(master), id: newId(), name: name.trim() };
    if (!next.name || !(await store(next))) return;
    editMaster(`identity.${next.id}`, (m) => void Object.assign(m, { id: next.id, name: next.name }));
    setName('');
  };
  const remove = async (target: JournalMaster) => {
    if (!window.confirm(t('master.deleteConfirm', { name: target.name }))) return;
    const { project: open, past, future } = useEditor.getState();
    await deleteMaster(target.id, [open, ...past, ...future].flatMap((p) => (p ? projectResources(p) : [])));
    await refresh();
  };

  return (
    <>
      <div className="field is-row">
        <span className="field-label">{t('master.current')}</span>
        <span className="field-static">{masterName(master, t)}</span>
      </div>

      <Group title={t('master.identity')}>
        {text('title', t('master.journalTitle'))}
        {text('issn', t('master.issn'), { error: master.journal.issn.trim() && !isValidIssn(master.journal.issn) ? t('master.issn.invalid') : null })}
        {text('publisher', t('master.publisher'), { hint: t('master.publisher.hint') })}
        {text('website', t('master.website'), { inputMode: 'url', hint: t('master.publisher.hint') })}
        <LogoField master={master} />
      </Group>

      <Group title={t('master.builtin')}>
        <p className="field-note">{t('master.keepJournal')}</p>
        <ul className="master-list">
          {PRESETS.map((preset) => (
            <MasterRow key={preset.id} name={masterName(preset, t)} current={preset.id === master.id} onApply={() => apply(preset)} />
          ))}
        </ul>
      </Group>

      <Group title={t('master.saved')}>
        {saved.length === 0 && <p className="field-note">{t('master.saved.none')}</p>}
        <ul className="master-list">
          {saved.map((m) => (
            <MasterRow key={m.id} name={m.name} current={m.id === master.id} onApply={() => apply(m)} onDelete={() => void remove(m)} />
          ))}
        </ul>
        {current && (
          <button type="button" className="btn" onClick={() => void store({ ...structuredClone(master), name: current.name })}>
            {t('master.update', { name: current.name })}
          </button>
        )}
        <form
          className="save-master"
          onSubmit={(e) => {
            e.preventDefault();
            void saveAsNew();
          }}
        >
          <TextField label={t('master.name')} value={name} onChange={setName} />
          <button type="submit" className="btn" disabled={!name.trim()}>
            {t('master.save')}
          </button>
        </form>
      </Group>
    </>
  );
}

function MasterRow({ name, current, onApply, onDelete }: { name: string; current: boolean; onApply: () => void; onDelete?: () => void }) {
  const t = useT();
  return (
    <li className={current ? 'is-current' : undefined}>
      <span>{name}</span>
      <button type="button" className="btn btn-small" aria-label={`${t('master.apply')}: ${name}`} onClick={onApply}>
        {t('master.apply')}
      </button>
      {onDelete && (
        <button type="button" className="btn btn-small btn-danger" aria-label={`${t('master.delete')}: ${name}`} onClick={onDelete}>
          {t('master.delete')}
        </button>
      )}
    </li>
  );
}

function LogoField({ master }: { master: JournalMaster }) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const url = useSyncExternalStore(subscribeResources, () => (master.logo ? resourceUrl(master.logo.resource) : null));
  const choose = async () => {
    const file = await pickFile('image/png,image/jpeg,image/webp');
    if (!file) return;
    setError(null);
    const resource = file.size <= MAX_IMAGE_BYTES ? await imageResource(new Uint8Array(await file.arrayBuffer())) : null;
    const size = resource && (await imageSize(resource));
    if (!resource || !size) return setError(t('master.logo.invalid'));
    try {
      await saveResource(resource);
    } catch {
      return setError(t('error.storage'));
    }
    editMaster(`logo.${resource.id}`, (m) => void (m.logo = { resource: resource.id, ...size }));
  };
  return (
    <div className="field">
      <span className="field-label">{t('master.logo')}</span>
      {url && <img className="logo-preview" src={url} alt="" />}
      <div className="btn-row">
        <button type="button" className="btn btn-small" onClick={() => void choose()}>
          {t('master.logo.choose')}
        </button>
        {master.logo && (
          <button type="button" className="btn btn-small" onClick={() => editMaster('logo.remove', (m) => void (m.logo = null))}>
            {t('master.logo.remove')}
          </button>
        )}
      </div>
      <p className={`field-note${error ? ' is-error' : ''}`} role={error ? 'alert' : undefined}>
        {error ?? t('master.logo.hint')}
      </p>
      {master.logo && <NumberField row label={t('master.logoHeight')} unit="mm" {...RANGE.logoHeightMm} value={master.style.masthead.logoHeight} onChange={(v) => editMaster('logoHeight', (m) => void (m.style.masthead.logoHeight = v))} />}
    </div>
  );
}

/** Null when the browser cannot decode the image. */
async function imageSize(resource: Resource): Promise<{ width: number; height: number } | null> {
  try {
    const bitmap = await createImageBitmap(new Blob([resource.bytes], { type: resource.type }));
    const { width, height } = bitmap;
    bitmap.close();
    return width > 0 && height > 0 && width <= 20_000 && height <= 20_000 ? { width, height } : null;
  } catch {
    return null;
  }
}
