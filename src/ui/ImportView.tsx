import { useMemo, useState } from 'react';
import { authorName, blockText, inlineText, isEmpty, type Article, type ArticleLanguage } from '../document/model';
import { statementHeading } from '../document/wording';
import { blockSourceText, isBlank } from '../docx/manuscript';
import { useT, type Translate } from '../i18n';
import { ROLES, type Role } from '../import/recognise';
import { DEFAULT_PRESET } from '../master/presets';
import { allTemplates } from '../state/library';
import { assignRole, cancelImport, finishImport, setImportLanguage, startImport, useImport, type Review } from '../state/manuscript';
import { pickFile } from '../state/session';
import { useUi } from '../state/ui';
import { LANGUAGE_OPTIONS } from './article/TitleForm';
import { SelectField, TextField } from './fields';
import { Icon } from './Icon';
import { ManuscriptView, roleName } from './ManuscriptView';
import { startingMaster, useLoadedLibrary } from './MasterPanel';
import { useTemplateName } from './names';

const STEPS = ['choose', 'read', 'review', 'create'] as const;

/** Importing a manuscript: choose, read, review, create. It covers the workspace; the open project stays as it is behind it. */
export function ImportView() {
  const t = useT();
  const current = useImport((s) => s.current)!;
  const step = current.stage === 'reading' ? 1 : current.stage === 'review' ? 2 : 0;
  const choose = async () => {
    const file = await pickFile('.docx');
    if (file) await startImport(file);
  };
  return (
    <main className="import" aria-label={t('import.title')}>
      <header className="import-head">
        <h1>{t('import.title')}</h1>
        <ol className="steps">
          {STEPS.map((name, i) => (
            <li key={name} aria-current={i === step ? 'step' : undefined} className={i < step ? 'is-done' : undefined}>
              {t(`import.step.${name}`)}
            </li>
          ))}
        </ol>
        <button type="button" className="btn" onClick={cancelImport}>
          {t('common.cancel')}
        </button>
      </header>
      {current.stage === 'review' ? (
        <ReviewStep review={current} />
      ) : (
        <div className="import-start">
          {current.stage === 'reading' && (
            <p role="status">
              {t('import.reading')} <strong>{current.fileName}</strong>
            </p>
          )}
          {current.stage === 'failed' && (
            <p className="import-problem" role="alert">
              <Icon name="alert" />
              {t(`import.problem.${current.problem}`, { file: current.fileName })}
            </p>
          )}
          {current.stage !== 'reading' && (
            <>
              <button type="button" className="btn btn-primary" onClick={() => void choose()}>
                <Icon name="open" />
                {t(current.stage === 'failed' ? 'import.another' : 'import.pick')}
              </button>
              <p className="field-note">{t('import.lead')}</p>
            </>
          )}
        </div>
      )}
    </main>
  );
}

