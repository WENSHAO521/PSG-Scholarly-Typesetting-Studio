import { useState } from 'react';
import { LICENSES, newId, paragraph, type Article, type Publication, type Translation } from '../../document/model';
import { LOCALES, useT, type MessageKey } from '../../i18n';
import { NumberField, SelectField, TextAreaField, TextField } from '../fields';
import { Icon } from '../Icon';
import { ToolButton } from '../Toolbar';
import { editArticle, RichBlocks, RichField } from './rich';
import { LANGUAGE_OPTIONS } from './TitleForm';

export function AbstractForm({ article }: { article: Article }) {
  const t = useT();
  return <RichBlocks label={t('field.abstract')} hint={t('field.abstract.hint')} placeholder={t('abstract.placeholder')} blocks={article.abstract} onChange={(blocks) => editArticle('abstract', (a) => void (a.abstract = blocks))} />;
}

/** Keeps the text as typed: an empty line is not a keyword, but must not vanish while the next one is being written. */
export function KeywordsField({ keywords, language, onChange }: { keywords: string[]; language: string; onChange: (keywords: string[]) => void }) {
  const t = useT();
  const stored = keywords.join('\n');
  const [draft, setDraft] = useState(stored);
  const parse = (text: string) =>
    text
      .split('\n')
      .map((k) => k.trim())
      .filter(Boolean);
  // Undo, redo or an opened file changed the keywords from outside.
  const value = parse(draft).join('\n') === stored ? draft : stored;
  return (
    <TextAreaField
      label={t('field.keywords')}
      hint={t('field.keywords.hint')}
      lang={language}
      rows={6}
      maxLength={20_000}
      value={value}
      onChange={(text) => {
        setDraft(text);
        const next = parse(text);
        if (next.join('\n') !== stored) onChange(next);
      }}
    />
  );
}

export function TranslationsForm({ article }: { article: Article }) {
  const t = useT();
  const { translations } = article;
  const next = LANGUAGE_OPTIONS.find((o) => o.value !== article.language && !translations.some((x) => x.language === o.value))?.value ?? 'en';
  return (
    <>
      <p className="field-note">{t('translations.hint')}</p>
      {translations.map((translation, i) => {
        const change = (key: string, recipe: (x: Translation) => void) => editArticle(`translations.${translation.id}.${key}`, (a) => recipe(a.translations[i]!));
        const name = LOCALES[translation.language];
        return (
          <fieldset className="card" key={translation.id}>
            <legend>{name}</legend>
            <div className="card-tools">
              <ToolButton label={t('translations.remove', { name })} icon="close" onClick={() => editArticle(`translations.remove.${translation.id}`, (a) => void a.translations.splice(i, 1))} />
            </div>
            <SelectField label={t('field.language')} value={translation.language} options={LANGUAGE_OPTIONS} onChange={(v) => change('language', (x) => void (x.language = v))} />
            <RichField label={t('field.title')} value={translation.title} onChange={(v) => change('title', (x) => void (x.title = v))} breaks />
            <RichBlocks label={t('field.abstract')} placeholder={t('abstract.placeholder')} blocks={translation.abstract} onChange={(v) => change('abstract', (x) => void (x.abstract = v))} />
            <KeywordsField language={translation.language} keywords={translation.keywords} onChange={(v) => change('keywords', (x) => void (x.keywords = v))} />
          </fieldset>
        );
      })}
      <button type="button" className="btn" onClick={() => editArticle(`translations.add.${translations.length}`, (a) => void a.translations.push({ id: newId(), language: next, title: [], abstract: [paragraph()], keywords: [] }))}>
        <Icon name="plus" />
        {t('translations.add')}
      </button>
    </>
  );
}

export function PublicationForm({ publication }: { publication: Publication }) {
  const t = useT();
  const change = <K extends keyof Publication>(key: K, value: Publication[K]) => editArticle(`publication.${key}`, (a) => void (a.publication[key] = value));
  const text = (key: Exclude<keyof Publication, 'firstPage' | 'license'>, hint?: string) => <TextField label={t(`field.${key}` as MessageKey)} hint={hint} value={publication[key]} onChange={(v) => change(key, v)} />;
  return (
    <>
      <p className="field-note">{t('publication.journal')}</p>
      <div className="field-pair">
        {text('volume')}
        {text('issue')}
        {text('year')}
        <NumberField label={t('field.firstPage')} value={publication.firstPage} min={1} max={99_999} step={1} onChange={(v) => change('firstPage', Math.round(v))} />
      </div>
      {text('articleNumber', t('field.articleNumber.hint'))}
      {text('doi')}
      <div className="field-pair">
        {text('received')}
        {text('revised')}
        {text('accepted')}
        {text('published')}
      </div>
      {text('copyright', t('field.copyright.hint'))}
      <SelectField label={t('field.license')} value={publication.license} options={LICENSES.map((value) => ({ value, label: t(`license.${value || 'none'}`) }))} onChange={(v) => change('license', v)} />
      {publication.license === 'custom' && <TextAreaField label={t('field.licenseText')} rows={3} maxLength={5_000} value={publication.licenseText} onChange={(v) => change('licenseText', v)} />}
    </>
  );
}
