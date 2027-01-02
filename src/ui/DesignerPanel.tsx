import { useState } from 'react';
import { PRESETS } from '../master/presets';
import { writeMasterFile, masterFileImages, masterFileName, MASTER_MIME } from '../master/file';
import { overriddenPaths, type Template } from '../master/template';
import { formatDate, useLocale, useT } from '../i18n';
import { closeDesigner, design, isDirty, useDesigner } from '../state/designer';
import { applyTemplate, keepTemplate, makeTemplate, removeTemplate, saveGroupStandard, saveNextVersion, useLibrary } from '../state/library';
import { importMasterFile } from '../state/masters';
import { download } from '../state/session';
import { useEditor } from '../state/store';
import { useUi } from '../state/ui';
import { loadResources } from '../storage/db';
import { saveMaster } from './commands';
import { SelectField, TextAreaField, TextField } from './fields';
import { Icon } from './Icon';
import { ImageField, useLoadedLibrary } from './MasterPanel';
import { useTemplateName } from './names';

/** Left of the drawing board: every master there is, and what can be done with the one on the board. */
export function DesignerPanel() {
  const t = useT();
  const nameOf = useTemplateName();
  const { templates } = useLoadedLibrary();
  const { board, saved, preview, edit } = useDesigner();
  const project = useEditor((s) => s.project);
  const { notify, show } = useUi();
  if (!board) return null;
  const { template } = board;
  const own = template !== null && templates.some((m) => m.id === template.id);
  const dirty = isDirty({ board, saved });

  /** Nothing designed is lost without a question. */
  const leave = (then: () => void) => {
    if (!dirty || window.confirm(t('designer.discard'))) then();
  };
  const attempt = async (action: () => Promise<string | null>) => {
    try {
      const message = await action();
      if (message) notify(message);
    } catch (error) {
      console.error('The master could not be stored', error);
      show({ kind: 'error', message: t('error.storage'), untouched: false });
    }
  };
  const duplicate = (from: Template) =>
    attempt(async () => {
      const made = await keepTemplate(makeTemplate(t('designer.copyOf', { name: nameOf(from) }), from));
      design(made);
      return t('master.savedNotice', { name: made.name });
    });
  const remove = (target: Template) =>
    attempt(async () => {
      if (!window.confirm(t('master.deleteConfirm', { name: target.name }))) return null;
      await removeTemplate(target.id);
      design(PRESETS[0]!);
      return null;
    });
  const exportFile = (target: Template) =>
    attempt(async () => {
      const { standard, journals } = useLibrary.getState();
      const journal = journals.find((j) => j.journal.master === target.id) ?? null;
      const bytes = await writeMasterFile({ ...target, name: nameOf(target) }, standard, journal, await loadResources(masterFileImages({ template: target, journal })));
      const file = masterFileName(nameOf(target));
      download(file, bytes, MASTER_MIME);
      return t('notice.exported', { file });
    });

  const row = (m: Template) => (
    <li key={m.id}>
      <button type="button" className="outline-item" aria-current={m.id === template?.id || undefined} onClick={() => m.id !== template?.id && leave(() => design(m))}>
        <span className="outline-label">{nameOf(m)}</span>
        {m.version > 1 && <span className="outline-page">{t('master.version', { n: m.version })}</span>}
      </button>
    </li>
  );
  return (
    <section className="designer" aria-label={t('designer.title')}>
      <div className="designer-head">
        <h2>{t('designer.title')}</h2>
        <button type="button" className="btn btn-small" onClick={() => leave(closeDesigner)}>
          {t('designer.close')}
        </button>
      </div>
      <div className="panel-scroll">
        <div className="designer-actions">
          <h3>{template ? nameOf({ id: template.id, name: board.name }) : t('designer.standard')}</h3>
          <p className="field-note">{!template ? t('designer.standard.note') : own ? t('designer.differs', { n: overriddenPaths(template.overrides).length }) : t('designer.builtin.note')}</p>
          <div className="btn-row">
            <button type="button" className="btn btn-primary" disabled={own || !template ? !dirty : false} onClick={() => void saveMaster()}>
              <Icon name="save" />
              {t(own || !template ? 'designer.save' : 'designer.saveCopy')}
            </button>
            {project && template && (
              <button type="button" className="btn" disabled={dirty} title={dirty ? t('designer.apply.first') : undefined} onClick={() => (applyTemplate(template), notify(t('master.applied', { name: nameOf(template) })))}>
                {t('designer.apply')}
              </button>
            )}
          </div>
          {template && (
            <div className="btn-row">
              <button type="button" className="btn btn-small" onClick={() => leave(() => void duplicate(template))}>
                {t('designer.duplicate')}
              </button>
              <button type="button" className="btn btn-small" disabled={dirty} onClick={() => void exportFile(template)}>
                {t('designer.export')}
              </button>
              {own && (
                <>
                  <button type="button" className="btn btn-small" onClick={() => leave(() => show({ kind: 'master-versions', id: template.id }))}>
                    {t('designer.versions')}
                  </button>
                  <button type="button" className="btn btn-small btn-danger" onClick={() => void remove(template)}>
                    {t('master.delete')}
                  </button>
                </>
              )}
            </div>
          )}
          {!template && (
            <button type="button" className="btn btn-small" onClick={() => window.confirm(t('designer.standard.resetConfirm')) && void attempt(async () => (await saveGroupStandard(null), design(null), t('designer.standard.saved')))}>
              {t('designer.standard.reset')}
            </button>
          )}
          {own && (
            <>
              <TextField label={t('master.name')} value={board.name} onChange={(v) => edit('name', (b) => void (b.name = v))} />
              <TextAreaField label={t('designer.description')} rows={2} maxLength={2_000} value={board.description} onChange={(v) => edit('description', (b) => void (b.description = v))} />
              <ImageField label={t('designer.logo')} image={board.logo} onChange={(image) => edit(`logo.${Date.now()}`, (b) => void (b.logo = image))} />
              <ImageField label={t('journal.publisherLogo')} image={board.publisherLogo} onChange={(image) => edit(`publisherLogo.${Date.now()}`, (b) => void (b.publisherLogo = image))} />
            </>
          )}
        </div>
        <SelectField
          label={t('designer.preview')}
          value={project ? preview : 'sample'}
          options={[{ value: 'sample' as const, label: t('designer.preview.sample') }, ...(project ? [{ value: 'article' as const, label: t('designer.preview.article') }] : [])]}
          onChange={(v) => useDesigner.setState({ preview: v })}
        />
        <h3>{t('designer.levels')}</h3>
        <ul>
          <li>
            <button type="button" className="outline-item" aria-current={!template || undefined} onClick={() => template && leave(() => design(null))}>
              <span className="outline-label">{t('designer.standard')}</span>
            </button>
          </li>
        </ul>
        <h3>{t('master.saved')}</h3>
        {templates.length === 0 && <p className="field-note">{t('master.saved.none')}</p>}
        <ul>{templates.map(row)}</ul>
        <h3>{t('master.builtin')}</h3>
        <ul>{PRESETS.map(row)}</ul>
        <div className="btn-row">
          <button type="button" className="btn btn-small" onClick={() => leave(() => void attempt(async () => (design(await keepTemplate(makeTemplate(t('designer.newName'), null))), null)))}>
            <Icon name="plus" />
            {t('designer.new')}
          </button>
          <button type="button" className="btn btn-small" onClick={() => leave(() => void importMasterFile())}>
            <Icon name="import" />
            {t('designer.import')}
          </button>
          <button type="button" className="btn btn-small" onClick={() => show({ kind: 'journals', id: null })}>
            {t('journal.manage')}
          </button>
        </div>
      </div>
    </section>
  );
}

/** Earlier versions of a master. Taking one back saves it as the newest. */
export function MasterVersionsList({ versions, onDone }: { versions: Template[]; onDone: () => void }) {
  const t = useT();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const restore = async (version: Template) => {
    setBusy(true);
    try {
      design(await saveNextVersion({ ...version, version: versions[0]!.version }));
      onDone();
    } finally {
      setBusy(false);
    }
  };
  return (
    <ul className="project-list">
      {versions.map((version, i) => (
        <li key={version.version}>
          <span className="project-open is-static">
            <strong>{t('master.version', { n: version.version })}</strong>
            <span>{version.name}</span>
            <time dateTime={new Date(version.updatedAt).toISOString()}>{formatDate(version.updatedAt, locale)}</time>
          </span>
          <button type="button" className="btn btn-small" disabled={i === 0 || busy} aria-label={`${t('versions.restore')}: ${t('master.version', { n: version.version })}`} onClick={() => void restore(version)}>
            {t('versions.restore')}
          </button>
        </li>
      ))}
    </ul>
  );
}