function ReviewStep({ review }: { review: Review }) {
  const t = useT();
  const { manuscript, images, assignments, built, language, fileName } = review;
  const library = useLoadedLibrary();
  const nameOf = useTemplateName();
  const [name, setName] = useState(fileName.replace(/\.docx$/i, ''));
  const [chosen, setChosen] = useState<string | null>(null);
  const [range, setRange] = useState<[number, number] | null>(null);
  const [filter, setFilter] = useState<'all' | 'unsure' | 'left-out'>('all');
  const [busy, setBusy] = useState(false);
  const masters = allTemplates(library);
  const [journalId, setJournalId] = useState<string | null>(null);
  const masterId = chosen ?? library.journals.find((j) => j.id === journalId)?.journal.master ?? DEFAULT_PRESET;

  const open = useMemo(() => {
    const unsure: number[] = [];
    const leftOut: number[] = [];
    assignments.forEach(({ role, confidence }, i) => {
      if (isBlank(manuscript.blocks[i]!)) return;
      if (confidence === 'unsure') unsure.push(i);
      if (role === 'left-out') leftOut.push(i);
    });
    return { unsure, leftOut };
  }, [assignments, manuscript]);
  const only = useMemo(() => (filter === 'all' ? undefined : new Set(filter === 'unsure' ? open.unsure : open.leftOut)), [filter, open]);

  const go = (index: number) => {
    setFilter('all');
    setRange([index, index]);
    setTimeout(() => document.querySelector(`.manuscript [data-block="${index}"]`)?.scrollIntoView({ block: 'center' }));
  };
  const create = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await finishImport(name.trim() || inlineText(built.article.title) || t('new.defaultName'), startingMaster(masterId, journalId, null));
    } catch (error) {
      console.error('Creating the project failed', error);
      useUi.getState().show({ kind: 'error', message: t('error.storage'), untouched: true });
    }
    setBusy(false);
  };
  const role = range && assignments[range[1]]?.role;
  const count = range ? Math.abs(range[1] - range[0]) + 1 : 0;
  return (
    <>
      <section className="import-source" aria-label={t('import.manuscript')}>
        <div className="panel-head">
          <h2 className="panel-title">{t('import.manuscript')}</h2>
          <SelectField row label={t('import.show')} value={filter} options={[{ value: 'all', label: t('import.show.all') }, { value: 'unsure', label: t('import.show.unsure', { n: open.unsure.length }) }, { value: 'left-out', label: t('import.show.leftOut', { n: open.leftOut.length }) }]} onChange={setFilter} />
        </div>
        <p className="field-note import-tip">{t('import.tip')}</p>
        <div className="panel-scroll">
          <ManuscriptView
            manuscript={manuscript}
            images={images}
            roles={assignments}
            only={only}
            range={range}
            onPick={(index, extend) => setRange(extend && range ? [range[0], index] : [index, index])}
            control={
              range && role ? (
                <div className="role-control">
                  <SelectField<Role> row label={count > 1 ? t('import.roleOf', { n: count }) : t('import.role')} value={role} options={ROLES.map((value) => ({ value, label: roleName(value, t) }))} onChange={(v) => assignRole(range[0], range[1], v)} />
                </div>
              ) : null
            }
          />
        </div>
      </section>

      <section className="import-result" aria-label={t('import.structure')}>
        <h2 className="panel-title">{t('import.structure')}</h2>
        <div className="panel-scroll">
          <Structure review={review} onGo={go} />
        </div>
      </section>

      <aside className="import-checks" aria-label={t('import.checks')}>
        <h2 className="panel-title">{t('import.checks')}</h2>
        <div className="panel-scroll">
          <Checks review={review} unsure={open.unsure} leftOut={open.leftOut} onGo={go} />
        </div>
        <form
          className="import-create"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <TextField label={t('new.name')} value={name} onChange={setName} />
          <div className="field-pair">
            <SelectField<ArticleLanguage> label={t('field.articleLanguage')} value={language} options={LANGUAGE_OPTIONS} onChange={setImportLanguage} />
            {library.journals.length > 0 && <SelectField label={t('journal.profile')} value={journalId ?? ''} options={[{ value: '', label: t('journal.none') }, ...library.journals.map((j) => ({ value: j.id, label: j.journal.title || t('journal.unnamed') }))]} onChange={(v) => setJournalId(v || null)} />}
            <SelectField label={t('new.master')} value={masterId} options={masters.map((m) => ({ value: m.id, label: nameOf(m) }))} onChange={setChosen} />
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {t('import.create')}
          </button>
          <p className="field-note">{t('import.unconfirmed')}</p>
        </form>
      </aside>
    </>
  );
}

