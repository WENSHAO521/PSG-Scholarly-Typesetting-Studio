import type { Page } from '@playwright/test';
import { chooseFile, createProject, expect, LANGUAGES, mod, pageText, pictures, region, sampleLogo, settled, shot, start, test, useMaster, type Language } from './app';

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
  await board(page, 'PSG-T10 Engineering & Mathematics');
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
  await dialog.getByLabel('Default master').selectOption({ label: 'PSG-T09 Medical Research' });
  await dialog.getByRole('button', { name: 'Add a section' }).click();
  await dialog.getByLabel('Name of the section').fill('Books');
  await shot(page, 'journals');
  await dialog.getByRole('button', { name: 'Save and use for this article' }).click();
  await expect(dialog).toHaveCount(0);
  await settled(page);
  await expect(page.locator('.master-now')).toContainText('PSG-T09 Medical Research');
  expect(await pageText(page)).toContain('Journal of Invented Studies');
  await expect.poll(() => pictures(page)).toBe(1);
  await shot(page, 'journal-applied');

  // Another master keeps the journal; undo brings the former one back.
  await useMaster(page, 'PSG-T14 Editorial & Commentary');
  await settled(page);
  expect(await pageText(page)).toContain('Journal of Invented Studies');
  await expect.poll(() => pictures(page)).toBe(1);
  await page.keyboard.press(`${await mod(page)}+z`);
  await expect(page.locator('.master-now')).toContainText('PSG-T09 Medical Research');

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
  await expect(page.locator('.master-now')).toContainText('PSG-T09 Medical Research');
  await expect(page.getByLabel('Journal title')).toHaveValue('Journal of Invented Studies');
});

test('a master travels to another browser as a file', async ({ page, browser, baseURL }) => {
  await start(page);
  await page.getByRole('menuitem', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Design masters…' }).click();
  await drawn(page);
  await board(page, 'PSG-T18 Multilingual Academic');
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.locator('.notice')).toContainText('PSG-T18 Multilingual Academic copy');
  await chooseFile(page, () => page.getByRole('group', { name: 'Logo of the master' }).getByRole('button', { name: 'Choose image…' }).click(), await sampleLogo(page));
  await page.getByRole('button', { name: 'Save master' }).click();
  await expect(page.getByRole('button', { name: 'Export file' })).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export file' }).click()]);
  expect(download.suggestedFilename()).toBe('PSG-T18 Multilingual Academic copy.psgmst');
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
  await expect(other.locator('.designer')).toContainText('PSG-T18 Multilingual Academic copy 2');
  await chooseFile(other, () => other.locator('.designer').getByRole('button', { name: 'Import a master…' }).click(), { name: 'notes.psgmst', mimeType: 'application/zip', buffer: Buffer.from('not a master') });
  await expect(other.getByRole('alertdialog').or(other.locator('dialog'))).toContainText('is not a master file');
  await other.context().close();
});

