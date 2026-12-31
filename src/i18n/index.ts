import { useSyncExternalStore } from 'react';
import { en, type MessageKey, type Messages } from './en';
import { ko } from './ko';
import { zhHans } from './zh-Hans';
import { zhHant } from './zh-Hant';

export type { MessageKey };

/**
 * Interface languages. To add one: translate every key of en.ts (the compiler lists what is missing)
 * and register it here. The article's own language is separate; see document/model.ts.
 */
export const LOCALES = { en: 'English', 'zh-Hans': '简体中文', 'zh-Hant': '繁體中文', ko: '한국어' } as const;
export type Locale = keyof typeof LOCALES;
export const LOCALE_IDS = Object.keys(LOCALES) as Locale[];
export const messages: Record<Locale, Messages> = { en, 'zh-Hans': zhHans, 'zh-Hant': zhHant, ko };
const KEY = 'psgsts.locale';

const isLocale = (value: unknown): value is Locale => typeof value === 'string' && Object.hasOwn(LOCALES, value);

export function matchLocale(tags: readonly string[]): Locale {
  for (const tag of tags) {
    const { language, script } = new Intl.Locale(tag).maximize();
    if (language === 'zh') return script === 'Hant' ? 'zh-Hant' : 'zh-Hans';
    if (language === 'ko' || language === 'en') return language;
  }
  return 'en';
}

function initial(): Locale {
  try {
    const saved = localStorage.getItem(KEY);
    if (isLocale(saved)) return saved;
  } catch {
    // Fall through to the browser's languages.
  }
  return matchLocale(navigator.languages);
}

let current = initial();
const listeners = new Set<() => void>();

export function applyLocale() {
  document.documentElement.lang = current;
  document.title = messages[current]['app.name'];
}

export function setLocale(locale: Locale) {
  current = locale;
  applyLocale();
  try {
    localStorage.setItem(KEY, locale);
  } catch {
    // Storage may be blocked; the choice still holds for this session.
  }
  listeners.forEach((listener) => listener());
}

export const getLocale = () => current;

export function subscribeLocale(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale);
}

export type Translate = (key: MessageKey, values?: Record<string, string | number>) => string;

export const translate =
  (locale: Locale): Translate =>
  (key, values) =>
    messages[locale][key].replace(/\{(\w+)\}/g, (whole, name: string) => String(values?.[name] ?? whole));

const translators = Object.fromEntries(LOCALE_IDS.map((id) => [id, translate(id)])) as Record<Locale, Translate>;
/** For code outside React. */
export const t: Translate = (key, values) => translators[current](key, values);
export const useT = (): Translate => translators[useLocale()];

export const formatDate = (time: number, locale: Locale, timeStyle: 'short' | 'medium' = 'short') => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle }).format(time);
export const formatNumber = (value: number, locale: Locale) => new Intl.NumberFormat(locale).format(value);
