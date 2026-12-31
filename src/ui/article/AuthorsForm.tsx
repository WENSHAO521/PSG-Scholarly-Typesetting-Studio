import { isValidOrcid } from '../../document/identifiers';
import { authorName, CREDIT_ROLES, emptyAuthor, newId, type Article, type Author } from '../../document/model';
import { useT } from '../../i18n';
import { CheckField, Group, TextField } from '../fields';
import { Icon } from '../Icon';
import { ToolButton } from '../Toolbar';
import { editArticle } from './rich';

/** Moves an entry of a list, as one step of undo. */
export function move<T>(key: string, list: (article: Article) => T[], from: number, to: number) {
  editArticle(`${key}.move.${Date.now()}`, (a) => {
    const items = list(a);
    const [item] = items.splice(from, 1);
    if (item !== undefined) items.splice(to, 0, item);
  });
}

export function AuthorsForm({ article }: { article: Article }) {
  const t = useT();
  const { authors, affiliations } = article;
  const listed = affiliations.map((a, i) => ({ ...a, label: a.name.trim() || t('affiliations.unnamed', { n: i + 1 }) }));
  return (
    <>
      {authors.length === 0 && <p className="field-note">{t('authors.none')}</p>}
      {authors.map((author, i) => {
        const name = authorName(author) || t('authors.unnamed', { n: i + 1 });
        const change = <K extends keyof Author>(key: K, value: Author[K]) => editArticle(`authors.${author.id}.${key}`, (a) => void (a.authors[i]![key] = value));
        const text = (key: 'familyName' | 'givenName' | 'email' | 'orcid') => ({ label: t(`field.${key}`), value: author[key], onChange: (v: string) => change(key, v) });
        const toggled = <T,>(list: readonly T[], item: T, on: boolean, order: readonly T[]) => order.filter((x) => (x === item ? on : list.includes(x)));
        return (
          <fieldset className="card" key={author.id}>
            <legend>{name}</legend>
            <div className="card-tools">
              <ToolButton label={t('authors.up', { name })} icon="up" disabled={i === 0} onClick={() => move('authors', (a) => a.authors, i, i - 1)} />
              <ToolButton label={t('authors.down', { name })} icon="down" disabled={i === authors.length - 1} onClick={() => move('authors', (a) => a.authors, i, i + 1)} />
              <ToolButton label={t('authors.remove', { name })} icon="close" onClick={() => editArticle(`authors.remove.${author.id}`, (a) => void a.authors.splice(i, 1))} />
            </div>
            <div className="field-pair">
              <TextField {...text('familyName')} />
              <TextField {...text('givenName')} />
            </div>
            {listed.length > 0 && (
              <div className="field" role="group" aria-label={t('field.affiliations')}>
                <span className="field-label">{t('field.affiliations')}</span>
                {listed.map((a) => (
                  <CheckField key={a.id} label={a.label} checked={author.affiliations.includes(a.id)} onChange={(on) => change('affiliations', toggled(author.affiliations, a.id, on, affiliations.map((x) => x.id)))} />
                ))}
              </div>
            )}
            <TextField {...text('email')} inputMode="email" />
            <TextField {...text('orcid')} placeholder="0000-0000-0000-0000" error={author.orcid.trim() && !isValidOrcid(author.orcid) ? t('field.orcid.invalid') : null} />
            <CheckField label={t('field.corresponding')} checked={author.corresponding} onChange={(v) => change('corresponding', v)} />
            <details className="roles">
              <summary>
                {t('field.credit')}
                {author.roles.length > 0 && <span className="num"> {author.roles.length}</span>}
              </summary>
              {CREDIT_ROLES.map((role) => (
                <CheckField key={role} label={t(`credit.${role}`)} checked={author.roles.includes(role)} onChange={(on) => change('roles', toggled(author.roles, role, on, CREDIT_ROLES))} />
              ))}
              <p className="field-note">{t('field.credit.hint')}</p>
            </details>
          </fieldset>
        );
      })}
      <button type="button" className="btn" onClick={() => editArticle(`authors.add.${authors.length}`, (a) => void a.authors.push({ ...emptyAuthor(), affiliations: affiliations.length === 1 ? [affiliations[0]!.id] : [] }))}>
        <Icon name="plus" />
        {t('authors.add')}
      </button>
      <Group title={t('affiliations.title')}>
        {affiliations.length === 0 && <p className="field-note">{t('affiliations.none')}</p>}
        {affiliations.map((affiliation, i) => {
          const label = listed[i]!.label;
          const used = authors.filter((a) => a.affiliations.includes(affiliation.id)).length;
          return (
            <div className="list-row" key={affiliation.id}>
              <TextField label={t('affiliations.name', { n: i + 1 })} hint={used ? undefined : t('affiliations.unused')} value={affiliation.name} onChange={(v) => editArticle(`affiliations.${affiliation.id}`, (a) => void (a.affiliations[i]!.name = v))} />
              <ToolButton
                label={t('affiliations.remove', { name: label })}
                icon="close"
                onClick={() =>
                  editArticle(`affiliations.remove.${affiliation.id}`, (a) => {
                    a.affiliations.splice(i, 1);
                    for (const author of a.authors) author.affiliations = author.affiliations.filter((id) => id !== affiliation.id);
                  })
                }
              />
            </div>
          );
        })}
        <button type="button" className="btn" onClick={() => editArticle(`affiliations.add.${affiliations.length}`, (a) => void a.affiliations.push({ id: newId(), name: '' }))}>
          <Icon name="plus" />
          {t('affiliations.add')}
        </button>
        <p className="field-note">{t('affiliations.order')}</p>
      </Group>
    </>
  );
}
