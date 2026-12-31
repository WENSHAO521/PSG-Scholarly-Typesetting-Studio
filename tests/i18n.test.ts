import { describe, expect, it } from 'vitest';
import { LOCALE_IDS, matchLocale, messages, translate } from '../src/i18n';
import { en } from '../src/i18n/en';

const values = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('translations', () => {
  it.each(LOCALE_IDS)('%s has every message, with the same values', (locale) => {
    expect(Object.keys(messages[locale]).sort()).toEqual(Object.keys(en).sort());
    for (const [key, text] of Object.entries(messages[locale])) {
      expect(text.trim(), key).not.toBe('');
      expect(values(text), key).toEqual(values(en[key as keyof typeof en]));
    }
  });

  it('fills in values', () => {
    expect(translate('zh-Hant')('preview.page', { n: 2, total: 5 })).toBe('第 2 頁，共 5 頁');
  });

  it('chooses the closest interface language', () => {
    expect(matchLocale(['zh-HK'])).toBe('zh-Hant');
    expect(matchLocale(['zh-TW', 'en'])).toBe('zh-Hant');
    expect(matchLocale(['zh-CN'])).toBe('zh-Hans');
    expect(matchLocale(['fr-FR', 'ko-KR'])).toBe('ko');
    expect(matchLocale(['fr'])).toBe('en');
  });
});