test('the library finds, shows and applies masters with pages from the engine', async ({ page }) => {
  await start(page);
  await createProject(page, { name: 'Shelf', sample: true });
  const text = (await pageText(page)).replace(/\s+/g, '');
  const before = text.length;
  await page.locator('#tab-master').click();
  await page.getByRole('button', { name: 'Master library…' }).click();
  const dialog = page.locator('dialog');
  const cards = dialog.locator('.library-card');
  await expect(cards).toHaveCount(30);
  await expect(dialog.locator('.library-pages img')).toHaveCount(3, { timeout: 30_000 });
  await expect.poll(() => dialog.locator('.library-cover img').count(), { timeout: 30_000 }).toBeGreaterThan(5);
  // The pictures are drawings of the engine, with nothing missing in them.
  expect(await dialog.locator('.library-cover img').first().evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth > 0))).toBe(true);
  await page.waitForTimeout(1500);
  await shot(page, 'library');

  // Filters work together, and say so when nothing is left.
  await dialog.getByLabel('Subject').selectOption({ label: 'Law' });
  await dialog.getByLabel('Layout').selectOption({ label: 'Book-sized page' });
  await expect(cards).toContainText(['PSG-T08', 'PSG-T11']);
  await dialog.getByLabel('Article type').selectOption({ label: 'Book review' });
  await expect(cards).toHaveCount(0);
  await expect(dialog.getByRole('status').first()).toContainText('No master fits');
  for (const label of ['Subject', 'Layout', 'Article type']) await dialog.getByLabel(label, { exact: true }).selectOption({ label: 'Any' });
  await dialog.getByRole('searchbox').fill('margin of the first page');
  await expect(cards).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Favourite: PSG-T07 Open Access Sidebar' }).click();
  await dialog.getByRole('searchbox').fill('');
  await dialog.getByLabel('Show', { exact: true }).selectOption({ label: 'Favourites' });
  await expect(cards).toHaveCount(1);

  // The open article, as it would come out, while the pages behind stay as they are.
  await dialog.getByLabel('Show with').selectOption({ label: 'Open article' });
  await expect(dialog.getByText('Set by the typesetting engine: 2 of 2 pages.')).toBeVisible({ timeout: 30_000 });
  await shot(page, 'library-article');
  await dialog.getByRole('button', { name: 'Apply to the article' }).click();
  await expect(dialog).toHaveCount(0);
  await settled(page);
  await expect(page.locator('.master-now')).toContainText('PSG-T07');
  await shot(page, 'library-applied');
  expect(Math.abs((await pageText(page)).replace(/\s+/g, '').length - before)).toBeLessThan(900);
  await page.getByRole('button', { name: 'Apply: PSG-T01 Classical Academic' }).click();
  await settled(page);
  expect((await pageText(page)).replace(/\s+/g, '')).toBe(text);

  // Marks and the list of masters used last outlive the page.
  await page.reload();
  await settled(page);
  await page.locator('#tab-master').click();
  await expect(page.locator('.master-list').first()).toContainText('PSG-T07');
  await page.getByRole('button', { name: 'Master library…' }).click();
  await dialog.locator('.library-card', { hasText: 'PSG-T12' }).click();
  await dialog.getByRole('button', { name: 'Duplicate and edit' }).click();
  await drawn(page);
  await expect(page.locator('.designer h3').first()).toContainText('PSG-T12 Arts & Cultural Studies copy');
});

test('a rebuilt layout tells its source and becomes the master of a journal', async ({ page }) => {
  await start(page);
  await createProject(page, { name: 'Rebuilt', sample: true });
  await page.locator('#tab-master').click();
  await page.getByRole('button', { name: 'Journals…' }).click();
  const dialog = page.locator('dialog');
  await dialog.getByRole('button', { name: 'New journal' }).click();
  await dialog.getByLabel('Journal title').fill('Journal of Invented Studies');
  await dialog.getByRole('button', { name: 'Save and use for this article' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Master library…' }).click();
  await dialog.getByLabel('Show', { exact: true }).selectOption({ label: 'Rebuilt journal layouts' });
  await expect(dialog.locator('.library-card')).toHaveCount(12);
  await dialog.locator('.library-card', { hasText: 'PSG-R03' }).click();
  await expect(dialog.locator('.library-source')).toContainText('It is not an official template');
  await expect(dialog.getByRole('row', { name: 'Column width 59.4 mm 59.4 mm' })).toBeVisible();
  await expect(dialog.locator('.library-pages img').first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  await shot(page, 'library-rebuilt');
  await dialog.locator('.library-source').scrollIntoViewIfNeeded();
  await shot(page, 'library-source');
  await dialog.getByRole('button', { name: 'Make and assign' }).click();
  await expect(page.locator('.notice')).toContainText('now uses its own master');
  await dialog.getByRole('button', { name: 'Apply to the article' }).click();
  await settled(page);
  // The name of the journal it was measured on stays in the library.
  expect(await pageText(page)).not.toContain('American Association');
  expect(await pageText(page)).toContain('Panorama Scholarly Group Limited');
  await shot(page, 'rebuilt-applied');
});

for (const locale of Object.keys(LANGUAGES) as Language[]) {
  test(`the library in ${locale}`, async ({ page }) => {
    await start(page, { locale, theme: locale === 'zh-Hant' || locale === 'ko' ? 'dark' : 'light' });
    await createProject(page, { article: locale, sample: true });
    await page.locator('#tab-master').click();
    await page.locator('.properties .btn-primary').first().click();
    const dialog = page.locator('dialog');
    await expect(dialog.locator('.library-pages img').first()).toBeVisible({ timeout: 45_000 });
    await expect.poll(() => dialog.locator('.library-cover img').count(), { timeout: 45_000 }).toBeGreaterThan(7);
    await shot(page, `library-${locale}`);
    const cut = await dialog.evaluate((d) =>
      [...d.querySelectorAll<HTMLElement>('button, label, h3, p, dd, dt, strong')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent?.slice(0, 60)),
    );
    expect(cut).toEqual([]);
    expect(await dialog.innerText()).not.toMatch(/\b(?:library|discipline|type|master)\.[a-z]/);
  });
}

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
