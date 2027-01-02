import { useEffect, useState, useSyncExternalStore } from 'react';
import { isValidIssn } from '../document/identifiers';
import { useT } from '../i18n';
import type { BrandImage, Journal } from '../master/journal';
import type { JournalMaster } from '../master/model';
import { currentId, DEFAULT_PRESET } from '../master/presets';
import { articleChanges, copyOf, differences, instantiate, overriddenPaths, standardStyle, type Template } from '../master/template';
import type { Project } from '../project/model';
import { imageResource, MAX_LOGO_BYTES } from '../resources/resource';
import { resourceUrl, subscribeResources } from '../resources/urls';
import { openDesigner } from '../state/designer';
import { applyJournal, applyTemplate, findTemplate, keepTemplate, loadLibrary, makeTemplate, newerVersion, useLibrary } from '../state/library';
import { pickFile } from '../state/session';
import { isPreset } from '../master/presets';
import { useShelf } from '../state/shelf';
import { useEditor } from '../state/store';
import { useUi } from '../state/ui';
import { saveResource } from '../storage/db';
import { decodedSize } from './article/ObjectForm';
import { Group, SelectField, TextField } from './fields';
import { Icon } from './Icon';
import { useTemplateName } from './names';

/** Reads the library when it is first needed, and again whenever the window comes back, in case another tab changed it. */
export function useLoadedLibrary() {
  const library = useLibrary();
  useEffect(() => {
    const load = () => void loadLibrary().catch((error: unknown) => console.error('Reading the masters failed', error));
    if (!useLibrary.getState().ready) load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, []);
  return library;
}

const editMaster = (key: string, recipe: (master: JournalMaster) => void) => useEditor.getState().edit(`master.${key}`, (draft) => recipe(draft.master));
const IDENTITY = ['title', 'abbreviation', 'issn', 'eissn', 'publisher'] as const satisfies readonly (keyof Journal)[];

/** The master and the journal of the open article. Designing masters happens on the drawing board (DesignerPanel). */
export function MasterPanel({ project }: { project: Project }) {
  const t = useT();
  const nameOf = useTemplateName();
  const { templates, journals, standard } = useLoadedLibrary();
  const { notify, show } = useUi();
  const [name, setName] = useState('');
  const { master, section } = project;
  const changes = overriddenPaths(articleChanges(master)).length;
  const newer = newerVersion(master, { templates, standard });
  const profile = journals.find((j) => j.id === master.journal.profile);
  const sections = master.journal.sections;
  const { favourites, recent } = useShelf();
  // Masters of one's own have a list below.
  const shelf = [...new Set([...favourites, ...recent])].filter(isPreset).flatMap((id) => findTemplate(id, { templates }) ?? []);

  const apply = (next: Template) => {
    applyTemplate(next);
    notify(t('master.applied', { name: nameOf(next) }));
  };
  const saveAsNew = async () => {
    if (!name.trim()) return;
    try {
      const style = differences(standardStyle(standard), master.style);
      const made = await keepTemplate(makeTemplate(name.trim(), { id: master.id, overrides: style, logo: null, publisherLogo: null }));
      // The article now uses the new master, with nothing changed for it alone.
      editMaster(`identity.${made.id}`, (m) => void Object.assign(m, { id: made.id, name: made.name, version: made.version, inherited: copyOf(m.style) }));
      notify(t('master.savedNotice', { name: made.name }));
      setName('');
    } catch (error) {
      console.error('Saving the master failed', error);
      show({ kind: 'error', message: t('error.storage'), untouched: false });
    }
  };

  return (
    <>
      <Group title={t('master.current')}>
        <p className="master-now">
          <strong>{nameOf(master)}</strong>
          <span>{t('master.version', { n: master.version })}</span>
        </p>
        {changes > 0 && (
          <>
            <p className="field-note">{t('master.changes', { n: changes })}</p>
            <button type="button" className="btn btn-small" onClick={() => editMaster(`reset.${Date.now()}`, (m) => void (m.style = copyOf(m.inherited)))}>
              {t('master.changes.reset')}
            </button>
          </>
        )}
        {newer && (
          <div className="master-newer" role="status">
            <p>{t('master.newer', { n: newer.version })}</p>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                applyTemplate(newer, { keep: true });
                notify(t('master.updated', { name: nameOf(newer) }));
              }}
            >
              {t('master.newer.take')}
            </button>
          </div>
        )}
        <button type="button" className="btn btn-primary" onClick={() => show({ kind: 'library' })}>
          <Icon name="thumbs" />
          {t('library.open')}
        </button>
        <button type="button" className="btn" onClick={() => void openDesigner()}>
          <Icon name="guides" />
          {t('designer.open')}
        </button>
      </Group>

      <Group title={t('master.identity')}>
        <SelectField
          label={t('journal.profile')}
          value={profile?.id ?? ''}
          options={[{ value: '', label: t('journal.none') }, ...journals.map((j) => ({ value: j.id, label: j.journal.title || t('journal.unnamed') }))]}
          onChange={(id) => applyJournal(journals.find((j) => j.id === id) ?? null)}
        />
        {sections.length > 0 && (
          <SelectField
            label={t('journal.section')}
            hint={t('journal.section.hint')}
            value={section ?? ''}
            options={[{ value: '', label: t('journal.section.none') }, ...sections.map((s) => ({ value: s.id, label: s.name || t('journal.unnamed') }))]}
            onChange={(id) => applyJournal(profile ?? { id: master.journal.profile ?? '', updatedAt: 0, journal: master.journal, logo: master.logo, publisherLogo: master.publisherLogo }, id || null)}
          />
        )}
        <button type="button" className="btn btn-small" onClick={() => show({ kind: 'journals', id: profile?.id ?? null })}>
          {t('journal.manage')}
        </button>
        <p className="field-note">{t('journal.copy')}</p>
        {IDENTITY.map((key) => (
          <TextField
            key={key}
            label={t(key === 'title' ? 'master.journalTitle' : key === 'abbreviation' ? 'journal.abbreviation' : `master.${key}`)}
            value={master.journal[key]}
            error={(key === 'issn' || key === 'eissn') && master.journal[key].trim() && !isValidIssn(master.journal[key]) ? t('master.issn.invalid') : null}
            onChange={(v) => editMaster(`journal.${key}`, (m) => void (m.journal[key] = v))}
          />
        ))}
        <ImageField label={t('master.logo')} image={master.logo} onChange={(image) => editMaster(`logo.${Date.now()}`, (m) => void (m.logo = image))} />
        <ImageField label={t('journal.publisherLogo')} image={master.publisherLogo} onChange={(image) => editMaster(`publisherLogo.${Date.now()}`, (m) => void (m.publisherLogo = image))} />
      </Group>

      <Group title={t('library.shelf')}>
        <ul className="master-list">
          {shelf.map((m) => (
            <MasterRow key={m.id} name={nameOf(m)} current={m.id === currentId(master.id)} onApply={() => apply(m)} />
          ))}
        </ul>
        <p className="field-note">{t('master.keepJournal')}</p>
      </Group>

      <Group title={t('master.saved')}>
        {templates.length === 0 && <p className="field-note">{t('master.saved.none')}</p>}
        <ul className="master-list">
          {templates.map((m) => (
            <MasterRow key={m.id} name={m.name} current={m.id === master.id} onApply={() => apply(m)} />
          ))}
        </ul>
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

function MasterRow({ name, current, onApply }: { name: string; current: boolean; onApply: () => void }) {
  const t = useT();
  return (
    <li className={current ? 'is-current' : undefined}>
      <span>{name}</span>
      <button type="button" className="btn btn-small" aria-label={`${t('master.apply')}: ${name}`} onClick={onApply}>
        {t('master.apply')}
      </button>
    </li>
  );
}

/** A logo, kept as it was given. It belongs to whoever `onChange` writes it to. */
export function ImageField({ label, image, onChange }: { label: string; image: BrandImage | null; onChange: (image: BrandImage | null) => void }) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const url = useSyncExternalStore(subscribeResources, () => (image ? resourceUrl(image.resource) : null));
  const choose = async () => {
    const file = await pickFile('image/png,image/jpeg,image/webp');
    if (!file) return;
    setError(null);
    const resource = file.size <= MAX_LOGO_BYTES ? await imageResource(new Uint8Array(await file.arrayBuffer()), MAX_LOGO_BYTES) : null;
    const size = resource && (await decodedSize(resource.bytes, resource.type));
    if (!resource || !size) return setError(t('master.logo.invalid'));
    try {
      await saveResource(resource);
    } catch {
      return setError(t('error.storage'));
    }
    onChange({ resource: resource.id, ...size });
  };
  return (
    <div className="field" role="group" aria-label={label}>
      <span className="field-label">{label}</span>
      {url && <img className="logo-preview" src={url} alt="" />}
      <div className="btn-row">
        <button type="button" className="btn btn-small" onClick={() => void choose()}>
          {t('master.logo.choose')}
        </button>
        {image && (
          <button type="button" className="btn btn-small" onClick={() => onChange(null)}>
            {t('master.logo.remove')}
          </button>
        )}
      </div>
      <p className={`field-note${error ? ' is-error' : ''}`} role={error ? 'alert' : undefined}>
        {error ?? t('master.logo.hint')}
      </p>
    </div>
  );
}

/** What a new project starts with, from a journal's default or a master chosen by hand. */
export function startingMaster(templateId: string, journalId: string | null, sectionId: string | null): JournalMaster {
  const { journals, standard } = useLibrary.getState();
  const profile = journals.find((j) => j.id === journalId);
  const section = profile?.journal.sections.find((s) => s.id === sectionId);
  return instantiate(findTemplate(section?.master) ?? findTemplate(templateId) ?? findTemplate(DEFAULT_PRESET)!, standard, profile);
}
