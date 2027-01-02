import { useEffect, useRef, useState } from 'react';
import { newId, paragraph, STATEMENT_KINDS, type Article, type Note, type StatementKind } from '../../document/model';
import { statementHeading } from '../../document/wording';
import { useT } from '../../i18n';
import type { Project } from '../../project/model';
import { useEditor } from '../../state/store';
import { SelectField, TextField } from '../fields';
import { Icon } from '../Icon';
import { ToolButton } from '../Toolbar';
import { move } from './AuthorsForm';
import { editArticle, RichBlocks, RichField, useLabels } from './rich';
import { Unconfirmed } from './Unconfirmed';

/** Statements and notes: what follows the text of an article. */

/** Brings the selected entry into view. */
export function useScrollTo(id: string | null) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (id) list.current?.querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [id]);
  return list;
}

export function StatementsForm({ project, selected }: { project: Project; selected: string | null }) {
  const t = useT();
  const select = useEditor((s) => s.select);
  const { article, origin } = project;
  const { statements } = article;
  const list = useScrollTo(selected);
  const [kind, setKind] = useState<StatementKind>('funding');
  const add = () => {
    const id = newId();
    editArticle(`statements.add.${id}`, (a) => void a.statements.push({ id, kind, heading: '', content: [paragraph()] }));
    select({ statement: id });
  };
  return (
    <div ref={list}>
      {statements.length === 0 && <p className="field-note">{t('statements.none')}</p>}
      {statements.map((statement, i) => {
        const name = statementHeading(article.language, statement) || t(`statement.${statement.kind}`);
        return (
          <fieldset className={`card${selected === statement.id ? ' is-selected' : ''}`} key={statement.id} data-id={statement.id} onFocus={() => select({ statement: statement.id })}>
            <legend>{name}</legend>
            <div className="card-tools">
              <ToolButton label={t('list.up', { name })} icon="up" disabled={i === 0} onClick={() => move('statements', (a) => a.statements, i, i - 1)} />
              <ToolButton label={t('list.down', { name })} icon="down" disabled={i === statements.length - 1} onClick={() => move('statements', (a) => a.statements, i, i + 1)} />
              <ToolButton label={t('list.remove', { name })} icon="close" onClick={() => editArticle(`statements.remove.${statement.id}`, (a) => void a.statements.splice(i, 1))} />
            </div>
            {origin?.unconfirmed.includes(`statement:${statement.id}`) && <Unconfirmed parts={[`statement:${statement.id}`]} />}
            <div className="field-pair">
              <SelectField label={t('field.statementKind')} value={statement.kind} options={STATEMENT_KINDS.map((value) => ({ value, label: t(`statement.${value}`) }))} onChange={(v) => editArticle(`statements.${statement.id}.kind`, (a) => void (a.statements[i]!.kind = v))} />
              <TextField label={t('field.statementHeading')} placeholder={statementHeading(article.language, { kind: statement.kind, heading: '' })} value={statement.heading} onChange={(v) => editArticle(`statements.${statement.id}.heading`, (a) => void (a.statements[i]!.heading = v))} />
            </div>
            <RichBlocks label={t('field.statementText')} placeholder={t(`statement.${statement.kind}.placeholder`)} blocks={statement.content} onChange={(v) => editArticle(`statements.${statement.id}`, (a) => void (a.statements[i]!.content = v))} />
          </fieldset>
        );
      })}
      <div className="add-row">
        <SelectField label={t('statements.kind')} value={kind} options={STATEMENT_KINDS.map((value) => ({ value, label: t(`statement.${value}`) }))} onChange={setKind} />
        <button type="button" className="btn" onClick={add}>
          <Icon name="plus" />
          {t('statements.add')}
        </button>
      </div>
      <p className="field-note">{t('statements.hint')}</p>
    </div>
  );
}

export function NotesForm({ project, selected }: { project: Project; selected: string | null }) {
  const t = useT();
  const select = useEditor((s) => s.select);
  const { notes } = project.article;
  const { labels } = useLabels();
  const list = useScrollTo(selected);
  const numbers = labels.numbering.notes;
  const sorted = notes.map((note, index) => ({ note, index, number: numbers.get(note.id) })).sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity));
  return (
    <div ref={list} data-part="notes">
      {notes.length === 0 && <p className="field-note">{t('notes.none')}</p>}
      <ol className="entries">
        {sorted.map(({ note, index, number }) => {
          const name = number ? t('notes.entry', { n: number }) : t('notes.unused');
          return (
            <li key={note.id} data-id={note.id} className={selected === note.id ? 'is-selected' : undefined} onFocus={() => select({ note: note.id })}>
              <span className="entry-number num">{number ?? '–'}</span>
              <div>
                <RichField bare breaks label={name} value={note.content} onChange={(v) => editArticle(`notes.${note.id}`, (a) => void (a.notes[index]!.content = v))} />
                {!number && <p className="field-note">{t('notes.unused.hint')}</p>}
                <SelectField<Note['kind']> row label={t('field.noteKind')} value={note.kind} options={(['footnote', 'endnote'] as const).map((value) => ({ value, label: t(`note.${value}`) }))} onChange={(v) => editArticle(`notes.${note.id}.kind`, (a) => void (a.notes[index]!.kind = v))} />
              </div>
              <span className="entry-tools">
                <ToolButton label={t('list.remove', { name })} icon="close" onClick={() => editArticle(`notes.remove.${note.id}`, (a) => removeNote(a, note.id))} />
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Takes a note away together with every mark that refers to it. */
export function removeNote(article: Article, id: string) {
  article.notes = article.notes.filter((n) => n.id !== id);
  const clean = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (let i = value.length - 1; i >= 0; i--) {
        if (value[i] && typeof value[i] === 'object' && 'note' in value[i] && (value[i] as { note: unknown }).note === id) value.splice(i, 1);
        else clean(value[i]);
      }
    } else if (value && typeof value === 'object') Object.values(value).forEach(clean);
  };
  [article.title, article.subtitle, article.abstract, article.body, article.statements, article.translations].forEach(clean);
}
