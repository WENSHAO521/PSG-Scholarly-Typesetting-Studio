import { useState } from 'react';
import { ARTICLE_LANGUAGES, authorName, emptyAuthor, type Article, type ArticleLanguage, type Author, type Publication } from '../document/model';
import { isValidOrcid } from '../document/identifiers';
import { BodyEditor } from '../editor/BodyEditor';
import { LOCALES, useT, type MessageKey } from '../i18n';
import type { Project } from '../project/model';
import { useEditor } from '../state/store';
import { CheckField, NumberField, SelectField, TextAreaField, TextField } from './fields';
import { Icon } from './Icon';
import { ToolButton } from './Toolbar';

const editArticle = (key: string, recipe: (article: Article) => void) => useEditor.getState().edit(`article.${key}`, (draft) => recipe(draft.article));

/** The editor for whatever the outline or the page preview has selected. */
export function ContentPanel({ project }: { project: Project }) {
  const t = useT();
  const selection = useEditor((s) => s.selection);
  const select = useEditor((s) => s.select);
  const { article } = project;
  const part = typeof selection === 'object' ? 'body' : selection;
  return (
    <section className={`content${part === 'body' ? ' is-body' : ''}`} aria-label={t(`part.${part}`)}>
      <h2 className="panel-title">{t(`part.${part}`)}</h2>
      {part === 'body' ? (
        <BodyEditor key={project.id} body={article.body} language={article.language} selection={selection} label={t('part.body')} placeholderText={t('body.placeholder')} onSelect={select} onChange={(body) => editArticle('body', (a) => void (a.body = body))} />
      ) : (
        <div className="panel-scroll">
          {part === 'title' && <TitleForm article={article} />}
          {part === 'authors' && <AuthorsForm authors={article.authors} />}
          {part === 'abstract' && <TextAreaField label={t('field.abstract')} hint={t('field.abstract.hint')} lang={article.language} rows={14} maxLength={100_000} value={article.abstract} onChange={(v) => editArticle('abstract', (a) => void (a.abstract = v))} />}
          {part === 'keywords' && <KeywordsForm key={project.id} article={article} />}
          {part === 'publication' && <PublicationForm publication={article.publication} />}
        </div>
      )}
    </section>
  );
}

export const LANGUAGE_OPTIONS = ARTICLE_LANGUAGES.map((value) => ({ value, label: LOCALES[value] }));

function TitleForm({ article }: { article: Article }) {
  const t = useT();
  const text = (key: 'title' | 'subtitle' | 'runningTitle') => ({ label: t(`field.${key}`), value: article[key], onChange: (v: string) => editArticle(key, (a) => void (a[key] = v)) });
  return (
    <>
      <TextAreaField {...text('title')} rows={3} maxLength={1000} lang={article.language} />
      <TextField {...text('subtitle')} />
      <TextField {...text('runningTitle')} hint={t('field.runningTitle.hint')} />
      <SelectField<ArticleLanguage> label={t('field.articleLanguage')} hint={t('field.articleLanguage.hint')} value={article.language} options={LANGUAGE_OPTIONS} onChange={(v) => editArticle('language', (a) => void (a.language = v))} />
    </>
  );
}

function AuthorsForm({ authors }: { authors: Author[] }) {
  const t = useT();
  const move = (from: number, to: number) =>
    editArticle(`authors.move.${Date.now()}`, (a) => {
      const [author] = a.authors.splice(from, 1);
      if (author) a.authors.splice(to, 0, author);
    });
  return (
    <>
      {authors.length === 0 && <p className="field-note">{t('authors.none')}</p>}
      {authors.map((author, i) => {
        const name = authorName(author) || t('authors.unnamed', { n: i + 1 });
        const change = <K extends keyof Author>(key: K, value: Author[K]) => editArticle(`authors.${author.id}.${key}`, (a) => void (a.authors[i]![key] = value));
        const text = (key: 'familyName' | 'givenName' | 'affiliation' | 'email' | 'orcid') => ({ label: t(`field.${key}`), value: author[key], onChange: (v: string) => change(key, v) });
        return (
          <fieldset className="card" key={author.id}>
            <legend>{name}</legend>
            <div className="card-tools">
              <ToolButton label={t('authors.up', { name })} icon="up" disabled={i === 0} onClick={() => move(i, i - 1)} />
              <ToolButton label={t('authors.down', { name })} icon="down" disabled={i === authors.length - 1} onClick={() => move(i, i + 1)} />
              <ToolButton label={t('authors.remove', { name })} icon="close" onClick={() => editArticle(`authors.remove.${author.id}`, (a) => void a.authors.splice(i, 1))} />
            </div>
            <div className="field-pair">
              <TextField {...text('familyName')} />
              <TextField {...text('givenName')} />
            </div>
            <TextField {...text('affiliation')} />
            <TextField {...text('email')} inputMode="email" />
            <TextField {...text('orcid')} placeholder="0000-0000-0000-0000" error={author.orcid.trim() && !isValidOrcid(author.orcid) ? t('field.orcid.invalid') : null} />
            <CheckField label={t('field.corresponding')} checked={author.corresponding} onChange={(v) => change('corresponding', v)} />
          </fieldset>
        );
      })}
      <button type="button" className="btn" onClick={() => editArticle(`authors.add.${authors.length}`, (a) => void a.authors.push(emptyAuthor()))}>
        <Icon name="plus" />
        {t('authors.add')}
      </button>
    </>
  );
}

/** Keeps the text as typed: an empty line is not a keyword, but must not vanish while the next one is being written. */
function KeywordsForm({ article }: { article: Article }) {
  const t = useT();
  const stored = article.keywords.join('\n');
  const [draft, setDraft] = useState(stored);
  const parse = (text: string) => text.split('\n').map((k) => k.trim().slice(0, 1000)).filter(Boolean).slice(0, 100);
  // Undo, redo or an opened file changed the keywords from outside.
  const value = parse(draft).join('\n') === stored ? draft : stored;
  return (
    <TextAreaField
      label={t('field.keywords')}
      hint={t('field.keywords.hint')}
      lang={article.language}
      rows={8}
      maxLength={20_000}
      value={value}
      onChange={(text) => {
        setDraft(text);
        editArticle('keywords', (a) => {
          const next = parse(text);
          if (next.join('\n') !== a.keywords.join('\n')) a.keywords = next;
        });
      }}
    />
  );
}

function PublicationForm({ publication }: { publication: Publication }) {
  const t = useT();
  const change = <K extends keyof Publication>(key: K, value: Publication[K]) => editArticle(`publication.${key}`, (a) => void (a.publication[key] = value));
  const text = (key: Exclude<keyof Publication, 'firstPage'>) => <TextField label={t(`field.${key}` as MessageKey)} value={publication[key]} onChange={(v) => change(key, v)} />;
  return (
    <>
      <div className="field-pair">
        {text('volume')}
        {text('issue')}
        {text('year')}
        <NumberField label={t('field.firstPage')} value={publication.firstPage} min={1} max={99_999} step={1} onChange={(v) => change('firstPage', Math.round(v))} />
      </div>
      {text('doi')}
      <div className="field-pair">
        {text('received')}
        {text('accepted')}
      </div>
    </>
  );
}
