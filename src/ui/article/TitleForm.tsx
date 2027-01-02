import { ARTICLE_LANGUAGES, ARTICLE_TYPES, type Article, type ArticleLanguage, type ArticleType } from '../../document/model';
import { LOCALES, useT } from '../../i18n';
import { SelectField, TextField } from '../fields';
import { editArticle, RichField } from './rich';

export const LANGUAGE_OPTIONS = ARTICLE_LANGUAGES.map((value) => ({ value, label: LOCALES[value] }));

export function TitleForm({ article }: { article: Article }) {
  const t = useT();
  // A correction or retraction names the article it is about in the same place as a review names its book.
  const notice = article.type === 'correction' || article.type === 'retraction';
  return (
    <>
      <RichField label={t('field.title')} value={article.title} onChange={(v) => editArticle('title', (a) => void (a.title = v))} breaks />
      <RichField label={t('field.subtitle')} value={article.subtitle} onChange={(v) => editArticle('subtitle', (a) => void (a.subtitle = v))} breaks />
      <TextField label={t('field.runningTitle')} hint={t('field.runningTitle.hint')} value={article.runningTitle} onChange={(v) => editArticle('runningTitle', (a) => void (a.runningTitle = v))} />
      <SelectField<ArticleType> label={t('field.articleType')} hint={t('field.articleType.hint')} value={article.type} options={ARTICLE_TYPES.map((value) => ({ value, label: t(`type.${value}`) }))} onChange={(v) => editArticle('type', (a) => void (a.type = v))} />
      {(notice || article.type === 'book-review' || article.reviewedWork) && <TextField label={t(notice ? 'field.concerns' : 'field.reviewedWork')} hint={t(notice ? 'field.concerns.hint' : 'field.reviewedWork.hint')} value={article.reviewedWork} onChange={(v) => editArticle('reviewedWork', (a) => void (a.reviewedWork = v))} />}
      <SelectField<ArticleLanguage> label={t('field.articleLanguage')} hint={t('field.articleLanguage.hint')} value={article.language} options={LANGUAGE_OPTIONS} onChange={(v) => editArticle('language', (a) => void (a.language = v))} />
    </>
  );
}
