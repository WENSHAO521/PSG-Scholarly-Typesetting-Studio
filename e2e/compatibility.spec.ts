import { fileURLToPath } from 'node:url';
import { chooseFile, expect, LANGUAGES, pageText, settled, shot, start, test } from './app';

/** Files written by version 0.1.0-dev before the document model grew; they must open as they were. */
for (const [language, words] of [['en', 'The Measure of a Page'], ['zh-Hant', '摘要'], ['ko', '초록']] as const) {
  test(`a project from the first version opens (${language})`, async ({ page }) => {
    await start(page, { locale: language });
    await chooseFile(page, () => page.locator('.start .btn').nth(2).click(), fileURLToPath(new URL(`../tests/fixtures/v1-${language}.psgsts`, import.meta.url)));
    await settled(page);
    expect(await pageText(page)).toContain(words);
    await expect(page.locator('.statusbar')).toContainText(LANGUAGES[language]);
    await expect(page.locator('.status-checks.is-error')).toHaveCount(0);
    await shot(page, `v1-${language}`);
  });
}
