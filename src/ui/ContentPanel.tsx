import { isTextBlock, type ArticlePart, type PartName } from '../document/model';
import { useT } from '../i18n';
import type { Project } from '../project/model';
import { useEditor } from '../state/store';
import { AuthorsForm } from './article/AuthorsForm';
import { NotesForm, StatementsForm } from './article/BackForms';
import { AbstractForm, KeywordsField, PublicationForm, TranslationsForm } from './article/FrontForms';
import { ObjectForm } from './article/ObjectForm';
import { editArticle, RichBlocks } from './article/rich';
import { TitleForm } from './article/TitleForm';
import { ReferencesForm } from './article/ReferencesForm';
import { Unconfirmed, unconfirmedIn } from './article/Unconfirmed';

/** The form or editor that a selection belongs to. */
export function partOf(selection: ArticlePart): PartName | 'body' {
  if (typeof selection === 'string') return selection;
  return 'block' in selection ? 'body' : 'note' in selection ? 'notes' : 'statement' in selection ? 'statements' : 'references';
}

/** The editor for whatever the outline or the page preview has selected. */
export function ContentPanel({ project }: { project: Project }) {
  const t = useT();
  const selection = useEditor((s) => s.selection);
  const { article } = project;
  const part = partOf(selection);
  const id = typeof selection === 'object' ? Object.values(selection)[0]! : null;
  return (
    <section className={`content${part === 'body' ? ' is-body' : ''}`} aria-label={t(`part.${part}`)}>
      <h2 className="panel-title">{t(`part.${part}`)}</h2>
      {part === 'body' ? (
        <Body key={project.id} project={project} selected={id} />
      ) : (
        <div className="panel-scroll" key={`${project.id}.${part}`}>
          {part !== 'statements' && <Unconfirmed parts={unconfirmedIn(project, part)} />}
          {part === 'title' && <TitleForm article={article} />}
          {part === 'authors' && <AuthorsForm article={article} />}
          {part === 'abstract' && <AbstractForm article={article} />}
          {part === 'keywords' && <KeywordsField language={article.language} keywords={article.keywords} onChange={(v) => editArticle('keywords', (a) => void (a.keywords = v))} />}
          {part === 'translations' && <TranslationsForm article={article} />}
          {part === 'publication' && <PublicationForm publication={article.publication} />}
          {part === 'statements' && <StatementsForm project={project} selected={id} />}
          {part === 'references' && <ReferencesForm project={project} selected={id} />}
          {part === 'notes' && <NotesForm project={project} selected={id} />}
        </div>
      )}
    </section>
  );
}

function Body({ project, selected }: { project: Project; selected: string | null }) {
  const t = useT();
  const select = useEditor((s) => s.select);
  const { article, master } = project;
  const block = article.body.find((b) => b.id === selected);
  return (
    <>
      <RichBlocks label={t('part.body')} placeholder={t('body.placeholder')} blocks={article.body} numbered={master.style.headings.numbering === 'decimal'} selected={selected} onSelect={(id) => select({ block: id })} onChange={(body) => editArticle('body', (a) => void (a.body = body))} />
      {block && !isTextBlock(block) && <ObjectForm key={block.id} block={block} />}
    </>
  );
}
