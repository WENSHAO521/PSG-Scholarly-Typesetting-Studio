import { useRef, type KeyboardEvent } from 'react';
import { useT } from '../i18n';
import type { Project } from '../project/model';
import { useView, type PropertyTab } from '../state/view';
import { AdjustmentGroup } from './AdjustmentGroup';
import { CheckBadge, CheckPanel } from './CheckPanel';
import { MasterPanel } from './MasterPanel';
import { OriginalPanel } from './OriginalPanel';
import { ArticleStyle } from './style';
import { StylePanel } from './StylePanel';

export function PropertiesPanel({ project }: { project: Project }) {
  const t = useT();
  const wanted = useView((s) => s.tab);
  const setTab = useView((s) => s.setTab);
  const available: PropertyTab[] = project.origin ? ['layout', 'master', 'check', 'original'] : ['layout', 'master', 'check'];
  const tab = available.includes(wanted) ? wanted : 'layout';
  const tabs = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const next = available[(available.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : available.length - 1)) % available.length]!;
    setTab(next);
    tabs.current?.querySelector<HTMLElement>(`#tab-${next}`)?.focus();
  };
  return (
    <section className="properties" aria-label={t('props.title')}>
      <div className="tabs" role="tablist" aria-label={t('props.title')} ref={tabs} onKeyDown={onKeyDown}>
        {available.map((id) => (
          <button type="button" key={id} id={`tab-${id}`} className="tab" role="tab" aria-selected={tab === id} aria-controls="properties-body" tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}>
            {t(`props.${id}`)}
            {id === 'check' && <CheckBadge />}
          </button>
        ))}
      </div>
      <div className="panel-scroll" id="properties-body" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'layout' && (
          <ArticleStyle project={project}>
            <StylePanel language={project.article.language}>
              <AdjustmentGroup project={project} />
            </StylePanel>
          </ArticleStyle>
        )}
        {tab === 'master' && <MasterPanel project={project} />}
        {tab === 'check' && <CheckPanel />}
        {tab === 'original' && <OriginalPanel key={project.id} project={project} />}
      </div>
    </section>
  );
}
