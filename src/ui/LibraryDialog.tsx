import { useEffect, useMemo, useRef, useState } from 'react';
import { ARTICLE_TYPES, type ArticleLanguage, type ArticleType } from '../document/model';
import { masterSample } from '../document/sample';
import { useFonts } from '../fonts/local';
import { useLocale, useT, type MessageKey } from '../i18n';
import { DISCIPLINES, LAYOUTS, layoutsOf, purposeOf, referenceOf, sampleType, type Discipline, type Layout } from '../master/catalog';
import type { JournalProfile } from '../master/journal';
import type { LayoutStyle } from '../master/model';
import { currentId, isPreset } from '../master/presets';
import { compare, type Compared } from '../master/rebuilt';
import { instantiate, NO_IDENTITY, standardVersion, templateStyle, type GroupStandard, type Identity, type Template } from '../master/template';
import { createProject, type Project } from '../project/model';
import { openDesigner } from '../state/designer';
import { allTemplates, applyTemplate, identityOf, keepJournal, keepTemplate, makeTemplate } from '../state/library';
import { useShelf } from '../state/shelf';
import { useEditor } from '../state/store';
import { useUi } from '../state/ui';
import { usePictures } from '../typeset/pictures';
import { Dialog } from './dialog';
import { SelectField } from './fields';
import { fontLabel } from './FontsDialog';
import { Icon } from './Icon';
import { useLoadedLibrary } from './MasterPanel';
import { useTemplateName } from './names';

type Shown = 'all' | 'rebuilt' | 'favourites' | 'recent' | 'own';
/** Pages shown of one master; the rest of a long article looks like these. */
const PAGES = 6;

/** A complete article of the kind a master is for, without any journal's identity. */
function sampleWith(template: Template, type: ArticleType, standard: GroupStandard, language: ArticleLanguage): Project {
  const { article, journal } = masterSample(language);
  const notice = type === 'correction' || type === 'retraction' || type === 'book-review';
  return createProject({ name: '', language, master: instantiate(template, standard, { ...NO_IDENTITY, journal }), article: { ...article, type, reviewedWork: notice ? article.reviewedWork : '' } });
}