/** The article as it was understood, with a way back to the paragraph each entry came from. */
function Structure({ review, onGo }: { review: Review; onGo: (index: number) => void }) {
  const t = useT();
  const { built } = review;
  const { article, sources } = built;
  const row = (label: string, value: string, key: string) => {
    const at = sources[key]?.[0];
    return (
      <div className={`result-row${value ? '' : ' is-missing'}`} key={key + label}>
        <dt>{label}</dt>
        <dd>{at === undefined ? <span>{value || t('import.notFound')}</span> : <button type="button" onClick={() => onGo(at)}>{value || t('import.notFound')}</button>}</dd>
      </div>
    );
  };
  const counts = { heading: 0, paragraph: 0, listItem: 0, quote: 0, figure: 0, table: 0, equation: 0 };
  article.body.forEach((b) => (counts[b.type] += isTextEmpty(b) ? 0 : 1));
  return (
    <>
      <dl className="result">
        {row(t('field.articleType'), t(`type.${article.type}`), 'type')}
        {row(t('field.title'), inlineText(article.title), 'title')}
        {!isEmpty(article.subtitle) && row(t('field.subtitle'), inlineText(article.subtitle), 'title')}
        {article.authors.length === 0 && row(t('part.authors'), '', 'authors')}
        {article.authors.map((a) => row(a.corresponding ? t('import.corresponding') : t('import.author'), [authorName(a), a.affiliations.map((id) => article.affiliations.findIndex((x) => x.id === id) + 1).join(', '), a.email, a.orcid].filter(Boolean).join(' · '), a.id))}
        {article.affiliations.map((a, i) => row(t('import.affiliation', { n: i + 1 }), a.name, a.id))}
        {row(t('part.abstract'), summary(article.abstract.map(blockText).join(' ')), 'abstract')}
        {row(t('part.keywords'), article.keywords.join(' · '), 'keywords')}
        {article.translations.map((x) => row(t('part.translations'), summary([inlineText(x.title), x.abstract.map(blockText).join(' '), x.keywords.join(' · ')].filter(Boolean).join(' · ')), 'translations'))}
        {(['doi', 'received', 'revised', 'accepted', 'published'] as const).filter((k) => article.publication[k]).map((k) => row(t(`field.${k}`), article.publication[k], 'publication'))}
      </dl>
      <h3>{t('part.body')}</h3>
      <p className="field-note">{t('import.counts', counts)}</p>
      <ul className="result-tree">
        {article.body.flatMap((b) => {
          const label = b.type === 'heading' ? inlineText(b.content) : b.type === 'figure' || b.type === 'table' ? [t(`object.${b.type}`), b.label, inlineText(b.caption) || t('object.noCaption')].filter(Boolean).join(' · ') : null;
          return label === null ? [] : [
            <li key={b.id} className={b.type === 'heading' ? undefined : 'is-object'} style={{ paddingLeft: b.type === 'heading' ? (b.level - 1) * 14 : 28 }}>
              <button type="button" onClick={() => onGo(sources[b.id]![0]!)}>{label || t('structure.untitled')}</button>
            </li>,
          ];
        })}
      </ul>
      <h3>{t('part.statements')}</h3>
      <dl className="result">
        {article.statements.length === 0 && <p className="field-note">{t('statements.none')}</p>}
        {article.statements.map((s) => row(statementHeading(article.language, s) || t(`statement.${s.kind}`), summary(s.content.map(blockText).join(' ')), s.id))}
      </dl>
      <h3>{t('part.references')}</h3>
      <p className="field-note">{t('import.referenceCount', { references: article.references.length, notes: article.notes.length })}</p>
    </>
  );
}

const isTextEmpty = (b: Article['body'][number]) => 'content' in b && isEmpty(b.content);
const summary = (text: string) => (text.length > 220 ? `${text.slice(0, 220)}…` : text);

function missingEntries({ article }: Review['built'], t: Translate): string[] {
  const missing: string[] = [];
  if (isEmpty(article.title)) missing.push(t('field.title'));
  if (!article.authors.length) missing.push(t('part.authors'));
  if (article.authors.length && !article.authors.some((a) => a.corresponding)) missing.push(t('field.corresponding'));
  if (article.authors.length && !article.affiliations.length) missing.push(t('field.affiliations'));
  if (article.authors.some((a) => !a.orcid)) missing.push(t('field.orcid'));
  if (!article.abstract.some((b) => blockText(b).trim())) missing.push(t('part.abstract'));
  if (!article.keywords.length) missing.push(t('part.keywords'));
  if (!article.references.length) missing.push(t('part.references'));
  const { publication } = article;
  if (!publication.doi) missing.push(t('field.doi'));
  if (!publication.received) missing.push(t('field.received'));
  if (!publication.accepted) missing.push(t('field.accepted'));
  for (const kind of ['funding', 'competing-interests', 'ethics', 'data-availability', 'credit', 'ai-use'] as const) if (!article.statements.some((s) => s.kind === kind)) missing.push(t(`statement.${kind}`));
  return missing;
}

