import { useEffect, useState } from 'react';
import { MARKS, type ArticleLanguage, inlineText } from '../document/model';
import { sampleArticle } from '../document/sample';
import { BLOCK_KINDS } from '../editor/commands';
import { formatDate, useLocale, useT } from '../i18n';
import { PRESETS } from '../master/presets';
import { newProject, openAsCopy, openStored, pickAndOpen, recoverProject, removeProject, replaceLocal } from '../state/session';
import { useEditor } from '../state/store';
import { useUi, type Dialog as DialogState } from '../state/ui';
import { listProjects, type ProjectSummary } from '../storage/db';
import { FontsDialog } from './FontsDialog';
import { PdfDialog } from './PdfDialog';
import { blockKeys, keyLabel, markKeys, useMenus, type Command } from './commands';
import { LANGUAGE_OPTIONS } from './article/TitleForm';
import { CancelButton, Dialog } from './dialog';
import { CheckField, SelectField, TextField } from './fields';
import { Icon, Mark } from './Icon';
import { CiteDialog, CrossReferenceDialog, FormulaDialog, LinkDialog } from './InsertDialogs';
import { masterName, useSavedMasters } from './MasterPanel';
import { TableDialog } from './TableDialog';
import { VersionsDialog } from './VersionsDialog';

export function Dialogs() {
  const table = useUi((s) => s.table);
  return (
    <>
      {table !== null && <TableDialog key={table} id={table} />}
      <CurrentDialog />
    </>
  );
}

function CurrentDialog() {
  const dialog = useUi((s) => s.dialog);
  switch (dialog?.kind) {
    case 'new':
      return <NewDialog />;
    case 'open':
      return <OpenDialog />;
    case 'conflict':
      return <ConflictDialog dialog={dialog} />;
    case 'error':
      return <ErrorDialog dialog={dialog} />;
    case 'shortcuts':
      return <ShortcutsDialog />;
    case 'about':
      return <AboutDialog />;
    case 'versions':
      return <VersionsDialog />;
    case 'pdf':
      return <PdfDialog />;
    case 'fonts':
      return <FontsDialog key={dialog.for} target={dialog.for} />;
    case 'cite':
      return <CiteDialog dialog={dialog} />;
    case 'xref':
      return <CrossReferenceDialog dialog={dialog} />;
    case 'formula':
      return <FormulaDialog dialog={dialog} />;
    case 'link':
      return <LinkDialog dialog={dialog} />;
    case undefined:
      return null;
  }
}

function NewDialog() {
  const t = useT();
  const locale = useLocale();
  const [saved] = useSavedMasters();
  const [name, setName] = useState('');
  const [language, setLanguage] = useState<ArticleLanguage>(locale);
  // Until the user picks a master, suggest the one that suits the language.
  const [chosen, setChosen] = useState<string | null>(null);
  const masterId = chosen ?? (language === 'en' ? 'builtin:classic' : 'builtin:east-asian');
  const [sample, setSample] = useState(false);
  const [busy, setBusy] = useState(false);
  const masters = [...PRESETS, ...saved];
  const create = async () => {
    const master = masters.find((m) => m.id === masterId);
    if (!master || busy) return;
    setBusy(true);
    const article = sample ? sampleArticle(language) : undefined;
    await newProject({ name: name.trim() || (article && inlineText(article.title)) || t('new.defaultName'), language, master, article });
    setBusy(false);
  };
  return (
    <Dialog
      title={t('new.title')}
      onSubmit={() => void create()}
      actions={
        <>
          <CancelButton />
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {t('new.create')}
          </button>
        </>
      }
    >
      <TextField label={t('new.name')} value={name} onChange={setName} placeholder={t('new.defaultName')} />
      <SelectField<ArticleLanguage> label={t('field.articleLanguage')} hint={t('field.articleLanguage.hint')} value={language} options={LANGUAGE_OPTIONS} onChange={setLanguage} />
      <SelectField label={t('new.master')} value={masterId} options={masters.map((m) => ({ value: m.id, label: masterName(m, t) }))} onChange={setChosen} />
      <CheckField label={t('new.sample')} checked={sample} onChange={setSample} />
    </Dialog>
  );
}