/** Every master there is, as it really comes out, with what is needed to find one and to start using it. */
export function LibraryDialog() {
  const t = useT();
  const nameOf = useTemplateName();
  const library = useLoadedLibrary();
  const { standard, templates } = library;
  const { favourites, recent, mark } = useShelf();
  const { show, notify } = useUi();
  const project = useEditor((s) => s.project);
  const language = useLocale();
  const all = allTemplates(library);
  const now = project && currentId(project.master.id);

  const [words, setWords] = useState('');
  const [shown, setShown] = useState<Shown>('all');
  const [discipline, setDiscipline] = useState<Discipline | ''>('');
  const [type, setType] = useState<ArticleType | ''>('');
  const [layout, setLayout] = useState<Layout | ''>('');
  const [chosen, setChosen] = useState<string | null>(null);

  const styles = useMemo(() => new Map(allTemplates({ templates }).map((m) => [m.id, templateStyle(m, standard)])), [templates, standard]);
  const sought = words.trim().toLocaleLowerCase();
  const about = (m: Template) => (isPreset(m.id) ? t(`library.about.${m.id.slice(8)}` as MessageKey) : m.description);
  // Rebuilt layouts come first: most journals start from one.
  const rank = (m: Template) => (referenceOf(m, templates) ? 0 : 1);
  const list = all
    .filter((m) => {
      const purpose = purposeOf(m, templates);
      return (
        (shown === 'all' || (shown === 'rebuilt' ? referenceOf(m, templates) : shown === 'own' ? !isPreset(m.id) : (shown === 'favourites' ? favourites : recent).includes(m.id))) &&
        (!discipline || purpose?.disciplines.includes(discipline)) &&
        (!type || purpose?.types.includes(type)) &&
        (!layout || layoutsOf(styles.get(m.id)!).includes(layout)) &&
        (!sought || `${nameOf(m)} ${m.name} ${about(m)}`.toLocaleLowerCase().includes(sought))
      );
    })
    .sort((a, b) => (shown === 'recent' ? recent.indexOf(a.id) - recent.indexOf(b.id) : rank(a) - rank(b)));
  const current = list.find((m) => m.id === chosen) ?? list.find((m) => m.id === now) ?? list[0];

  const apply = (template: Template) => {
    applyTemplate(template);
    notify(t('master.applied', { name: nameOf(template) }));
    show(null);
  };
  const duplicate = async (template: Template) => {
    try {
      const made = await keepTemplate(makeTemplate(t('designer.copyOf', { name: nameOf(template) }), template));
      show(null);
      await openDesigner(made.id);
    } catch (error) {
      console.error('The master could not be stored', error);
      show({ kind: 'error', message: t('error.storage'), untouched: false });
    }
  };

  const any = <T extends string>(options: readonly T[], label: (value: T) => string) => [{ value: '' as T | '', label: t('library.any') }, ...options.map((value) => ({ value: value as T | '', label: label(value) }))];
  return (
    <Dialog title={t('library.title')} size="full">
      <div className="library-filters">
        <label className="field">
          <span className="field-label">{t('library.search')}</span>
          <input className="input" type="search" value={words} onChange={(e) => setWords(e.target.value)} />
        </label>
        <SelectField<Shown> label={t('library.show')} value={shown} options={(['all', 'rebuilt', 'favourites', 'recent', 'own'] as const).map((value) => ({ value, label: t(`library.show.${value}`) }))} onChange={setShown} />
        <SelectField<Discipline | ''> label={t('library.discipline')} value={discipline} options={any(DISCIPLINES, (v) => t(`discipline.${v}`))} onChange={setDiscipline} />
        <SelectField<ArticleType | ''> label={t('library.type')} value={type} options={any(ARTICLE_TYPES, (v) => t(`type.${v}`))} onChange={setType} />
        <SelectField<Layout | ''> label={t('library.layout')} value={layout} options={any(LAYOUTS, (v) => t(`library.layout.${v}`))} onChange={setLayout} />
      </div>
      <div className="library">
        <div className="library-list" role="group" aria-label={t('library.title')}>
          <p className="field-note" role="status">
            {list.length ? t('library.count', { n: list.length, total: all.length }) : t(shown === 'favourites' && !favourites.length ? 'library.none.favourites' : 'library.none')}
          </p>
          <ul className="library-grid">
            {list.map((m) => (
              <li key={m.id} className={m.id === current?.id ? 'is-chosen' : undefined}>
                <button type="button" className="library-card" aria-pressed={m.id === current?.id} onClick={() => setChosen(m.id)} onDoubleClick={() => project && apply(m)}>
                  <Cover template={m} type={sampleType(m, templates)} standard={standard} language={language} style={styles.get(m.id)!} />
                  <strong>{nameOf(m)}</strong>
                  <span>
                    <Facts style={styles.get(m.id)!} />
                    {m.id === now && ` · ${t('library.inUse')}`}
                  </span>
                </button>
                <button type="button" className="tool library-star" aria-pressed={favourites.includes(m.id)} aria-label={`${t('library.favourite')}: ${nameOf(m)}`} title={t('library.favourite')} onClick={() => mark(m.id, !favourites.includes(m.id))}>
                  <Icon name="star" />
                </button>
              </li>
            ))}
          </ul>
        </div>
        {current && (
          <section className="library-detail" aria-label={nameOf(current)}>
            <h3>{nameOf(current)}</h3>
            {about(current) && <p>{about(current)}</p>}
            <div className="btn-row">
              {project ? (
                <button type="button" className="btn btn-primary" disabled={current.id === now && current.version === project.master.version} onClick={() => apply(current)}>
                  {t('library.apply')}
                </button>
              ) : (
                <button type="button" className="btn btn-primary" onClick={() => show({ kind: 'new', master: current.id })}>
                  {t('library.start')}
                </button>
              )}
              <button type="button" className="btn" onClick={() => void duplicate(current)}>
                {t('library.duplicate')}
              </button>
              {!isPreset(current.id) && (
                <button type="button" className="btn" onClick={() => show({ kind: 'master-versions', id: current.id })}>
                  {t('designer.versions')}
                </button>
              )}
            </div>
            <ForJournal key={`for ${current.id}`} template={current} />
            <Detail key={current.id} template={current} type={sampleType(current, templates)} standard={standard} style={styles.get(current.id)!} project={project} />
          </section>
        )}
      </div>
    </Dialog>
  );
}