function Checks({ review, unsure, leftOut, onGo }: { review: Review; unsure: number[]; leftOut: number[]; onGo: (index: number) => void }) {
  const t = useT();
  const { manuscript, built } = review;
  const figures = built.article.body.filter((b) => b.type === 'figure').length;
  const tables = built.article.body.filter((b) => b.type === 'table').length;
  const missing = missingEntries(built, t);
  const entry = (i: number) => (
    <li key={i}>
      <button type="button" onClick={() => onGo(i)}>
        {summary(blockSourceText(manuscript.blocks[i]!).replace(/\s+/g, ' ').trim()).slice(0, 90) || t('object.figure')}
      </button>
    </li>
  );
  const lost = built.notices.find((n) => n.code === 'lost-text');
  const notices = built.notices.flatMap(({ code, ...n }) => (code === 'lost-text' ? [] : [{ code, ...n }]));
  return (
    <>
      <dl className="figures">
        <div>
          <dt>{t('import.figures')}</dt>
          <dd className="num">{figures}</dd>
        </div>
        <div>
          <dt>{t('import.tables')}</dt>
          <dd className="num">{tables}</dd>
        </div>
        <div>
          <dt>{t('import.pictures')}</dt>
          <dd className="num">{manuscript.pictures.length}</dd>
        </div>
        <div>
          <dt>{t('import.equations')}</dt>
          <dd className="num">{built.article.body.filter((b) => b.type === 'equation').length}</dd>
        </div>
      </dl>
      <section className={lost ? 'check-list is-problem' : 'check-list is-good'}>
        <h3>
          <Icon name={lost ? 'alert' : 'check'} />
          {t(lost ? 'import.lost' : 'import.complete', { n: lost?.count ?? 0 })}
        </h3>
        {lost && <ul>{lost.at.map(entry)}</ul>}
      </section>
      <section className="check-list">
        <h3>{t('import.unsure', { n: unsure.length })}</h3>
        {unsure.length === 0 ? <p className="field-note">{t('import.unsure.none')}</p> : <ul>{unsure.map(entry)}</ul>}
      </section>
      <section className="check-list">
        <h3>{t('import.leftOut', { n: leftOut.length })}</h3>
        {leftOut.length === 0 ? <p className="field-note">{t('import.leftOut.none')}</p> : <ul>{leftOut.map(entry)}</ul>}
      </section>
      <section className="check-list">
        <h3>{t('import.missing', { n: missing.length })}</h3>
        <p>{missing.join(' · ')}</p>
        {missing.length > 0 && <p className="field-note">{t('import.missing.hint')}</p>}
      </section>
      <section className="check-list">
        <h3>{t('import.warnings', { n: manuscript.warnings.length + notices.length + (manuscript.columns > 1 ? 1 : 0) })}</h3>
        <ul className="warnings">
          {manuscript.columns > 1 && <li>{t('import.columns', { n: manuscript.columns })}</li>}
          {manuscript.warnings.map((w) => (
            <li key={w.code}>
              {t(`warning.${w.code}`, { n: w.count })}
              {w.detail && ' '}
              {w.detail && <span className="field-note">{summary(w.detail)}</span>}
            </li>
          ))}
          {notices.map((n) => (
            <li key={n.code}>
              {t(`notice.import.${n.code}`, { n: n.count })}
              {n.at.length > 0 && (
                <button type="button" className="link-button" onClick={() => onGo(n.at[0]!)}>
                  {t('import.go')}
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

