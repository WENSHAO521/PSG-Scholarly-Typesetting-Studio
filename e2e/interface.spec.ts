import type { Page } from '@playwright/test';
import { chooseFile, createProject, expect, LANGUAGES, outline, pageText, pictures, region, sampleLogo, settled, shot, start, test, type Language } from './app';

/** Text that does not fit its control. Truncation with an ellipsis is allowed only where the design asks for it. */
const clipped = (page: Page) =>
  page.evaluate(() => {
    const allowed = '.outline-label, .doc-name, .project-open *, .save-state, .status-warning, .master-list span, legend';
    return [...document.querySelectorAll<HTMLElement>('button, label, h1, h2, h3, p, summary, .field-static, .statusbar span, .tab, select, dt, .menu-label')]
      .filter((e) => e.offsetParent && !e.matches(allowed) && !e.closest('.body-text') && (e.scrollWidth > e.clientWidth + 1 || (e.scrollHeight > e.clientHeight + 3 && getComputedStyle(e).overflowY !== 'visible')) && getComputedStyle(e).display !== 'inline')
      .map((e) => `${e.className || e.tagName}: ${e.textContent?.slice(0, 60)}`);
  });

for (const locale of Object.keys(LANGUAGES) as Language[]) {
  test(`interface in ${locale}: light and dark`, async ({ page }) => {
    await start(page, { locale });
    await shot(page, `start-${locale}`);
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await createProject(page, { article: locale, sample: true });
    await shot(page, `main-${locale}-light`);
    expect(await clipped(page)).toEqual([]);
    // Every panel at its narrowest still holds its labels.
    await page.locator('.resizer.is-right').focus();
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
    await page.locator('.resizer.is-left').focus();
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowLeft');
    expect(await clipped(page)).toEqual([]);
    await page.locator('#tab-master').click();
    expect(await clipped(page)).toEqual([]);
    await page.locator('.outline-item').nth(1).click();
    await shot(page, `narrow-${locale}`);
    expect(await clipped(page)).toEqual([]);
    for (const separator of ['left', 'right']) await page.locator(`.resizer.is-${separator}`).dblclick();
    await page.locator('#tab-layout').click();
    await outline(page, { en: 'Body text', 'zh-Hans': '正文', 'zh-Hant': '正文', ko: '본문' }[locale]).click();
    await page.locator('.titlebar > .tool').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await settled(page);
    await shot(page, `main-${locale}-dark`);
    // The page is paper in every theme.
    await expect(page.locator('.page').first()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await page.locator('.menu-title').nth(2).click();
    await shot(page, `menu-insert-${locale}-dark`);
    expect(await clipped(page)).toEqual([]);
    await page.locator('.menu-title').nth(4).hover();
    await shot(page, `menu-${locale}-dark`);
    expect(await clipped(page)).toEqual([]);
  });
}

test('theme follows the system until chosen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await start(page, { theme: 'system' });
  const ground = () => page.locator('.titlebar').evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(await ground()).toBe('rgb(27, 33, 32)');
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await ground()).toBe('rgb(255, 255, 255)');
  await page.getByRole('menuitem', { name: 'View' }).click();
  await page.getByRole('menuitemradio', { name: 'Dark' }).click();
  expect(await ground()).toBe('rgb(27, 33, 32)');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('switching the interface language keeps the article', async ({ page }) => {
  await start(page);
  await createProject(page, { article: 'ko', sample: true });
  const article = () => pageText(page);
  const before = await article();
  await page.locator('.locale-select').selectOption('ko');
  await expect(page.locator('.menu-title').first()).toHaveText('파일');
  await page.reload();
  await settled(page);
  await expect(page.locator('.menu-title').first()).toHaveText('파일');
  expect(await article()).toEqual(before);
});

test('menu bar works from the keyboard', async ({ page }) => {
  await start(page);
  await page.getByRole('menuitem', { name: 'File' }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'New project…' })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('menuitem', { name: 'Keyboard shortcuts' })).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(page.locator('dialog')).toContainText('Version 0.1.0-dev');
  await expect(page.locator('dialog')).toContainText('Based on PSG Book Cover Studio, © 全景印務');
  await shot(page, 'dialog-about');
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog')).toHaveCount(0);
});

