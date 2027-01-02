import { useMemo, useState } from 'react';
import { citedTimes, entryText, mergeReferences, sortReferences, type Order } from '../../citation/edit';
import { duplicates } from '../../citation/exchange';
import { STYLES, type StyleId } from '../../citation/list';
import { citePlaces } from '../../citation/places';
import { newId, plain, type Inline } from '../../document/model';
import { inlineText } from '../../document/model';
import { useT } from '../../i18n';
import type { Project } from '../../project/model';
import { useResult } from '../../state/result';
import { useEditor } from '../../state/store';
import { useUi } from '../../state/ui';
import { SelectField, TextAreaField, TextField } from '../fields';
import { Icon } from '../Icon';
import { ToolButton } from '../Toolbar';
import { move } from './AuthorsForm';
import { useScrollTo } from './BackForms';
import { editArticle, RichField } from './rich';

/** Enough entries that looking for one takes longer than typing a name. */
const MANY = 8;

export function ReferencesForm({ project, selected }: { project: Project; selected: string | null }) {
  const t = useT();
  const select = useEditor((s) => s.select);
  const { article, master } = project;
  const { references } = article;
  const { csl } = master.style.references;
  const styled = useResult((s) => (csl && s.project?.id === project.id ? (s.result?.styled ?? null) : null));
  const list = useScrollTo(selected);
  const [draft, setDraft] = useState('');
  const [filter, setFilter] = useState('');
  const times = useMemo(() => citedTimes(article), [article]);
  const twice = useMemo(() => {
    const pairs = duplicates(references.map((r) => ({ id: r.id, item: r.item, wording: inlineText(r.content) })));
    // Each later entry names the first one it may repeat.
    return new Map(pairs.map(({ ids: [first, later], certainty }) => [later, { first, certainty }] as const).reverse());
  }, [references]);
  const worded = new Map(styled?.article.references.map((r) => [r.id, r.content]));
  const place = new Map(references.map((r, i) => [r.id, i + 1]));
  const printed = styled ? new Map(styled.article.references.map((r, i) => [r.id, i + 1])) : place;
  const wanted = filter.trim().toLocaleLowerCase();
  const shown = references.map((reference, i) => ({ reference, i })).filter(({ reference }) => !wanted || reference.id === selected || entryText(reference).toLocaleLowerCase().includes(wanted));
  // With a style the list stands in the order in which it is printed.
  if (styled) shown.sort((a, b) => (printed.get(a.reference.id) ?? 0) - (printed.get(b.reference.id) ?? 0));

  const add = () => {
    const lines = draft.split('\n').map((l) => l.trim()).filter(Boolean);
    const added = (lines.length ? lines : ['']).map((line) => ({ id: newId(), content: plain(line) as Inline[] }));
    editArticle(`references.add.${added[0]!.id}`, (a) => void a.references.push(...added));
    select({ reference: added.at(-1)!.id });
    setDraft('');
  };
  /** Each press goes on to the next place that cites the work. */
  const [visit, setVisit] = useState<{ id: string; n: number } | null>(null);
  const go = (id: string) => {
    const places = citePlaces(article, id);
    const n = visit?.id === id ? (visit.n + 1) % places.length : 0;
    setVisit({ id, n });
    const at = places[n];
    if (at) select(at);
  };
  const { show } = useUi.getState();
  const numbered = styled ? styled.kind === 'numeric' : master.style.references.numbering === 'brackets';
  return (
    <div ref={list}>
      <SelectField
        label={t('references.style')}
        hint={csl ? undefined : t('references.style.none.hint')}
        value={csl ?? ''}
        options={[{ value: '', label: t('references.style.none') }, ...STYLES.map((s) => ({ value: s.id as string, label: s.name as string })), ...(master.journal.customStyle ? [{ value: 'custom', label: master.journal.customStyle.title }] : [])]}
        onChange={(v) => useEditor.getState().edit('style.references.csl', (d) => void (d.master.style.references.csl = (v || null) as StyleId | 'custom' | null))}
      />
      <div className="btn-row">
        <button type="button" className="btn btn-small" onClick={() => show({ kind: 'reference', id: null })}>
          <Icon name="plus" />
          {t('item.new')}
        </button>
        <button type="button" className="btn btn-small" onClick={() => show({ kind: 'references-in' })}>
          <Icon name="import" />
          {t('references.in')}
        </button>
        <button type="button" className="btn btn-small" disabled={!references.some((r) => r.item)} onClick={() => show({ kind: 'references-out' })}>
          <Icon name="export" />
          {t('references.out')}
        </button>
      </div>
      {references.length === 0 && <p className="field-note">{t('references.none')}</p>}
      {references.length > MANY && <TextField label={t('cite.filter')} value={filter} onChange={setFilter} />}
      {references.length > 1 && !csl && (
        <div className="btn-row">
          {(['author', 'cited'] as Order[]).map((order) => (
            <button type="button" key={order} className="btn btn-small" onClick={() => editArticle(`references.sort.${Date.now()}`, (a) => void (a.references = sortReferences(article, order)))}>
              {t(order === 'author' ? 'references.sort.author' : 'references.sort.cited')}
            </button>
          ))}
        </div>
      )}
      <ol className="entries">
        {shown.map(({ reference, i }) => {
          const n = printed.get(reference.id) ?? i + 1;
          const name = t('references.entry', { n });
          const count = times.get(reference.id) ?? 0;
          const double = twice.get(reference.id);
          const styledText = reference.item && worded.get(reference.id);
          return (
            <li key={reference.id} data-id={reference.id} className={selected === reference.id ? 'is-selected' : undefined} onFocus={() => select({ reference: reference.id })}>
              <span className="entry-number num">{numbered ? `[${n}]` : n}</span>
              <div>
                {csl && reference.item ? (
                  <button type="button" className="entry-text" lang={article.language} aria-label={t('references.edit', { name })} onClick={() => show({ kind: 'reference', id: reference.id })}>
                    <Runs content={styledText ?? reference.content} fallback={entryText(reference)} />
                  </button>
                ) : (
                  <RichField bare label={name} value={reference.content} onChange={(v) => editArticle(`references.${reference.id}`, (a) => void (a.references[i]!.content = v))} />
                )}
                <div className="entry-facts">
                  {count > 0 ? (
                    <button type="button" className="link" onClick={() => go(reference.id)}>
                      {t('references.cited', { n: count })}
                    </button>
                  ) : (
                    <span>{t('references.uncited')}</span>
                  )}
                  <button type="button" className="link" onClick={() => show({ kind: 'reference', id: reference.id })}>
                    {t(reference.item ? 'references.data' : 'references.addData')}
                  </button>
                </div>
                {double && (
                  <div className="entry-double">
                    <span>{t(double.certainty === 'same' ? 'references.same' : 'references.alike', { n: printed.get(double.first) ?? 0 })}</span>
                    <button type="button" className="btn btn-small" onClick={() => editArticle(`references.merge.${reference.id}`, (a) => mergeReferences(a, double.first, reference.id))}>
                      {t('references.merge')}
                    </button>
                  </div>
                )}
              </div>
              <span className="entry-tools">
                {!csl && !wanted && (
                  <>
                    <ToolButton label={t('list.up', { name })} icon="up" disabled={i === 0} onClick={() => move('references', (a) => a.references, i, i - 1)} />
                    <ToolButton label={t('list.down', { name })} icon="down" disabled={i === references.length - 1} onClick={() => move('references', (a) => a.references, i, i + 1)} />
                  </>
                )}
                <ToolButton label={t('list.remove', { name })} icon="close" onClick={() => editArticle(`references.remove.${reference.id}`, (a) => void a.references.splice(i, 1))} />
              </span>
            </li>
          );
        })}
      </ol>
      <TextAreaField label={t('references.add')} hint={t('references.add.hint')} rows={3} maxLength={200_000} lang={article.language} value={draft} onChange={setDraft} />
      <button type="button" className="btn" onClick={add}>
        <Icon name="plus" />
        {t('references.addButton')}
      </button>
    </div>
  );
}

/** Formatted text that is only read. */
function Runs({ content, fallback }: { content: readonly Inline[]; fallback: string }) {
  if (!inlineText(content).trim()) return fallback;
  return content.map((run, i) => {
    const text = 'text' in run ? run.text : inlineText([run]);
    const marks = 'marks' in run ? run.marks : undefined;
    return marks?.includes('italic') ? <i key={i}>{text}</i> : marks?.includes('bold') ? <b key={i}>{text}</b> : <span key={i}>{text}</span>;
  });
}
