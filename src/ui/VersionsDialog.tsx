import { useEffect, useState } from 'react';
import { articleWordCount, inlineText } from '../document/model';
import { formatDate, formatNumber, useLocale, useT } from '../i18n';
import type { Project } from '../project/model';
import { restoreVersion } from '../state/session';
import { useEditor } from '../state/store';
import { listVersions } from '../storage/db';
import { CancelButton, Dialog } from './dialog';

/** Earlier states of the open project, kept when it is opened and every ten minutes of work. */
export function VersionsDialog() {
  const t = useT();
  const locale = useLocale();
  const project = useEditor((s) => s.project);
  const id = project?.id;
  const [versions, setVersions] = useState<Project[] | null>(null);
  useEffect(() => {
    if (id) void listVersions(id).then(setVersions, () => setVersions([]));
  }, [id]);
  return (
    <Dialog size="wide" title={t('versions.title')} actions={<CancelButton />}>
      <p className="field-note">{t('versions.hint')}</p>
      {versions?.length === 0 && <p>{t('versions.none')}</p>}
      <ul className="project-list">
        {versions?.map((version) => (
          <li key={version.updatedAt}>
            <span className="project-open is-static">
              <strong>{formatDate(version.updatedAt, locale, 'medium')}</strong>
              <span>
                {inlineText(version.article.title) || version.name} · {t('status.words', { n: formatNumber(articleWordCount(version.article), locale) })}
              </span>
            </span>
            <button type="button" className="btn btn-small" disabled={version.updatedAt === project?.updatedAt} aria-label={`${t('versions.restore')}: ${formatDate(version.updatedAt, locale, 'medium')}`} onClick={() => restoreVersion(version)}>
              {t('versions.restore')}
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
