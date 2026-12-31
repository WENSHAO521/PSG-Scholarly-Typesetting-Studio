import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-mono/400.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/controls.css';
import './styles/shell.css';
import './styles/dialogs.css';
import { applyLocale, getLocale, subscribeLocale, t } from './i18n';
import { loadFontCss } from './fonts/catalog';
import { applyTheme } from './state/theme';
import { App, SafetyNet } from './ui/App';

applyTheme();
applyLocale();

/** The interface uses the same bundled sans-serif fonts as the other PSG tools; the browser fetches only the slices it needs. */
const loadInterfaceFont = () => {
  const locale = getLocale();
  void loadFontCss[({ en: 'latin', 'zh-Hans': 'sc', 'zh-Hant': 'tc', ko: 'kr' } as const)[locale]]().catch(() => {});
};
loadInterfaceFont();
subscribeLocale(loadInterfaceFont);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SafetyNet message={t}>
      <App />
    </SafetyNet>
  </StrictMode>,
);
