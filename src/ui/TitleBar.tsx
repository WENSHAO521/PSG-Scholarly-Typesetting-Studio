import { LOCALES, LOCALE_IDS, setLocale, useLocale, useT, type Locale } from '../i18n';
import { useEditor } from '../state/store';
import { setTheme, THEMES, useTheme } from '../state/theme';
import { Icon, Mark } from './Icon';
import { MenuBar } from './MenuBar';
import { ToolButton } from './Toolbar';

export function TitleBar() {
  const t = useT();
  const locale = useLocale();
  const theme = useTheme();
  const name = useEditor((s) => s.project?.name);
  const next = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]!;
  return (
    <header className="titlebar">
      <span className="wordmark" title={t('app.name')}>
        <Mark />
        <b>{t('app.short')}</b>
      </span>
      <MenuBar />
      <div className="titlebar-doc">
        {name !== undefined && (
          <>
            <input className="doc-name" aria-label={t('file.rename')} title={t('file.rename')} maxLength={1000} spellCheck={false} value={name} placeholder={t('new.defaultName')} onChange={(e) => useEditor.getState().edit('name', (p) => void (p.name = e.target.value))} />
            <SaveStatus />
          </>
        )}
      </div>
      <select className="input locale-select" aria-label={t('menu.language')} title={t('menu.language')} value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
        {LOCALE_IDS.map((id) => (
          <option key={id} value={id}>
            {LOCALES[id]}
          </option>
        ))}
      </select>
      <ToolButton label={`${t('menu.theme')}: ${t(`theme.${theme}`)}`} icon={theme === 'system' ? 'monitor' : theme === 'light' ? 'sun' : 'moon'} onClick={() => setTheme(next)} />
    </header>
  );
}

function SaveStatus() {
  const t = useT();
  const state = useEditor((s) => s.saveState);
  return (
    <span className={`save-state is-${state}`} role={state === 'error' ? 'alert' : 'status'}>
      {state === 'error' && <Icon name="alert" />}
      {t(`save.${state}`)}
    </span>
  );
}
