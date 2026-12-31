import { useT } from '../../i18n';
import { CONFIRMABLE, type Project } from '../../project/model';
import { confirmPart } from '../../state/manuscript';
import { useEditor } from '../../state/store';
import { useView } from '../../state/view';
import { Icon } from '../Icon';

/** Which unconfirmed entries belong to which part of the outline. */
export function unconfirmedIn({ origin, article }: Project, part: string): string[] {
  const all = origin?.unconfirmed ?? [];
  if (part === 'title') return all.filter((p) => ['title', 'type', 'language'].includes(p));
  if (part === 'statements') return all.filter((p) => p.startsWith('statement:') && article.statements.some((s) => p === `statement:${s.id}`));
  return all.filter((p) => p === part && (CONFIRMABLE as readonly string[]).includes(p));
}

/** Entries that still mean something: a deleted statement needs no confirmation. */
export const countUnconfirmed = (project: Project) => (project.origin?.unconfirmed ?? []).filter((p) => !p.startsWith('statement:') || project.article.statements.some((s) => p === `statement:${s.id}`)).length;

/** Says that a part was recognised by the program and asks the user to check it. */
export function Unconfirmed({ parts }: { parts: string[] }) {
  const t = useT();
  const hasOriginal = useEditor((s) => s.project?.origin != null);
  if (!parts.length) return null;
  return (
    <div className="unconfirmed" role="note">
      <Icon name="alert" />
      <p>{t('unconfirmed.note')}</p>
      <div className="btn-row">
        <button type="button" className="btn btn-small" onClick={() => confirmPart(...parts)}>
          {t('unconfirmed.confirm')}
        </button>
        {hasOriginal && (
          <button type="button" className="btn btn-small" onClick={() => useView.getState().showTab('original')}>
            {t('unconfirmed.compare')}
          </button>
        )}
      </div>
    </div>
  );
}
