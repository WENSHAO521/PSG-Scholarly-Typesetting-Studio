import type { Page } from '@playwright/test';
import { blockSourceText } from '../src/docx/manuscript';
import { readDocx } from '../src/docx/read';
import { p, writeDocx } from '../tests/docx-writer';
import * as manuscripts from '../tests/manuscripts';
import { chooseFile, createProject, expect, exportFile, field, outline, settled, shot, start, test, write, type Language } from './app';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const word = (name: string, bytes: Uint8Array) => ({ name, mimeType: DOCX, buffer: Buffer.from(bytes) });

async function importFile(page: Page, name: string, bytes: Uint8Array) {
  await page.getByRole('button', { name: /^(?:Import a Word manuscript…|导入 Word 稿件…|導入 Word 稿件…|Word 원고 가져오기…)$/ }).click();
  await chooseFile(page, () => page.locator('.import-start .btn-primary').click(), word(name, bytes));
  await expect(page.locator('.import-create')).toBeVisible();
}
const createIt = async (page: Page) => {
  await page.locator('.import-create .btn-primary').click();
  await expect(page.locator('.import')).toHaveCount(0);
  await settled(page);
};
const block = (page: Page, text: string) => page.locator('.manuscript .source', { hasText: text }).first();

/** Goes through all pages, because only those near the visible area are drawn. */
async function allPages(page: Page) {
  const parts: string[] = [];
  for (const sheet of await page.locator('.page').all()) {
    await sheet.scrollIntoViewIfNeeded();
    await expect(sheet.locator('.page-svg')).toHaveCount(1);
    parts.push(await sheet.locator('.page-svg').evaluate((svg) => [...svg.querySelectorAll('.page-line')].map((g) => g.textContent).join('\n')));
  }
  return parts.join('\n');
}

test('import: choose, read, review, correct, create, compare, save and reopen', async ({ page, requests }) => {
  await start(page);
  const bytes = manuscripts.singleColumn();
  await importFile(page, 'Orchards.docx', bytes);
  const result = page.locator('.import-result');
  for (const part of ['Light, shade and yield in terraced orchards', 'Mira Holt · 1, 2 · m.holt@example.org · 0000-0002-1825-0097', 'Department of Botany, Northfield University', 'orchard · shade · yield · terraces', '14 June 2026', 'Survey sheet', 'The authors declare no competing interests.', 'References 5 · notes 2']) await expect(result).toContainText(part);
  const checks = page.locator('.import-checks');
  await expect(checks).toContainText('Every word of the manuscript is in the article or listed as left out.');
  await expect(checks.locator('.figures dd')).toHaveText(['1', '1', '1', '1']);
  await expect(checks).toContainText('Missing details');
  await expect(checks).toContainText('DOI');
  await shot(page, 'import-structure');

  // Correct what the program decided: a quotation becomes ordinary text, and the acknowledgement is left out.
  await block(page, 'It must be “planned”').locator('.source-pick').click();
  await page.locator('.role-control select').selectOption({ label: 'Text' });
  await expect(block(page, 'It must be “planned”').locator('.role')).toHaveText('Text');
  await expect(result).toContainText('quotations 0');
  await block(page, 'We thank the growers').locator('.source-pick').click();
  await page.locator('.role-control select').selectOption({ label: 'Leave out' });
  await expect(checks.locator('.check-list', { hasText: 'Left out (' })).toContainText('We thank the growers');
  await createIt(page);

  const text = await allPages(page);
  for (const part of ['Light, shade and yield in terraced orchards', 'Mira Holt', '1\u2002Introduction', 'Figure 1', 'Table 1', 'Yield by setting', 'Under trees', '19.4', '[1, 2]', '[3–5]', 'Trees planted before the survey were left out', 'Funding', 'Atlantis Orchard Fund', 'References', 'Terraces of the Upper Vale', 'Survey sheet']) expect(text).toContain(part);
  expect(text).not.toContain('We thank the growers');
  await expect(page.locator('.status-warning', { hasText: 'to confirm' })).toBeVisible();

  // Nothing recognised counts as confirmed until the user says so.
  await outline(page, 'Authors').click();
  await expect(page.locator('.unconfirmed')).toBeVisible();
  await page.getByRole('button', { name: 'Show original' }).click();
  await expect(page.locator('.original')).toContainText('Orchards.docx');
  await expect(page.locator('.original .is-picked').first()).toContainText('Mira Holt');
  await shot(page, 'compare-authors');
  await page.getByRole('button', { name: 'Checked, confirm' }).click();
  await expect(page.locator('.unconfirmed')).toHaveCount(0);

  // Both directions of the comparison.
  await block(page, 'Shade matters more than soil.').locator('.source-pick').click();
  await expect(outline(page, 'Discussion')).toHaveAttribute('aria-current', 'true');
  await outline(page, 'Yield by setting').click();
  await expect(page.locator('.original .is-picked').first()).toContainText('Yield by setting');
  await expect(page.locator('.object-form')).toBeVisible();
  await settled(page);
  await shot(page, 'compare-table');
  await page.getByLabel('Only what was left out').check();
  await expect(page.locator('.manuscript .source')).not.toHaveCount(0);
  await expect(page.locator('.manuscript')).toContainText('We thank the growers');
  await page.getByLabel('Only what was left out').uncheck();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download original' }).click()]);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  expect(Buffer.concat(chunks).equals(Buffer.from(bytes))).toBe(true);

  // The project file carries everything, the original included.
  const before = await allPages(page);
  const file = await exportFile(page);
  await page.keyboard.press('Control+o');
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: /^Delete: / }).click();
  await expect(page.locator('dialog .project-list')).toHaveCount(0);
  await chooseFile(page, () => page.locator('dialog footer .btn').first().click(), file.path);
  await settled(page);
  expect(await allPages(page)).toBe(before);
  await page.locator('#tab-original').click();
  await expect(page.locator('.original')).toContainText('Light, shade and yield');
  expect(JSON.stringify(requests)).not.toMatch(/Orchard|terraced/i);
});

