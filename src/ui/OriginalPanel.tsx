import { useEffect, useMemo, useRef, useState } from 'react';
import type { ArticlePart } from '../document/model';
import type { Manuscript } from '../docx/manuscript';
import { formatDate, useLocale, useT } from '../i18n';
import type { Project } from '../project/model';
import { DOCX_TYPE, type Resource } from '../resources/resource';
import { readOriginal } from '../state/manuscript';
import { download } from '../state/session';
import { useEditor } from '../state/store';
import { loadResource } from '../storage/db';
import { CheckField } from './fields';
import { Icon } from './Icon';
import { ManuscriptView } from './ManuscriptView';

/** The Word file beside the article: choosing something on either side shows where it is on the other. */
export function OriginalPanel({ project }: { project: Project }) {
  const t = useT();
  const locale = useLocale();
  const origin = project.origin!;
  const selection = useEditor((s) => s.selection);
  const select = useEditor((s) => s.select);
  const [state, setState] = useState<{ id: string; manuscript: Manuscript; images: Resource[] } | 'failed' | null>(null);
  const [onlyLeftOut, setOnlyLeftOut] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let current = true;
    readOriginal(origin.resource).then(
      (read) => current && setState({ id: origin.resource, ...read }),
      () => current && setState('failed'),
    );
    return () => {
      current = false;
    };
  }, [origin.resource]);

  const { targetOf, blocksOf } = useMemo(() => sourceMaps(project), [project]);
  const key = typeof selection === 'string' ? selection : Object.values(selection)[0]!;
  const sources = blocksOf.get(key);
  const range: [number, number] | null = picked !== null && (sources?.includes(picked) ?? !sources) ? [picked, picked] : sources?.length ? [Math.min(...sources), Math.max(...sources)] : null;
  // A long article keeps its place: only a selection made elsewhere scrolls here.
  const first = range?.[0];
  useEffect(() => {
    if (first !== undefined && state && state !== 'failed') list.current?.querySelector(`[data-block="${first}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [first, state]);

  const save = async () => {
    const original = await loadResource(origin.resource);
    if (original) download(origin.fileName, original.bytes, DOCX_TYPE);
  };
  const leftOut = useMemo(() => new Set(origin.leftOut), [origin.leftOut]);
  return (
    <div className="original" ref={list}>
      <div className="original-head">
        <p className="field-static">{origin.fileName}</p>
        <p className="field-note">{t('original.imported', { time: formatDate(origin.importedAt, locale) })}</p>
        <button type="button" className="btn btn-small" onClick={() => void save()}>
          <Icon name="export" />
          {t('original.download')}
        </button>
        {leftOut.size > 0 && <CheckField label={t('original.leftOut', { n: leftOut.size })} checked={onlyLeftOut} onChange={setOnlyLeftOut} />}
        <p className="field-note">{t('original.hint')}</p>
      </div>
      {state === null && <p className="pages-note">{t('import.reading')}</p>}
      {state === 'failed' && <p className="field-note is-error">{t('original.failed')}</p>}
      {state && state !== 'failed' && (
        <ManuscriptView
          manuscript={state.manuscript}
          images={state.images}
          range={range}
          only={onlyLeftOut ? leftOut : undefined}
          onPick={(index) => {
            setPicked(index);
            const target = targetOf.get(index);
            if (target) select(target);
          }}
        />
      )}
    </div>
  );
}

/** Both directions between blocks of the manuscript and parts of the article that still exist. */
function sourceMaps({ origin, article }: Project) {
  const targetOf = new Map<number, ArticlePart>();
  const blocksOf = new Map(Object.entries(origin?.sources ?? {}));
  const add = (id: string, part: ArticlePart) => blocksOf.get(id)?.forEach((i) => targetOf.has(i) || targetOf.set(i, part));
  article.body.forEach((b) => add(b.id, { block: b.id }));
  article.statements.forEach((s) => add(s.id, { statement: s.id }));
  article.references.forEach((r) => add(r.id, { reference: r.id }));
  for (const part of ['title', 'authors', 'abstract', 'keywords', 'translations', 'publication', 'references'] as const) add(part, part);
  add('type', 'title');
  return { targetOf, blocksOf };
}
