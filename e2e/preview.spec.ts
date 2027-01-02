import { readFileSync } from 'node:fs';
import { ownFont } from '../tests/own-font';
import { readPdf } from '../tests/poppler';
import { createProject, expect, LANGUAGES, mod, outline, pageText, region, settled, shot, start, test, type Language } from './app';

const squash = (text: string) => text.replace(/[\s\u00ad\u2010-]/g, '');

for (const language of Object.keys(LANGUAGES) as Language[]) {
  test(`pages in ${language} and their PDF file agree`, async ({ page }) => {
    await start(page, { locale: language });
    await createProject(page, { article: language, sample: true });
    await page.locator('.zoom select').selectOption('1');
    await settled(page);
    const count = await page.locator('.page').count();
    for (const sheet of await page.locator('.page').all()) await sheet.scrollIntoViewIfNeeded();
    await settled(page);
    const shown = await page.locator('.page-text').allTextContents();
    await expect(page.locator('.status-checks.is-error')).toHaveCount(0);

    await page.keyboard.press(`${await mod(page)}+Shift+e`);
    await expect(page.locator('dialog input[type=radio]').first()).toBeChecked();
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator('dialog .btn-primary').click()]);
    const path = `test-results/pdf/${language}.pdf`;
    await file.saveAs(path);
    const pdf = readPdf(readFileSync(path));
    expect(pdf.pages).toHaveLength(count);
    for (const font of pdf.fonts) expect(font).toMatchObject({ embedded: true, subset: true, unicode: true });
    // The same characters on the same pages, whatever order a PDF reader puts them in.
    if (shown.length === count) shown.forEach((text, i) => expect([...squash(pdf.pages[i]!)].sort().join('')).toBe([...squash(text)].sort().join('')));
    await expect(page.locator('dialog')).toHaveCount(0);

    await page.locator('.pages-scroll').evaluate((e) => (e.scrollTop = 0));
    await page.locator('.zoom select').selectOption('1.5');
    await settled(page);
    await shot(page, `page-${language}`);
  });
}

test('a long article flows over many pages and stays responsive', async ({ page }) => {
  await start(page);
  await createProject(page, { sample: true });
  await outline(page, 'Body text').click();
  await page.locator('.body-text').click();
  // Real copying and pasting, which every browser treats in its own way.
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ArrowRight');
  for (let i = 0; i < 30; i += 1) await page.keyboard.press('ControlOrMeta+v');
  await settled(page);
  const count = await page.locator('.page').count();
  expect(count).toBeGreaterThan(30);
  expect(await page.locator('.page-image').count()).toBeLessThan(8);
  await page.locator('.pages-scroll').evaluate((e) => (e.scrollTop = e.scrollHeight));
  await expect(page.getByLabel('Go to page')).toHaveValue(String(count));
  await expect(page.locator('.page').last().locator('.page-image')).toBeVisible();

  const took = await page.evaluate(async () => {
    const longest: number[] = [];
    new PerformanceObserver((list) => longest.push(...list.getEntries().map((e) => e.duration))).observe({ type: 'longtask' });
    for (let i = 0; i < 20; i++) {
      document.execCommand('insertText', false, 'x');
      await new Promise((r) => setTimeout(r, 40));
    }
    await new Promise((r) => setTimeout(r, 500));
    return Math.max(0, ...longest);
  });
  console.log(`${count} pages: longest task while typing ${Math.round(took)} ms`);
  expect(took).toBeLessThan(400);
  await settled(page);
  const timed = async (what: string, act: () => Promise<unknown>) => {
    const from = Date.now();
    await act();
    await settled(page);
    console.log(`${count} pages: ${what} took ${Date.now() - from} ms, waiting included`);
  };
  await timed('new pages after one letter', () => page.keyboard.type('y'));
  await timed('opening the project again', () => page.reload());
  await shot(page, 'long-article');
});

test('preview, outline and editor follow each other', async ({ page }) => {
  await start(page);
  await createProject(page, { sample: true });
  await region(page, 'keywords').click();
  await expect(outline(page, 'Keywords')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('.content textarea')).toHaveValue(/line length/);

  await outline(page, 'Conclusion').click();
  await expect(page.locator('.body-text h2', { hasText: 'Conclusion' })).toBeInViewport();
  await expect(page.locator('.page-selection')).toBeInViewport();
  const conclusion = await page.locator('.page-selection + .page-region').getAttribute('data-part');
  await outline(page, 'Keywords').click();
  await page.locator('.pages-scroll').evaluate((e) => e.scrollTo(0, e.scrollHeight));
  await region(page, conclusion!).click();
  await expect(outline(page, 'Conclusion')).toHaveAttribute('aria-current', 'true');
});

