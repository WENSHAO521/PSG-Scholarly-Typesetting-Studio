import { useMemo } from 'react';
import { inlineText, isEmpty, samePart, type ArticlePart, type Block } from '../document/model';
import { addSection, moveSection, removeSection, sectionOf, shiftSection } from '../document/sections';
import { statementHeading } from '../document/wording';
import { useT } from '../i18n';
import type { Project } from '../project/model';
import type { Typeset } from '../typeset/protocol';
import { useEditor } from '../state/store';
import { useUi } from '../state/ui';
import { editArticle, useDescribeObject, useLabels } from './article/rich';
import { unconfirmedIn } from './article/Unconfirmed';
import { partOf } from './ContentPanel';
import { ToolButton } from './Toolbar';

const FRONT = ['title', 'authors', 'abstract', 'keywords', 'translations', 'publication'] as const;

interface ItemOptions {
  level?: number;
  number?: string;
  page?: number;
  muted?: boolean;
  /** Recognised by an import and not confirmed yet. */
  open?: boolean;
  count?: number;
  object?: boolean;
}

/** The article as a tree: front matter, the sections of the body with their figures and tables, and what follows the text. */
export function StructurePanel({ project, result }: { project: Project; result: Typeset | null }) {
  const t = useT();
  const selection = useEditor((s) => s.selection);
  const select = useEditor((s) => s.select);
  const describe = useDescribeObject();
  const { labels } = useLabels();
  const { article } = project;
  const { body, statements, references, notes } = article;
  const numbered = project.master.style.headings.numbering === 'decimal';
  const entries = useMemo(() => body.filter((b) => b.type === 'heading' || b.type === 'figure' || b.type === 'table'), [body]);
  const chosen = typeof selection === 'object' && 'block' in selection ? selection.block : null;
  // The caret is usually in a paragraph: show the heading it stands under.
  const section = chosen ? sectionOf(body, chosen) : null;
  const current = chosen && entries.some((b) => b.id === chosen) ? chosen : section;
  const part = partOf(selection);

  const item = (target: ArticlePart, isCurrent: boolean, label: string, { level = 0, number, page, muted, open, count, object }: ItemOptions = {}) => (
    <li key={typeof target === 'object' ? Object.values(target)[0] : target}>
      <button type="button" className={`outline-item${muted ? ' is-muted' : ''}${object ? ' is-object' : ''}`} style={{ paddingLeft: 8 + level * 13 }} aria-current={isCurrent ? 'true' : undefined} onClick={() => select(target)}>
        {number && <span className="outline-number num">{number}</span>}
        <span className="outline-label">{label}</span>
        {open && <span className="outline-open" role="img" aria-label={t('unconfirmed.badge')} title={t('unconfirmed.badge')} />}
        {count !== undefined && count > 0 && <span className="outline-page num">{count}</span>}
        {page !== undefined && <span className="outline-page num">{page}</span>}
      </button>
    </li>
  );
  const pageNumbers = useMemo(() => {
    const numbers = new Map<string, number>();
    result?.inspection.regions.forEach((r) => !numbers.has(r.id) && numbers.set(r.id, result.inspection.pages[r.page]!.number));
    return numbers;
  }, [result]);
  const pageOf = (id: string) => pageNumbers.get(`block:${id}`);
  let level = 0;
  return (
    <nav className="structure" aria-label={t('structure.title')}>
      <div className="panel-head">
        <h2 className="panel-title">{t('structure.title')}</h2>
        <SectionTools body={body} section={section} />
      </div>
      <ul className="outline">
        {FRONT.map((p) => item(p, samePart(selection, p), t(`part.${p}`), { open: unconfirmedIn(project, p).length > 0, count: p === 'authors' ? article.authors.length : p === 'translations' ? article.translations.length : undefined }))}
        {item({ block: body[0]!.id }, part === 'body' && current === null, t('part.body'))}
        {entries.map((block) => {
          if (block.type !== 'heading') return item({ block: block.id }, current === block.id, describe(block), { level: level + 1, page: pageOf(block.id), object: true });
          level = block.level;
          const text = inlineText(block.content).trim();
          const appendix = block.appendix && !numbered ? t('structure.appendix') : undefined;
          return item({ block: block.id }, current === block.id, text || t('structure.untitled'), { level, number: numbered ? labels.numbering.headings.get(block.id) : appendix, page: pageOf(block.id), muted: isEmpty(block.content) });
        })}
        {item('statements', selection === 'statements', t('part.statements'), { count: statements.length })}
        {statements.map((s) => item({ statement: s.id }, samePart(selection, { statement: s.id }), statementHeading(article.language, s) || t(`statement.${s.kind}`), { level: 1, open: project.origin?.unconfirmed.includes(`statement:${s.id}`) }))}
        {item('references', part === 'references', t('part.references'), { count: references.length, open: unconfirmedIn(project, 'references').length > 0 })}
        {item('notes', part === 'notes', t('part.notes'), { count: notes.length })}
      </ul>
    </nav>
  );
}

/** Adding, moving and removing whole sections with everything under them. */
function SectionTools({ body, section }: { body: Block[]; section: string | null }) {
  const t = useT();
  const select = useEditor((s) => s.select);
  const heading = body.find((b) => b.id === section);
  const name = heading?.type === 'heading' ? inlineText(heading.content).trim() || t('structure.untitled') : '';
  const change = (key: string, next: Block[] | null) => {
    if (next) editArticle(`body.${key}.${Date.now()}`, (a) => void (a.body = next));
  };
  const options = section
    ? { up: moveSection(body, section, -1), down: moveSection(body, section, 1), out: shiftSection(body, section, -1), in: shiftSection(body, section, 1) }
    : { up: null, down: null, out: null, in: null };
  const add = () => {
    const added = addSection(body, section);
    change('add', added.body);
    select({ block: added.id });
  };
  const remove = () => {
    const next = section && removeSection(body, section);
    if (!next) return;
    change('remove', next);
    select({ block: next[0]!.id });
    useUi.getState().notify(t('structure.removed', { name }));
  };
  return (
    <div className="panel-tools" role="group" aria-label={t('structure.tools')}>
      <ToolButton label={t('structure.add')} icon="plus" onClick={add} />
      <ToolButton label={t('structure.up', { name })} icon="up" disabled={!options.up} onClick={() => change('move', options.up)} />
      <ToolButton label={t('structure.down', { name })} icon="down" disabled={!options.down} onClick={() => change('move', options.down)} />
      <ToolButton label={t('structure.out', { name })} icon="outdent" disabled={!options.out} onClick={() => change('level', options.out)} />
      <ToolButton label={t('structure.in', { name })} icon="indent" disabled={!options.in} onClick={() => change('level', options.in)} />
      <ToolButton label={t('structure.remove', { name })} icon="trash" disabled={!section} onClick={remove} />
    </div>
  );
}