function Facts({ style: { page, front } }: { style: LayoutStyle }) {
  const t = useT();
  return [page.size === 'custom' ? `${page.width}×${page.height} mm` : page.size === 'Letter' ? 'US Letter' : page.size, t(`props.columns.${page.columns}`), ...(front.layout === 'rail' ? [t('library.layout.rail')] : [])].join(' · ');
}

/** What a picture depends on besides the article: the master, the group standard and the fonts added to this browser. */
function useKey(m: Template, standard: GroupStandard): string {
  const fonts = useFonts((s) => s.fonts);
  return `${m.id} ${m.version} ${m.updatedAt} ${standardVersion(standard)} ${fonts.map((f) => f.id).sort().join()}`;
}

/** The first page, drawn when the card comes into view. */
function Cover({ template, type, standard, language, style: { page } }: { template: Template; type: ArticleType; standard: GroupStandard; language: ArticleLanguage; style: LayoutStyle }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) => setNear(entries.some((e) => e.isIntersecting)), { rootMargin: '150px' });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  const drawn = useKey(template, standard);
  const { pictures } = usePictures(near ? `${drawn} ${language} cover` : null, 1, () => sampleWith(template, type, standard, language));
  return (
    <span className="library-cover" ref={ref}>
      <span className="library-sheet" style={{ aspectRatio: `${page.width} / ${page.height}` }}>
        {pictures && <img src={pictures.urls[0]} alt="" draggable={false} />}
      </span>
    </span>
  );
}

function Detail({ template, type, standard, style, project }: { template: Template; type: ArticleType; standard: GroupStandard; style: LayoutStyle; project: Project | null }) {
  const t = useT();
  const locale = useLocale();
  const { templates } = useLoadedLibrary();
  const [withArticle, setWithArticle] = useState(false);
  const own = withArticle && project;
  const identity: Identity | null = project && identityOf(project.master);
  const key = `${useKey(template, standard)} ${own ? `${project.id} ${project.updatedAt}` : `${locale} sample`}`;
  const { pictures, failed } = usePictures(key, PAGES, () => (own ? { ...project, master: instantiate(template, standard, identity!) } : sampleWith(template, type, standard, locale)));
  const purpose = purposeOf(template, templates);
  const { page, body, fonts } = style;
  const facts: [string, string][] = [
    [t('props.pageSize'), `${page.width} × ${page.height} mm`],
    [t('props.margins'), `${page.margins.top} / ${page.margins.right} / ${page.margins.bottom} / ${page.margins.left} mm`],
    [t('props.columns'), page.columns > 1 ? `${page.columns}, ${t('props.gutter')} ${page.gutter} mm` : '1'],
    [t('props.bodyGroup'), `${body.size} pt × ${body.leading}`],
    [t('props.fonts'), [...new Set([fonts.body, fonts.heading, fonts.title, fonts.detail].flatMap((f) => (f ? [fontLabel(f)] : [])))].join(', ')],
    ...(purpose ? ([[t('library.discipline'), purpose.disciplines.length === DISCIPLINES.length ? t('library.any') : purpose.disciplines.map((d) => t(`discipline.${d}`)).join(', ')], [t('library.type'), purpose.types.map((a) => t(`type.${a}`)).join(', ')]] as [string, string][]) : []),
    [t('library.version'), String(template.version)],
  ];
  return (
    <>
      {project && (
        <SelectField row label={t('designer.preview')} value={withArticle ? 'article' : 'sample'} options={[{ value: 'sample', label: t('designer.preview.sample') }, { value: 'article', label: t('designer.preview.article') }]} onChange={(v) => setWithArticle(v === 'article')} />
      )}
      <div className="library-pages" aria-busy={!pictures && !failed} tabIndex={0} role="region" aria-label={t('library.pages')}>
        {Array.from({ length: pictures?.urls.length ?? 2 }, (_, i) => (
          <span key={i} className="library-sheet" style={{ aspectRatio: `${page.width} / ${page.height}` }}>
            {pictures && <img src={pictures.urls[i]} alt={t('preview.page', { n: i + 1, total: pictures.pages })} draggable={false} />}
          </span>
        ))}
      </div>
      <p className="field-note" role="status">
        {failed ? t('library.failed') : pictures ? t('library.pages.note', { n: pictures.urls.length, total: pictures.pages }) : t('preview.preparing')}
      </p>
      <dl className="library-facts">
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <Source template={template} style={style} />
    </>
  );
}

