import { useMemo, useState } from 'react';
import { articleWordCount } from '../document/model';
import { formatNumber, LOCALES, useLocale, useT } from '../i18n';
import type { Project } from '../project/model';
import { useFindings, useResult } from '../state/result';
import { useView, ZOOM_STEPS } from '../state/view';
import { countUnconfirmed } from './article/Unconfirmed';
import { LEVELS } from './CheckPanel';
import { Icon } from './Icon';
import { ToolButton } from './Toolbar';

export function StatusBar({ project }: { project: Project | null }) {
  const t = useT();
  const locale = useLocale();
  const { scale, zoom, setZoom, zoomBy, showTab } = useView();
  const { result, fontsFailed, error } = useResult();
  const findings = useFindings();
  const article = project?.article;
  const words = useMemo(() => (article ? articleWordCount(article) : 0), [article]);
  const unconfirmed = project ? countUnconfirmed(project) : 0;
  const percent = Math.round(scale * 100);
  const worst = LEVELS.find((l) => l !== 'info' && findings.some((f) => f.level === l));
  const { size, width, height } = project?.master.style.page ?? { size: 'A4', width: 0, height: 0 };
  return (
    <footer className="statusbar" aria-label={t('status.label')}>
      {project && (
        <>
          {result ? <PageJump total={result.inspection.pages.length} /> : <span>…</span>}
          <span title={t('status.words.hint')}>{t('status.words', { n: formatNumber(words, locale) })}</span>
          <span>{LOCALES[project.article.language]}</span>
          <span className="num">{size === 'custom' ? `${width} × ${height} mm` : size}</span>
          {unconfirmed > 0 && (
            <span className="status-warning">
              <Icon name="alert" />
              {t('status.unconfirmed', { n: unconfirmed })}
            </span>
          )}
          {error ? (
            <span className="status-warning" role="status">
              <Icon name="alert" />
              {fontsFailed ? t('status.fontsFailed') : t('status.failed', { message: error })}
            </span>
          ) : (
            result && (
              <button type="button" className={`status-checks${worst ? ` is-${worst}` : ''}`} onClick={() => showTab('check')}>
                <Icon name={worst === 'error' ? 'error' : worst ? 'alert' : 'check'} />
                {worst ? t(`check.level.${worst}`, { n: findings.filter((f) => f.level === worst).length }) : t('status.noProblems')}
              </button>
            )
          )}
        </>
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

/** The page in view, which is also the place to type another one. */
function PageJump({ total }: { total: number }) {
  const t = useT();
  const { page, goTo } = useView();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <form
      className="page-jump"
      onSubmit={(e) => {
        e.preventDefault();
        const wanted = Number.parseInt(draft ?? '', 10);
        if (Number.isFinite(wanted)) goTo(wanted);
        setDraft(null);
      }}
    >
      <button type="button" className="tool" aria-label={t('view.previousPage')} disabled={page <= 1} onClick={() => goTo(page - 1)}>
        <Icon name="up" />
      </button>
      <input className="input num" inputMode="numeric" aria-label={t('view.goToPage')} value={draft ?? String(page)} onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} onBlur={() => setDraft(null)} />
      <span>{t('status.ofPages', { total })}</span>
      <button type="button" className="tool" aria-label={t('view.nextPage')} disabled={page >= total} onClick={() => goTo(page + 1)}>
        <Icon name="down" />
      </button>
    </form>
  );
}
