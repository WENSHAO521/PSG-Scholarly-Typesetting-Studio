import type { Page } from '@playwright/test';
import { chooseFile, createProject, expect, LANGUAGES, mod, pageText, pictures, region, sampleLogo, settled, shot, start, test, type Language } from './app';

/** The drawing board shows a page of its own; an article may not even be open. */
async function drawn(page: Page) {
  await expect(page.locator('.page-image').first()).toBeAttached({ timeout: 30_000 });
  await page.waitForTimeout(250);
  await expect(page.locator('.pages-scroll[aria-busy="false"]')).toHaveCount(1);
  await expect(page.locator('.page-image[data-current="false"]')).toHaveCount(0);
}
const openDesigner = async (page: Page) => {
  await page.locator('#tab-master').click();
  await page.getByRole('button', { name: 'Design masters…' }).click();
  await expect(page.locator('.designer')).toBeVisible();
  await drawn(page);
};
const board = (page: Page, name: string) => page.locator('.designer').getByRole('button', { name }).click();
const openGroup = (page: Page, id: string) => page.locator(`details[data-group="${id}"]`).evaluate((e) => void ((e as HTMLDetailsElement).open = true));

test('a master is designed on the pages, saved as versions, and applied without touching the article', async ({ page }) => {
  await start(page);
  await createProject(page, { name: 'Designed', sample: true });
  const words = (await pageText(page)).replace(/\s+/g, '').length;
  await openDesigner(page);
  await board(page, 'A05 Science and Engineering');
  await drawn(page);
  expect(await page.locator('.design-margin').count()).toBeGreaterThanOrEqual(4);

  // Margins are dragged, and the field follows.
  const top = page.locator('[data-margin="left"]').first();
  const box = (await top.boundingBox())!;
  const scale = (await page.locator('.page').first().boundingBox())!.width / 210;
  await page.mouse.move(box.x + box.width / 2, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 10 * scale, box.y + 300, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Number(await page.getByLabel('Left', { exact: true }).first().inputValue())).toBeCloseTo(34, 0);
  await drawn(page);

  // A fixed element is added, written, put in place by number, and moved by key.
  await openGroup(page, 'fixed');
  await page.locator('details[data-group="fixed"]').getByRole('button', { name: 'Text', exact: true }).click();
  const form = page.locator('.fixed-form');
  await form.getByLabel('Content').selectOption('text');
  await form.getByLabel('Own wording').fill('Sample edition');
  await form.getByLabel('From the top').fill('282');
  await form.getByLabel('From the left').fill('100');
  await form.getByLabel('From the left').blur();
  await expect.poll(() => pageText(page)).toContain('Sample edition');
  const element = page.locator('[data-fixed]').first();
  await element.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect(form.getByLabel('From the left')).toHaveValue('105');
  await page.keyboard.press(`${await mod(page)}+z`);
  await expect(form.getByLabel('From the left')).toHaveValue('100');
  await drawn(page);
  await shot(page, 'designer');

  // A built-in master stays as it is: saving makes one of one's own.
  await page.getByRole('button', { name: 'Save as my own' }).click();
  await expect(page.locator('.notice')).toContainText('version 1');
  await page.locator('.designer').getByLabel('Name', { exact: true }).fill('House style');
  await page.getByRole('button', { name: 'Save master' }).click();
  await expect(page.locator('.notice')).toContainText('Saved “House style”, version 2');
  await page.getByRole('button', { name: 'Apply to the article' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await settled(page);
  expect(await pageText(page)).toContain('Sample edition');
  expect(Math.abs((await pageText(page)).replace(/\s+/g, '').length - words)).toBeLessThan(900);
  await expect(page.locator('.master-now')).toContainText('House style');

  // A newer version waits until it is asked for.
  await openDesigner(page);
  await openGroup(page, 'fixed');
  await page.locator('.fixed-list button').first().click();
  await page.locator('.fixed-form').getByLabel('Own wording').fill('Second edition');
  await page.getByRole('button', { name: 'Save master' }).click();
  await expect(page.locator('.notice')).toContainText('version 3');
  await page.getByRole('button', { name: 'Back' }).click();
  await settled(page);
  expect(await pageText(page)).toContain('Sample edition');
  await page.reload();
  await settled(page);
  expect(await pageText(page)).toContain('Sample edition');
  await page.locator('#tab-master').click();
  await page.getByRole('button', { name: 'Take over the new version' }).click();
  await expect.poll(() => pageText(page)).toContain('Second edition');
  await settled(page);

  // An earlier version comes back as the newest.
  await openDesigner(page);
  await page.getByRole('button', { name: 'Versions', exact: true }).click();
  await shot(page, 'designer-versions');
  await page.getByRole('button', { name: 'Restore: Version 2' }).click();
  await expect(page.locator('dialog')).toHaveCount(0);
  await expect.poll(() => pageText(page)).toContain('Sample edition');
});

test('a journal decides master, colour and rules for its sections', async ({ page }) => {
  await start(page);
  await createProject(page, { sample: true });
  await page.locator('#tab-master').click();
  await page.getByRole('button', { name: 'Journals…' }).click();
  const dialog = page.locator('dialog');
  await dialog.getByRole('button', { name: 'New journal' }).click();
  await dialog.getByLabel('Journal title').fill('Journal of Invented Studies');
  await dialog.getByLabel('ISSN', { exact: true }).fill('1234-5678');
  await expect(dialog.getByText('The check digit of this ISSN is wrong.')).toBeVisible();
  await dialog.getByLabel('ISSN', { exact: true }).fill('');
  await chooseFile(page, () => dialog.getByRole('button', { name: 'Choose image…' }).first().click(), await sampleLogo(page));
  for (const group of await dialog.locator('details').all()) await group.evaluate((e) => void ((e as HTMLDetailsElement).open = true));
  await dialog.getByLabel('Default master').selectOption({ label: 'A04 Medical and Life Sciences' });
  await dialog.getByRole('button', { name: 'Add a section' }).click();
  await dialog.getByLabel('Name of the section').fill('Books');
  await shot(page, 'journals');
  await dialog.getByRole('button', { name: 'Save and use for this article' }).click();
  await expect(dialog).toHaveCount(0);
  await settled(page);
  await expect(page.locator('.master-now')).toContainText('A04 Medical and Life Sciences');
  expect(await pageText(page)).toContain('Journal of Invented Studies');
  await expect.poll(() => pictures(page)).toBe(1);
  await shot(page, 'journal-applied');

  // Another master keeps the journal; undo brings the former one back.
  await page.getByRole('button', { name: 'Apply: A06 Editorial and Commentary' }).click();
  await settled(page);
  expect(await pageText(page)).toContain('Journal of Invented Studies');
  await expect.poll(() => pictures(page)).toBe(1);
  await page.keyboard.press(`${await mod(page)}+z`);
  await expect(page.locator('.master-now')).toContainText('A04 Medical and Life Sciences');

  // New articles start with the journal.
  await settled(page);
  await page.getByRole('menuitem', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Close project' }).click();
  await page.locator('.start .btn-primary').click();
  await dialog.getByLabel('Journal', { exact: true }).selectOption({ label: 'Journal of Invented Studies' });
  await shot(page, 'new-with-journal');
  await dialog.locator('.btn-primary').click();
  await settled(page);
  await page.locator('#tab-master').click();
  await expect(page.locator('.master-now')).toContainText('A04 Medical and Life Sciences');
  await expect(page.getByLabel('Journal title')).toHaveValue('Journal of Invented Studies');
});

test('a master travels to another browser as a file', async ({ page, browser, baseURL }) => {
  await start(page);
  await page.getByRole('menuitem', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Design masters…' }).click();
  await drawn(page);
  await board(page, 'A09 Multilingual Article');
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.locator('.notice')).toContainText('A09 Multilingual Article copy');
  await chooseFile(page, () => page.getByRole('group', { name: 'Logo of the master' }).getByRole('button', { name: 'Choose image…' }).click(), await sampleLogo(page));
  await page.getByRole('button', { name: 'Save master' }).click();
  await expect(page.getByRole('button', { name: 'Export file' })).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export file' }).click()]);
  expect(download.suggestedFilename()).toBe('A09 Multilingual Article copy.psgmst');
  const path = await download.path();

  const other = await (await browser.newContext({ ...(baseURL ? { baseURL } : {}) })).newPage();
  await start(other);
  await other.getByRole('menuitem', { name: 'File' }).click();
  await chooseFile(other, () => other.getByRole('menuitem', { name: 'Import a master…' }).click(), path);
  await expect(other.locator('.notice')).toContainText('Imported the master');
  await drawn(other);
  await expect.poll(() => pictures(other)).toBe(1);
  // The same file again: both are kept, or it becomes the newest version.
  await chooseFile(other, () => other.locator('.designer').getByRole('button', { name: 'Import a master…' }).click(), path);
  await expect(other.locator('dialog')).toContainText('already has the master');
  await shot(other, 'import-master');
  await other.locator('dialog .btn-primary').click();
  await expect(other.locator('.designer')).toContainText('A09 Multilingual Article copy 2');
  await chooseFile(other, () => other.locator('.designer').getByRole('button', { name: 'Import a master…' }).click(), { name: 'notes.psgmst', mimeType: 'application/zip', buffer: Buffer.from('not a master') });
  await expect(other.getByRole('alertdialog').or(other.locator('dialog'))).toContainText('is not a master file');
  await other.context().close();
});

for (const locale of Object.keys(LANGUAGES) as Language[]) {
  test(`the drawing board in ${locale}: light and dark`, async ({ page }) => {
    await start(page, { locale, theme: locale === 'en' || locale === 'ko' ? 'dark' : 'light' });
    await createProject(page, { article: locale, sample: true });
    await page.locator('#tab-master').click();
    await page.locator('.properties .btn', { hasText: { en: 'Design masters', 'zh-Hans': '母版设计', 'zh-Hant': '母版設計', ko: '마스터 디자인' }[locale] }).click();
    await drawn(page);
    for (const group of await page.locator('.properties details').all()) await group.evaluate((e) => void ((e as HTMLDetailsElement).open = true));
    await page.locator('.properties').evaluate((e) => (e.querySelector('.panel-scroll') ?? e).scrollTo(0, 900));
    await shot(page, `designer-${locale}`);
    // Nothing is cut off, and no label is missing its translation.
    const cut = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.designer *, .properties *')]
        .filter((e) => e.offsetParent && /^(BUTTON|LABEL|H2|H3|P|SUMMARY)$/.test(e.tagName) && !e.matches('.outline-item, .outline-item *') && (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline'))
        .map((e) => e.textContent?.slice(0, 60)),
    );
    expect(cut).toEqual([]);
    expect(await page.locator('.designer, .properties').allInnerTexts()).not.toContainEqual(expect.stringMatching(/\b(?:style|designer|fixed|journal|running)\.[a-z]/));
    expect(await region(page, 'title').count()).toBe(1);
  });
}
