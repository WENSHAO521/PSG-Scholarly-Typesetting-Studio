import { useMemo } from 'react';
import { headingNumbers, inlineText, samePart, type ArticlePart } from '../document/model';
import { useT } from '../i18n';
import type { LayoutResult } from '../layout/model';
import type { Project } from '../project/model';
import { useEditor } from '../state/store';

const FRONT = ['title', 'authors', 'abstract', 'keywords', 'publication'] as const;

/** The article as an outline: front matter first, then the headings of the body with the page each one starts on. */
export function StructurePanel({ project, layout }: { project: Project; layout: LayoutResult | null }) {
  const t = useT();
  const selection = useEditor((s) => s.selection);
  const select = useEditor((s) => s.select);
  const { body } = project.article;
  const numbered = project.master.style.headings.numbering === 'decimal';
  const numbers = useMemo(() => headingNumbers(body), [body]);
  const headings = body.flatMap((block) => (block.type === 'heading' ? [block] : []));

  // The caret is usually in a paragraph: show the heading it stands under.
  let section: string | null = null;
  if (typeof selection === 'object') {
    for (const block of body) {
      if (block.type === 'heading') section = block.id;
      if (block.id === selection.block) break;
    }
  }
  const item = (part: ArticlePart, current: boolean, label: string, options: { level?: number; number?: string; page?: number; muted?: boolean } = {}) => (
    <li key={typeof part === 'object' ? part.block : part}>
      <button type="button" className={`outline-item is-level-${options.level ?? 0}${options.muted ? ' is-muted' : ''}`} aria-current={current ? 'true' : undefined} onClick={() => select(part)}>
        {options.number && <span className="outline-number num">{options.number}</span>}
        <span className="outline-label">{label}</span>
        {options.page !== undefined && <span className="outline-page num">{options.page}</span>}
      </button>
    </li>
  );
  const pageOf = (id: string) => {
    const index = layout?.pageOfBlock.get(id);
    return index === undefined ? undefined : layout?.pages[index]?.number;
  };
  return (
    <nav className="structure" aria-label={t('structure.title')}>
      <h2 className="panel-title">{t('structure.title')}</h2>
      <ul className="outline">
        {FRONT.map((part) => item(part, samePart(selection, part), t(`part.${part}`)))}
        {item({ block: body[0]!.id }, typeof selection === 'object' && section === null, t('part.body'))}
        {headings.map((block) => {
          const text = inlineText(block.content).trim();
          return item({ block: block.id }, section === block.id, text || t('structure.untitled'), { level: block.level, number: numbered && text ? numbers.get(block.id) : undefined, page: pageOf(block.id), muted: !text });
        })}
      </ul>
      {headings.length === 0 && <p className="field-note outline-note">{t('structure.empty')}</p>}
    </nav>
  );
}
