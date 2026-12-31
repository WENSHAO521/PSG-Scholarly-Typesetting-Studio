import type { Page } from '@playwright/test';
import { createProject, expect, LANGUAGES, outline, settled, shot, start, test, type Language } from './app';

/** Where the browser really drew each justified body line, in points from the left margin of the text area. */
async function drawnLines(page: Page) {
  return page.locator('.page-svg').evaluateAll((pages) =>
    pages.flatMap((svg) => {
      const scale = (svg as SVGSVGElement).getScreenCTM()!.a;
      const origin = svg.getBoundingClientRect().left;
      return [...svg.querySelectorAll('.page-line')].map((line) => {
        // Fractions and limits stand above each other; everything else must stand side by side.
        const stacked = line.querySelector('text[style*="Math"]') !== null;
        const parts = [...line.querySelectorAll('text')].map((text) => {
          const range = document.createRange();
          range.selectNodeContents(text);
          const box = range.getBoundingClientRect();
          const spacing = parseFloat(getComputedStyle(text).letterSpacing) || 0;
          return { y: text.getAttribute('y'), left: (box.left - origin) / scale, right: (box.right - origin) / scale - spacing };
        });
        return { text: line.textContent ?? '', left: Math.min(...parts.map((p) => p.left)), right: Math.max(...parts.map((p) => p.right)), overlap: Math.max(0, ...parts.slice(1).map((p, i) => (stacked && parts[i]!.y !== p.y ? 0 : parts[i]!.right - p.left))) };
      });
    }),
  );
}

for (const language of Object.keys(LANGUAGES) as Language[]) {
  test(`pages in ${language} are drawn exactly as laid out`, async ({ page }) => {
    await start(page, { locale: language });
    await createProject(page, { article: language, sample: true });
    await page.locator('.zoom select').selectOption('1');
    await settled(page);
    await expect(page.locator('.page')).not.toHaveCount(1);
    for (const id of await page.locator('.page').all()) await id.scrollIntoViewIfNeeded();
    await page.locator('.pages-scroll').evaluate((e) => (e.scrollTop = 0));
    await settled(page);

    const margin = (language === 'en' ? 25 : 27) * (72 / 25.4);
    const right = 595.276 - margin;
    const lines = await drawnLines(page);
    expect(lines.length).toBeGreaterThan(30);
    for (const line of lines) {
      expect(line.right, line.text).toBeLessThan(right + 0.75);
      expect(line.left, line.text).toBeGreaterThan(margin - 0.75);
      expect(line.overlap, line.text).toBeLessThan(0.75);
    }
    // Most body lines are justified, so many must end exactly at the margin.
    expect(lines.filter((l) => Math.abs(l.right - right) < 0.75).length).toBeGreaterThan(12);
    await expect(page.locator('.status-warning')).toHaveCount(0);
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
  await page.keyboard.press('Control+a');
  // Pastes the sample over itself thirty times, as an author would paste a long manuscript.
  await page.evaluate(() => {
    const editor = document.querySelector('.body-text')!;
    const data = new DataTransfer();
    data.setData('text/html', editor.innerHTML.repeat(30));
    editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await settled(page);
  const count = await page.locator('.page').count();
  expect(count).toBeGreaterThan(30);
  expect(await page.locator('.page-svg').count()).toBeLessThan(8);
  await page.locator('.pages-scroll').evaluate((e) => (e.scrollTop = e.scrollHeight));
  await expect(page.locator('.statusbar')).toContainText(`Page ${count} / ${count}`);
  await expect(page.locator('.page').last().locator('.page-svg')).toBeVisible();

  await page.keyboard.press('Control+End');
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
  await shot(page, 'long-article');
});

test('preview, outline and editor follow each other', async ({ page }) => {
  await start(page);
  await createProject(page, { sample: true });
  await page.locator('.page-line', { hasText: 'Keywords' }).click();
  await expect(outline(page, 'Keywords')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('.content textarea')).toHaveValue(/line length/);

  await outline(page, 'Conclusion').click();
  await expect(page.locator('.page-line', { hasText: 'Conclusion' })).toBeInViewport();
  await expect(page.locator('.body-text h2', { hasText: 'Conclusion' })).toBeInViewport();
  await expect(page.locator('.page-selection')).toHaveCount(1);
  await page.keyboard.press('Tab');

  await page.locator('.page-line', { hasText: 'Conclusion' }).click();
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
  await page.keyboard.press('Control+Alt+Equal');
  await expect.poll(width).toBeCloseTo(992.1, 0);
  await page.locator('.pages-scroll').hover();
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, 200);
  await page.keyboard.up('Control');
  await expect.poll(width).toBeLessThan(700);
});