test('journal master: properties, identity, logo, save and apply', async ({ page }) => {
  await start(page);
  await createProject(page, { sample: true });
  const titleHeight = () => region(page, 'title').evaluate((e) => Number(e.getAttribute('height')));
  const before = await titleHeight();
  await page.getByLabel('Title size').fill('32');
  await expect.poll(titleHeight).toBeGreaterThan(before + 5);
  await settled(page);
  const large = await titleHeight();
  // Out of range: not applied while typing, settled to the limit when leaving the field.
  await page.getByLabel('Title size').fill('400');
  await page.getByLabel('Title size').blur();
  await expect(page.getByLabel('Title size')).toHaveValue('40');
  await page.getByLabel('Title size').fill('32');
  await page.getByRole('button', { name: /^Text font:/ }).click();
  await page.locator('.font-choice', { hasText: 'EB Garamond' }).click();
  await expect(page.getByRole('button', { name: 'Text font: EB Garamond' })).toBeVisible();
  await page.getByLabel('Accent colour', { exact: true }).fill('#803000');

  await page.locator('#tab-master').click();
  await page.getByLabel('Journal title').fill('Journal of Sample Studies');
  await page.getByLabel('ISSN', { exact: true }).fill('1234-5678');
  await expect(page.getByText('The check digit of this ISSN is wrong.')).toBeVisible();
  await page.getByLabel('ISSN', { exact: true }).fill('1234-5679');
  await expect(page.getByText('The check digit of this ISSN is wrong.')).toHaveCount(0);
  await chooseFile(page, () => page.getByRole('button', { name: 'Choose image…' }).first().click(), { name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('<svg/>') });
  await expect(page.getByRole('alert')).toContainText('not a PNG, JPEG or WebP');
  await chooseFile(page, () => page.getByRole('button', { name: 'Choose image…' }).first().click(), await sampleLogo(page));
  await expect.poll(() => pictures(page)).toBe(1);
  await page.getByLabel('Name', { exact: true }).fill('House style');
  await page.getByRole('button', { name: 'Save as a new master' }).click();
  await expect(page.locator('.notice')).toContainText('Saved the master “House style”');
  await settled(page);
  await shot(page, 'master-panel');

  // A built-in master changes the design and keeps the journal; the saved one brings the design back.
  await page.getByRole('button', { name: 'Apply: A02 Modern Double Column' }).click();
  await expect.poll(titleHeight).toBeLessThan(large - 2);
  await settled(page);
  expect(await pageText(page)).toContain('Journal of Sample Studies');
  await expect.poll(() => pictures(page)).toBe(1);
  await page.getByRole('button', { name: 'Apply: House style' }).click();
  await expect.poll(titleHeight).toBeGreaterThan(large - 2);

  // It is offered to new projects as a design: the journal belongs to the article, or to a journal profile.
  await page.getByRole('menuitem', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'New project…' }).click();
  await page.locator('dialog select').nth(1).selectOption({ label: 'House style' });
  await shot(page, 'dialog-new');
  await page.locator('dialog .btn-primary').click();
  await settled(page);
  expect(await pageText(page)).not.toContain('Journal of Sample Studies');
  await page.locator('#tab-layout').click();
  await expect(page.getByLabel('Title size')).toHaveValue('32');
  await page.keyboard.press('Control+o');
  await shot(page, 'dialog-open');
});

test('mixed scripts load the right fonts', async ({ page }) => {
  await start(page);
  await createProject(page);
  await outline(page, 'Body text').click();
  await page.locator('.body-text').click();
  await page.keyboard.insertText('English 中文排版 繁體學術 한국어 조판 Ελληνικά Кириллица “quotes” 𠮷 ᚠ');
  await settled(page);
  // The rune is in none of the bundled fonts, and the app says so instead of printing a box silently.
  await page.locator('.status-checks.is-error').click();
  const finding = page.locator('.finding.is-error', { hasText: 'No available font' });
  await expect(finding).toContainText('ᚠ U+16A0');
  await expect(finding).not.toContainText('中');
  await shot(page, 'mixed-scripts');
});

test('a narrow window keeps the pages usable', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 800 });
  await start(page);
  await createProject(page, { sample: true });
  await page.locator('.toolbar .tool').last().click();
  await shot(page, 'narrow-window');
  await page.locator('.toolbar .tool').nth(-2).click();
  await expect(page.locator('.page').first()).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(700);
});