const COMPARED: Record<Compared, MessageKey> = { page: 'props.pageSize', sides: 'library.compare.sides', text: 'library.compare.text', columns: 'props.columns', column: 'library.compare.column', gutter: 'props.gutter', body: 'library.compare.body', pitch: 'library.compare.pitch', title: 'props.titleSize', abstract: 'props.abstractSize', references: 'library.compare.references' };

/** Where a rebuilt layout comes from, and how close this master is to what was measured. */
function Source({ template, style }: { template: Template; style: LayoutStyle }) {
  const t = useT();
  const { templates } = useLoadedLibrary();
  const source = referenceOf(template, templates);
  if (!source) return null;
  return (
    <section className="library-source">
      <h4>{t('library.source')}</h4>
      <p>{t('library.source.text', { journal: source.journal, publisher: source.publisher, year: source.year })}</p>
      <p>
        <a href={`https://doi.org/${source.doi}`} target="_blank" rel="noreferrer">
          {source.doi}
        </a>
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">{t('library.compare')}</th>
            <th scope="col">{t('library.compare.measured')}</th>
            <th scope="col">{t('library.compare.set')}</th>
          </tr>
        </thead>
        <tbody>
          {compare(source, style).map(({ key, measured, set }) => (
            <tr key={key}>
              <th scope="row">{t(COMPARED[key])}</th>
              <td>{measured}</td>
              <td>{set}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="field-note">{t('library.compare.note')}</p>
      <p className="field-note">{t('library.source.hidden')}</p>
    </section>
  );
}

/** One step from a layout to the master of one journal: a copy under the journal's name, which the journal then uses. */
function ForJournal({ template }: { template: Template }) {
  const t = useT();
  const nameOf = useTemplateName();
  const { journals } = useLoadedLibrary();
  const { show, notify } = useUi();
  const [chosen, setChosen] = useState('');
  const profile = journals.find((j) => j.id === chosen) ?? journals[0];
  const make = async ({ journal, ...rest }: JournalProfile) => {
    try {
      const made = await keepTemplate(makeTemplate(`${journal.abbreviation.trim() || journal.title.trim()} · ${nameOf(template)}`, template));
      await keepJournal({ ...rest, journal: { ...journal, master: made.id }, updatedAt: Date.now() });
      notify(t('library.forJournal.done', { journal: journal.title, name: made.name }));
    } catch (error) {
      console.error('The master of the journal could not be stored', error);
      show({ kind: 'error', message: t('error.storage'), untouched: false });
    }
  };
  if (!profile) return <p className="field-note">{t('library.forJournal.none')}</p>;
  return (
    <div className="library-journal">
      <SelectField label={t('library.forJournal')} value={profile.id} options={journals.map((j) => ({ value: j.id, label: j.journal.title }))} onChange={setChosen} />
      <button type="button" className="btn" onClick={() => void make(profile)}>
        {t('library.forJournal.button')}
      </button>
    </div>
  );
}