export function ProjectList({ onEmpty }: { onEmpty: string }) {
  const t = useT();
  const locale = useLocale();
  const openId = useEditor((s) => s.project?.id);
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const load = () =>
    listProjects().then(setProjects, (error: unknown) => {
      console.error('Listing projects failed', error);
      setProjects([]);
    });
  useEffect(() => {
    void load();
  }, []);
  const remove = async (project: ProjectSummary) => {
    if (!window.confirm(t('open.deleteConfirm', { name: project.name }))) return;
    await removeProject(project.id, project.name);
    await load();
  };
  if (!projects) return null;
  if (!projects.length) return <p className="field-note">{onEmpty}</p>;
  return (
    <ul className="project-list">
      {projects.map((project) => (
        <li key={project.id}>
          <button type="button" className="project-open" disabled={project.damaged || project.id === openId} onClick={() => void openStored(project.id, project.name)}>
            <strong>{project.name || t('new.defaultName')}</strong>
            <span>{project.damaged ? t('open.damaged') : project.id === openId ? t('open.current') : project.title}</span>
            <time dateTime={new Date(project.updatedAt).toISOString()} title={t('open.updated')}>
              {formatDate(project.updatedAt, locale)}
            </time>
          </button>
          {project.damaged && (
            <button type="button" className="btn btn-small" onClick={() => void recoverProject(project.id)}>
              {t('open.recover')}
            </button>
          )}
          <button type="button" className="tool" aria-label={`${t('open.delete')}: ${project.name}`} title={t('open.delete')} onClick={() => void remove(project)}>
            <Icon name="trash" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function OpenDialog() {
  const t = useT();
  return (
    <Dialog
      size="wide"
      title={t('open.title')}
      actions={
        <>
          <button type="button" className="btn" onClick={() => void pickAndOpen('open')}>
            <Icon name="open" />
            {t('start.openFile')}
          </button>
          <CancelButton />
        </>
      }
    >
      <h3>{t('start.recent')}</h3>
      <ProjectList onEmpty={t('start.none')} />
    </Dialog>
  );
}

function ConflictDialog({ dialog: { file, local } }: { dialog: Extract<DialogState, { kind: 'conflict' }> }) {
  const t = useT();
  const locale = useLocale();
  const isOpen = useEditor((s) => s.project?.id === local.id);
  const show = useUi((s) => s.show);
  return (
    <Dialog
      size="wide"
      title={t('conflict.title')}
      onSubmit={() => void openAsCopy(file)}
      actions={
        <>
          <button type="button" className="btn" onClick={() => void replaceLocal(file)}>
            {t('conflict.replace')}
          </button>
          <button type="button" className="btn" onClick={() => (isOpen ? show(null) : void openStored(local.id, local.name))}>
            {t('conflict.local')}
          </button>
          <button type="submit" className="btn btn-primary">
            {t('conflict.copy')}
          </button>
        </>
      }
    >
      <p>{t('conflict.body', { name: local.name, local: formatDate(local.updatedAt, locale, 'medium'), file: formatDate(file.project.updatedAt, locale, 'medium') })}</p>
    </Dialog>
  );
}

function ErrorDialog({ dialog: { message, untouched } }: { dialog: Extract<DialogState, { kind: 'error' }> }) {
  const t = useT();
  const close = () => useUi.getState().show(null);
  return (
    <Dialog
      title={t('error.title')}
      onSubmit={close}
      actions={
        <button type="submit" className="btn btn-primary">
          {t('common.close')}
        </button>
      }
    >
      <p>{message}</p>
      {untouched && <p className="field-note">{t('error.untouched')}</p>}
    </Dialog>
  );
}

function ShortcutsDialog() {
  const t = useT();
  const general = useMenus()
    .filter((m) => m.id !== 'format')
    .flatMap((m) => m.entries)
    .filter((e): e is Command => typeof e === 'object' && 'keys' in e && e.keys !== undefined)
    .map((c) => [c.label, c.keys!] as const);
  const format = [...BLOCK_KINDS.map((k) => [t(`format.${k}`), blockKeys[k]] as const), ...MARKS.map((m) => [t(`format.${m}`), markKeys[m]] as const)].flatMap(([label, keys]) => (keys ? [[label, keys] as const] : []));
  return (
    <Dialog size="wide" title={t('help.shortcuts')}>
      <div className="shortcuts">
        {([['shortcuts.general', general], ['shortcuts.format', format]] as const).map(([title, rows]) => (
          <section key={title}>
            <h3>{t(title)}</h3>
            <dl>
              {rows.map(([label, keys]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    <kbd>{keyLabel(keys)}</kbd>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}

function AboutDialog() {
  const t = useT();
  return (
    <Dialog title={t('help.about')}>
      <div className="about-name">
        <Mark />
        <div>
          <strong>{t('app.name')}</strong>
          <span>{t('about.version', { version: __APP_VERSION__ })}</span>
        </div>
      </div>
      <p>{t('about.privacy')}</p>
      <p>{t('about.licence')}</p>
      {/* Both notices are required by the licence of the code reused from PSG Book Cover Studio; see NOTICE. */}
      <p className="field-note">
        © 2026 Panorama Scholarly Group Limited
        <br />
        Based on PSG Book Cover Studio, © 全景印務
      </p>
      <p className="about-links">
        <a href="https://github.com/WENSHAO521/PSG-Scholarly-Typesetting-Studio" target="_blank" rel="noreferrer">
          {t('about.source')}
        </a>
        <a href="/third-party-licenses.txt" target="_blank" rel="noreferrer">
          {t('about.thirdParty')}
        </a>
      </p>
    </Dialog>
  );
}
