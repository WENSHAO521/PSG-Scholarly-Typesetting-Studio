import { isReady, type Finding, type Level } from '../checks/check';
import { useT } from '../i18n';
import { useFindings, useResult } from '../state/result';
import { useEditor } from '../state/store';
import { useView } from '../state/view';
import { Icon, type IconName } from './Icon';

const ICONS: Record<Level, IconName> = { error: 'error', warning: 'alert', info: 'info' };
export const LEVELS = ['error', 'warning', 'info'] as const;

export function CheckBadge() {
  const findings = useFindings();
  const level = LEVELS.find((l) => l !== 'info' && findings.some((f) => f.level === l));
  return level ? <span className={`badge is-${level}`}>{findings.filter((f) => f.level === level).length}</span> : null;
}

/** What to look at before publishing. Every entry leads to its place. */
export function CheckPanel() {
  const t = useT();
  const findings = useFindings();
  const busy = useResult((s) => s.busy);
  const ready = isReady(findings);
  return (
    <section className="checks" aria-busy={busy}>
      <p className={`check-verdict${ready ? ' is-ready' : ''}`} role="status">
        <Icon name={ready ? 'check' : 'error'} />
        {ready ? t('check.ready') : t('check.notReady')}
      </p>
      {LEVELS.map((level) => {
        const list = findings.filter((f) => f.level === level);
        return (
          list.length > 0 && (
            <section key={level}>
              <h3>{t(`check.level.${level}`, { n: list.length })}</h3>
              <FindingList findings={list} />
            </section>
          )
        );
      })}
    </section>
  );
}

export function FindingList({ findings, onPick }: { findings: readonly Finding[]; onPick?: () => void }) {
  const t = useT();
  const pick = ({ part, page }: Finding) => {
    onPick?.();
    if (part) useEditor.getState().select(part);
    else if (page) useView.getState().goTo(page);
  };
  return (
    <ul className="finding-list">
      {findings.map((finding, i) => {
        const { level, key, values, part, page } = finding;
        const text = (
          <>
            <Icon name={ICONS[level]} />
            <span>
              {t(`check.${key}`, values)}
              {page !== undefined && <span className="finding-page"> {t('check.page', { page })}</span>}
            </span>
          </>
        );
        return (
          <li key={i} className={`finding is-${level}`}>
            {part || page ? (
              <button type="button" onClick={() => pick(finding)}>
                {text}
              </button>
            ) : (
              <div>{text}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
