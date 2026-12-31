import { useMemo } from 'react';
import { articleWordCount } from '../document/model';
import { brokenReferences } from '../document/numbering';
import { formatNumber, LOCALES, useLocale, useT } from '../i18n';
import type { LayoutState } from '../layout/useLayout';
import type { Project } from '../project/model';
import { useView, ZOOM_STEPS } from '../state/view';
import { countUnconfirmed } from './article/Unconfirmed';
import { Icon } from './Icon';
import { ToolButton } from './Toolbar';

/** With code points, because a character the fonts lack may show as an empty box here too. */
const describeCharacters = (chars: readonly string[]) => chars.slice(0, 5).map((c) => `${c} U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`).join(', ') + (chars.length > 5 ? ' …' : '');

export function StatusBar({ project, state }: { project: Project | null; state: LayoutState }) {
  const t = useT();
  const locale = useLocale();
  const { page, scale, zoom, setZoom, zoomBy } = useView();
  const article = project?.article;
  const words = useMemo(() => (article ? articleWordCount(article) : 0), [article]);
  const broken = useMemo(() => (article ? brokenReferences(article).missing : 0), [article]);
  const unconfirmed = project ? countUnconfirmed(project) : 0;
  const percent = Math.round(scale * 100);
  return (
    <footer className="statusbar" aria-label={t('status.label')}>
      {project && (
        <>
          <span>{state.layout ? t('status.page', { page, total: state.layout.pages.length }) : '…'}</span>
          <span title={t('status.words.hint')}>{t('status.words', { n: formatNumber(words, locale) })}</span>
          <span>{LOCALES[project.article.language]}</span>
          <span className="num">A4</span>
          {unconfirmed > 0 && (
            <span className="status-warning">
              <Icon name="alert" />
              {t('status.unconfirmed', { n: unconfirmed })}
            </span>
          )}
          {broken > 0 && (
            <span className="status-warning">
              <Icon name="alert" />
              {t('status.broken', { n: broken })}
            </span>
          )}
        </>
      )}
      {(state.missingCharacters.length > 0 || state.fontsFailed) && (
        <span className="status-warning" role="status">
          <Icon name="alert" />
          {state.fontsFailed ? t('status.fontsFailed') : t('status.missing', { chars: describeCharacters(state.missingCharacters) })}
        </span>
      )}
      <span className="status-space" />
      <span className="status-local">{t('status.local')}</span>
      {project && (
        <div className="zoom" role="group" aria-label={t('view.zoom')}>
          <ToolButton label={t('view.zoomOut')} keys="Mod+Alt+-" icon="minus" disabled={scale <= ZOOM_STEPS[0]} onClick={() => zoomBy(-1)} />
          <select className="input num" aria-label={t('view.zoom')} value={typeof zoom === 'string' ? zoom : 'current'} onChange={(e) => setZoom(e.target.value === 'width' || e.target.value === 'page' ? e.target.value : Number(e.target.value))}>
            {typeof zoom === 'number' && <option value="current">{percent}%</option>}
            <option value="width">{zoom === 'width' ? `${t('view.fitWidth')} · ${percent}%` : t('view.fitWidth')}</option>
            <option value="page">{zoom === 'page' ? `${t('view.fitPage')} · ${percent}%` : t('view.fitPage')}</option>
            {ZOOM_STEPS.map((step) => (
              <option key={step} value={step}>
                {step * 100}%
              </option>
            ))}
          </select>
          <ToolButton label={t('view.zoomIn')} keys="Mod+Alt+=" icon="plus" disabled={scale >= ZOOM_STEPS.at(-1)!} onClick={() => zoomBy(1)} />
        </div>
      )}
    </footer>
  );
}
