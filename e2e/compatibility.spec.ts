import { fileURLToPath } from 'node:url';
import { chooseFile, expect, LANGUAGES, pageText, settled, shot, start, test } from './app';

/** Files written by earlier development versions; they must open with everything in them. */
for (const [version, language, words] of [[1, 'en', 'The Measure of a Page'], [1, 'zh-Hant', '摘要'], [1, 'ko', '초록'], [2, 'en', 'The Measure of a Page'], [2, 'zh-Hans', 'Figure of the fixture']] as const) {
  test(`a project from format version ${version} opens (${language})`, async ({ page }) => {
    await start(page, { locale: language });
    await chooseFile(page, () => page.locator('.start .btn').nth(2).click(), fileURLToPath(new URL(`../tests/fixtures/v${version}-${language}.psgsts`, import.meta.url)));
    await settled(page);
    expect(await pageText(page)).toContain(words);
    await expect(page.locator('.statusbar')).toContainText(LANGUAGES[language]);
    await expect(page.locator('.status-checks.is-error')).toHaveCount(0);
    await shot(page, `v${version}-${language}`);
  });
}