test('zoom modes and keys', async ({ page }) => {
  await start(page);
  await createProject(page, { sample: true });
  const width = () => page.locator('.page').first().evaluate((e) => e.getBoundingClientRect().width);
  await page.locator('.zoom select').selectOption('page');
  await expect.poll(async () => (await page.locator('.page').first().boundingBox())!.height).toBeLessThan(810);
  await page.locator('.zoom select').selectOption('1');
  await expect.poll(width).toBeCloseTo(793.7, 0);
  await page.keyboard.press(`${await mod(page)}+Alt+Equal`);
  await expect.poll(width).toBeCloseTo(992.1, 0);
  await page.locator('.pages-scroll').hover();
  await page.keyboard.down(`${await mod(page)}`);
  await page.mouse.wheel(0, 200);
  await page.keyboard.up(`${await mod(page)}`);
  await expect.poll(width).toBeLessThan(700);
});

test('two-column pages, spreads, thumbnails, guides and page numbers', async ({ page }) => {
  await start(page);
  await createProject(page, { sample: true });
  await page.locator('#tab-master').click();
  await page.getByRole('button', { name: 'Apply: A04 Medical and Life Sciences' }).click();
  await settled(page);
  const width = async (part: string) => Number(await region(page, part).getAttribute('width'));
  expect(await width('abstract')).toBeGreaterThan(400);
  const body = page.locator('.page-region[data-part^="block:"]').first();
  expect(Number(await body.getAttribute('width'))).toBeLessThan(260);
  await shot(page, 'two-columns');

  await page.getByRole('menuitem', { name: 'View' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Two pages' }).click();
  await page.getByRole('menuitem', { name: 'View' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Page thumbnails' }).click();
  await page.getByRole('menuitem', { name: 'View' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Margins and columns' }).click();
  await expect(page.locator('.page-guides rect').first()).toBeAttached();
  await expect(page.locator('.thumbnail img').first()).toBeVisible();
  await settled(page);
  await shot(page, 'spread');
  await page.locator('.thumbnail').last().click();
  await expect(page.locator('.thumbnail').last()).toHaveAttribute('aria-current', 'page');
  await page.getByLabel('Go to page').fill('1');
  await page.keyboard.press('Enter');
  await expect(page.locator('.thumbnail').first()).toHaveAttribute('aria-current', 'page');
});

test('breaks and widths of single parts', async ({ page }) => {
  await start(page);
  await createProject(page, { sample: true });
  await outline(page, 'Setting the line').click();
  const heading = (await page.locator('.page-selection + .page-region').getAttribute('data-part'))!;
  const top = async () => Number(await region(page, heading).getAttribute('y'));
  const before = await top();
  expect(before).toBeGreaterThan(150);
  await page.locator('#tab-layout').click();
  await page.getByLabel('Break before it').selectOption('page');
  await expect.poll(top).toBeLessThan(120);
  await settled(page);
  await shot(page, 'selected-part');
  await page.keyboard.press(`${await mod(page)}+z`);
  await expect.poll(top).toBeCloseTo(before, 0);
});

test('an article with errors gives a proof but no final file', async ({ page }) => {
  await start(page);
  await createProject(page);
  await outline(page, 'Body text').click();
  await page.locator('.body-text').click();
  await page.keyboard.insertText('Text without a title.');
  await settled(page);
  await page.locator('.status-checks.is-error').click();
  await expect(page.locator('.check-verdict')).toContainText('Not ready for publication');
  await expect(page.locator('.finding.is-error')).toContainText('no title');
  await shot(page, 'checks');
  await page.keyboard.press(`${await mod(page)}+Shift+e`);
  await expect(page.getByLabel(/^Proof/)).toBeChecked();
  await page.getByLabel(/^Final file/).check();
  await expect(page.locator('dialog .btn-primary')).toBeDisabled();
  await shot(page, 'dialog-pdf');
  await page.getByLabel(/^Proof/).check();
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('dialog .btn-primary').click()]);
  expect(file.suggestedFilename()).toMatch(/-proof\.pdf$/);
  const { text } = readPdf(readFileSync(await file.path()));
  expect(text).toContain('Text without a title.');
  expect(squash(text)).toContain('PROOF');
  await page.locator('.finding.is-error button', { hasText: 'no title' }).click();
  await expect(outline(page, 'Title')).toHaveAttribute('aria-current', 'true');
});

test('a font file added here is used for pages and stays after a restart', async ({ page }) => {
  await start(page);
  await createProject(page, { sample: true });
  const before = await pageText(page);
  await page.getByRole('button', { name: /^Text font:/ }).click();
  await expect(page.locator('.font-list li')).toHaveCount(3);
  for (const sample of await page.locator('.font-sample').all()) await expect(sample).toHaveCSS('font-family', /sample/);
  await shot(page, 'dialog-fonts');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Add a font file…' }).click()]);
  await chooser.setFiles({ name: 'test.ttf', mimeType: 'font/ttf', buffer: Buffer.from(ownFont('EBGaramond', 'Garamond', 'Testfont', 0)) });
  await page.getByRole('button', { name: /EB Testfont/ }).first().click();
  await settled(page);
  await page.reload();
  await settled(page);
  await expect(page.locator('.status-checks.is-error')).toHaveCount(0);
  expect(squash(await pageText(page)).slice(0, 60)).toBe(squash(before).slice(0, 60));
  await shot(page, 'added-font');
});