const others: [string, Language, () => Uint8Array, string[]][] = [
  ['two columns', 'zh-Hans', manuscripts.twoColumn, ['山地茶园无人巡检路径规划方法研究', '欧阳静', '1\u2002引言', '2.1\u2002问题建模', '图 1', '表 1', '本文方法', '[2, 3]', 'Path planning for unmanned inspection', '云岭省虚构科研基金', '白石. 茶园病虫害概论']],
  ['review', 'en', manuscripts.review, ['Quiet cities', 'Ola Nyström', 'Three traditions', '(Quill, 2015; Rook & Swan, 2018)', 'in stations.', 'The author declares none.', 'The term was coined in passing']],
  ['humanities', 'zh-Hant', manuscripts.humanities, ['渡口與記憶', '許青禾', '一、前言', '（一）地理的渡口', '志者記其至', '罕用字如𠮷、龘、𡃁亦照錄不改', '海隅札記', '梁晚']],
  ['korean humanities', 'ko', manuscripts.korean, ['가상 도시의 골목과 기억', '남궁민', 'Ⅱ. 골목의 구조', '1. 길이로 본 골목', '漢字와 English', 'Alleys and Memory in an Imaginary City', '상상도시연구']],
  ['figures and tables', 'en', manuscripts.complex, ['Layers and samples', 'paragraphs', 'inner 2', 'Two faces of the quarry', 'Fig. S2', 'A chart that Word draws itself', '10⁻³ °C', 'Words in a text box', 'Kept text with an insertion']],
];
for (const [name, locale, make, parts] of others) {
  test(`import ${name}: nothing goes missing on the way to the pages`, async ({ page }) => {
    await start(page, { locale, theme: name === 'humanities' ? 'dark' : 'light' });
    await importFile(page, `${name}.docx`, make());
    await expect(page.locator('.check-list.is-good')).toBeVisible();
    await shot(page, `import-${name.replaceAll(' ', '-')}-review`);
    await createIt(page);
    const text = await allPages(page);
    const flat = (s: string) => s.replace(/[\s\u00ad\u200b-]+/g, '');
    for (const part of parts) expect(flat(text), part).toContain(flat(part));

    // Word for word: everything in the manuscript except labels the pages write themselves.
    const { manuscript } = await readDocx(make());
    const count = (s: string) => {
      const all = new Map<string, number>();
      for (const c of s.normalize('NFKC').match(/[\p{L}]/gu) ?? []) all.set(c, (all.get(c) ?? 0) + 1);
      return all;
    };
    const source = manuscript.blocks.filter((b) => b.place === 'body' && b.style !== 'caption' && !b.content.some((r) => 'math' in r) && !b.table).map(blockSourceText);
    const shown = count(text);
    let missing = 0;
    for (const [c, n] of count(source.join(''))) missing += Math.max(0, n - (shown.get(c) ?? 0));
    // Labels such as “Keywords” or “Corresponding author” are set in the journal's wording.
    expect(missing / source.join('').length).toBeLessThan(0.05);
    await page.locator('.pages-scroll').evaluate((e) => (e.scrollTop = 0));
    await settled(page);
    await shot(page, `pages-${name.replaceAll(' ', '-')}`);
    if (name === 'figures and tables') {
      await page.locator('.page-line', { hasText: 'Layers and samples' }).first().click();
      await settled(page);
      await shot(page, 'pages-figures');
    }
  });
}

test('bad manuscripts are refused with a reason, and the open project stays', async ({ page }) => {
  await start(page);
  await createProject(page, { name: 'Safe' });
  await write(page, 'Article title', 'Must survive');
  await settled(page);
  const good = writeDocx({ body: [p('text')] });
  const cases: [string, Uint8Array, RegExp][] = [
    ['notes.docx', Buffer.from('plain text'), /is not a Word document/],
    ['old.doc', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), /old \.doc format/],
    ['cut.docx', good.slice(0, 300), /damaged or incomplete/],
    ['bomb.docx', writeDocx({ body: [p('x')], parts: { 'word/styles.xml': new Uint8Array(110 * 1024 * 1024) } }), /too large/],
    ['entities.docx', writeDocx({ body: [], parts: { 'word/document.xml': '<?xml version="1.0"?><!DOCTYPE a [<!ENTITY b "c">]><a>&b;</a>' } }), /was not opened/],
  ];
  await page.getByRole('button', { name: 'Import Word manuscript' }).click();
  for (const [name, bytes, message] of cases) {
    await chooseFile(page, () => page.locator('.import-start .btn-primary').click(), word(name, bytes));
    await expect(page.locator('.import-problem')).toContainText(message);
    await expect(page.locator('.import-problem')).toContainText(name);
  }
  await shot(page, 'import-refused');
  await page.locator('.import-head .btn').click();
  await expect(field(page, 'Article title')).toHaveText('Must survive');
});

test('dropping a Word file starts the import', async ({ page }) => {
  await start(page);
  await page.evaluate(
    (data) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(data)], 'Dropped.docx'));
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
    },
    [...manuscripts.review()],
  );
  await expect(page.locator('.import-result')).toContainText('Quiet cities');
});
