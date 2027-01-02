import { expect, test as base, type Page } from '@playwright/test';

/** Pages of which Playwright is taking a picture. */
const shooting = new WeakSet<Page>();

/** Every test fails if the app logs an error or contacts anything but its own server. */
export const test = base.extend<{ requests: { method: string; url: string; body: string | null }[] }>({
  requests: [
    async ({ context, baseURL }, use) => {
      const requests: { method: string; url: string; body: string | null }[] = [];
      const errors: string[] = [];
      const watch = (page: Page) => {
        page.on('console', (m) => m.type() === 'error' && !shooting.has(page) && errors.push(`${m.text()} (${m.location().url}:${m.location().lineNumber})`));
        page.on('pageerror', (e) => errors.push(e.message));
      };
      context.on('page', watch);
      context.on('request', (r) => requests.push({ method: r.method(), url: r.url(), body: r.postData() }));
      await use(requests);
      expect(errors).toEqual([]);
      expect(requests.filter((r) => !r.url.startsWith(`${baseURL}/`) && !r.url.startsWith(`blob:${baseURL}/`))).toEqual([]);
      expect(requests.filter((r) => r.method !== 'GET' || r.body)).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export const LANGUAGES = { en: 'English', 'zh-Hans': '简体中文', 'zh-Hant': '繁體中文', ko: '한국어' } as const;
export type Language = keyof typeof LANGUAGES;

export async function start(page: Page, options: { locale?: Language; theme?: 'light' | 'dark' | 'system' } = {}) {
  const { locale = 'en', theme = 'light' } = options;
  await page.addInitScript(
    ([l, th]) => {
      if (localStorage.getItem('psgsts.locale')) return;
      localStorage.setItem('psgsts.locale', l!);
      localStorage.setItem('psgsts.theme', th!);
    },
    [locale, theme],
  );
  await page.goto('/');
  await expect(page.locator('.start')).toBeVisible();
}

/** Uses positions and classes rather than names, so it works in every interface language. */
export async function createProject(page: Page, options: { name?: string; article?: Language; sample?: boolean } = {}) {
  await page.locator('.start .btn-primary').click();
  const dialog = page.locator('dialog');
  if (options.name) await dialog.locator('input[type=text]').fill(options.name);
  if (options.article) await dialog.locator('select').first().selectOption(options.article);
  if (options.sample) await dialog.locator('input[type=checkbox]').check();
  await dialog.locator('.btn-primary').click();
  await expect(dialog).toHaveCount(0);
  await settled(page);
}

/** Waits until the pages reflect the last edit and everything is stored. */
export async function settled(page: Page) {
  // The first pages wait for the typesetting engine, which a busy machine takes a while to load.
  await expect(page.locator('.page-image').first()).toBeAttached({ timeout: 30_000 });
  // Long enough for the last key to reach the project; the preview says when its pages have caught up.
  await page.waitForTimeout(250);
  await expect(page.locator('.pages-scroll[aria-busy="false"]')).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expect(page.locator('.page-image[data-current="false"]')).toHaveCount(0);
  await expect(page.locator('.save-state.is-saved')).toHaveCount(1);
}

export const pageText = async (page: Page) => (await page.locator('.page-text').allTextContents()).join('\n');
/** How many of the drawn pages show the sample picture, found by its colour. */
export const pictures = (page: Page) =>
  page.locator('.page-image').evaluateAll(
    (all) =>
      all.filter((img) => {
        const canvas = new OffscreenCanvas(600, 850);
        const c = canvas.getContext('2d')!;
        c.drawImage(img as HTMLImageElement, 0, 0, 600, 850);
        const { data } = c.getImageData(0, 0, 600, 850);
        let found = 0;
        for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i]! - 0) < 12 && Math.abs(data[i + 1]! - 160) < 12 && Math.abs(data[i + 2]! - 112) < 12) found += 1;
        return found > 50;
      }).length,
  );
/** Where a part of the article stands on the page. */
export const region = (page: Page, part: string) => page.locator(`.page-region[data-part="${part}"]`).first();
export const outline = (page: Page, name: string) => page.locator('.outline-item', { hasText: name }).first();
/** Playwright adds a style sheet of its own for a picture, which WebKit reports as refused under the app's policy. */
export async function shot(page: Page, name: string) {
  const browser = page.context().browser()!.browserType().name();
  if (browser === 'webkit') shooting.add(page);
  await page.screenshot({ path: `test-results/shots/${browser === 'chromium' ? '' : `${browser}/`}${name}.png`, animations: 'disabled' });
  if (browser !== 'webkit') return;
  await page.waitForTimeout(100);
  shooting.delete(page);
}
/** Playwright's WebKit calls itself a Mac, where the app listens to Command instead of Control. */
/** Chooses a master in the library and applies it to the open article. */
export async function useMaster(page: Page, name: string) {
  await page.locator('#tab-master').click();
  await page.locator('.properties .btn-primary').first().click();
  const dialog = page.locator('dialog');
  await dialog.locator('.library-card', { hasText: name }).click();
  await dialog.locator('.library-detail .btn-primary').click();
  await expect(dialog).toHaveCount(0);
}

export const mod = async (page: Page) => ((await page.evaluate(() => /Mac/.test(navigator.userAgent))) ? 'Meta' : 'Control');

export async function exportFile(page: Page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+Shift+S')]);
  return { path: await download.path(), name: download.suggestedFilename() };
}

/** Rich text fields have no value to fill: this replaces what such a field holds, as a user would. */
export async function write(page: Page, label: string, text: string) {
  await page.getByRole('textbox', { name: label, exact: true }).first().click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(text);
}
export const field = (page: Page, label: string) => page.getByRole('textbox', { name: label, exact: true }).first();

/** A small picture drawn in the page, as a file to choose. */
export async function sampleLogo(page: Page) {
  const bytes = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(240, 80);
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#00a070';
    c.fillRect(0, 0, 80, 80);
    c.fillRect(100, 30, 140, 20);
    return [...new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer())];
  });
  return { name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(bytes) };
}

/** The app opens a file picker from script; this answers it. */
export async function chooseFile(page: Page, open: () => Promise<unknown>, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), open()]);
  await chooser.setFiles(file);
}
