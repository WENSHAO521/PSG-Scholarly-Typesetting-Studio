import { chooseFile, createProject, expect, exportFile, field, outline, pageText, pictures, sampleLogo, settled, shot, start, test, write } from './app';

test.beforeEach(async ({ page }) => {
  await start(page);
});

test('sections: add, rename, move, change level, remove, undo', async ({ page }) => {
  await createProject(page, { sample: true });
  const names = () => page.locator('.outline-item:not(.is-object) .outline-label').allTextContents();
  const before = await names();
  await outline(page, 'Conclusion').click();
  await page.getByRole('button', { name: 'Add a section' }).click();
  await page.locator('.body-text').press('Home');
  await page.keyboard.insertText('Added section');
  await expect(outline(page, 'Added section')).toHaveAttribute('aria-current', 'true');
  await page.getByRole('button', { name: 'Move “Added section” up' }).click();
  await settled(page);
  const moved = await names();
  expect(moved.indexOf('Added section')).toBe(moved.indexOf('Conclusion') - 1);
  await page.getByRole('button', { name: 'Lower “Added section” one level' }).click();
  await expect(page.locator('.body-text h3', { hasText: 'Added section' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Remove “Added section” and everything in it' }).click();
  await expect(page.locator('.notice')).toContainText('Undo brings it back');
  expect(await names()).toEqual(before);
  await page.keyboard.press('Control+z');
  await expect(outline(page, 'Added section')).toBeVisible();
});

test('footnotes, citations, cross-references, formulas and links', async ({ page }) => {
  await createProject(page, { name: 'Mentions' });
  await outline(page, 'References').click();
  await page.getByLabel('Add references').fill('Ash, A. (2001). Trees.\nBay, B. (2002). Leaves.');
  await page.getByRole('button', { name: 'Add to the list' }).click();
  await expect(page.locator('.entries > li')).toHaveCount(2);
  await expect(page.locator('.entries')).toContainText('Not cited in the text.');

  await outline(page, 'Body text').click();
  await page.locator('.body-text').click();
  await page.keyboard.press('Control+Alt+1');
  await page.keyboard.type('Start');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Known facts ');
  await page.keyboard.press('Control+Alt+c');
  await page.locator('dialog .pick-list input').nth(1).check();
  await shot(page, 'dialog-cite');
  await page.locator('dialog .btn-primary').click();
  await expect(page.locator('.body-text .is-cite')).toHaveAttribute('data-label', '[2]');
  await page.keyboard.type(' and see ');
  await page.keyboard.press('Control+Alt+r');
  await page.locator('dialog .pick-list label', { hasText: 'Start' }).click();
  await page.locator('dialog .btn-primary').click();
  await page.keyboard.type(' where ');
  await page.keyboard.press('Control+Alt+m');
  await page.locator('dialog textarea').fill('E = mc^2');
  await page.locator('dialog .btn-primary').click();
  await page.keyboard.type(' holds');
  await page.keyboard.press('Control+Alt+f');
  // The new note opens for writing.
  await expect(page.locator('.content .panel-title')).toHaveText('Notes');
  await write(page, 'Note 1', 'A remark at the foot.');
  await settled(page);
  let text = await pageText(page);
  expect(text).toContain('Known facts [2] and see Section 1 where');
  expect(text).toContain('A remark at the foot.');
  expect(text).toContain('𝐸');

  // Numbers follow when a reference moves.
  await outline(page, 'References').click();
  await page.getByRole('button', { name: 'Move Reference 2 up' }).click();
  await settled(page);
  text = await pageText(page);
  expect(text).toContain('Known facts [1] and');
  expect(text).toMatch(/\[1\]\s*Bay, B/);

  await outline(page, 'Start').click();
  await page.locator('.body-text p').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Control+k');
  await page.locator('dialog input').fill('javascript:alert(1)');
  await expect(page.locator('dialog')).toContainText('This address cannot be used');
  await page.locator('dialog input').fill('https://example.org/');
  await page.locator('dialog .btn-primary').click();
  await expect(page.locator('.body-text .link')).toHaveText('https://example.org/');
  await settled(page);
  await shot(page, 'mentions');

  // Removing the note takes its mark along.
  await outline(page, 'Notes').click();
  await page.getByRole('button', { name: 'Remove Note 1' }).click();
  await settled(page);
  expect(await pageText(page)).not.toContain('A remark at the foot.');
  // Only the title is missing.
  await expect(page.locator('.status-checks.is-error')).toHaveText('Errors: 1');
});

test('tables, figures and equations', async ({ page }) => {
  await createProject(page, { name: 'Objects' });
  await outline(page, 'Body text').click();
  await page.locator('.body-text').click();
  await page.keyboard.type('Before.');
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  const cell = (row: number, column: number) => field(page, `Row ${row}, column ${column}`);
  await cell(1, 1).click();
  await page.keyboard.insertText('Region');
  await cell(1, 2).click();
  await page.keyboard.insertText('Cases');
  await cell(2, 1).click();
  await page.keyboard.insertText('North');
  await cell(2, 2).click();
  await page.keyboard.insertText('12');
  await page.getByRole('button', { name: 'Column after' }).click();
  await expect(page.locator('dialog tr').first().locator('td')).toHaveCount(4);
  await cell(1, 3).click();
  await page.getByRole('button', { name: 'Remove column' }).click();
  // A formula in a cell can be put in and changed while the table stays open.
  await cell(2, 3).click();
  await page.locator('dialog').getByRole('button', { name: 'Formula in the text…' }).click();
  await page.locator('dialog textarea').fill('x^2');
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  await expect(page.locator('dialog .is-math')).toHaveAttribute('data-tex', 'x^2');
  await page.locator('dialog .is-math').dblclick();
  await page.locator('dialog textarea').fill('y^3');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.locator('dialog .is-math')).toHaveAttribute('data-tex', 'y^3');
  await expect(page.locator('dialog')).toHaveCount(1);
  await cell(3, 1).click();
  await page.getByRole('button', { name: 'Merge right' }).click();
  await expect(page.locator('dialog tr').nth(2).locator('td')).toHaveCount(2);
  await page.getByRole('button', { name: 'Row below' }).click();
  await expect(page.locator('dialog tr')).toHaveCount(4);
  await shot(page, 'dialog-table');
  await page.keyboard.press('Control+z');
  await expect(page.locator('dialog tr')).toHaveCount(3);
  await page.locator('dialog header .tool').click();
  await write(page, 'Caption', 'Cases by region');
  await settled(page);
  let text = await pageText(page);
  expect(text).toMatch(/Table 1[.\s]*Cases by region/);
  for (const part of ['Region', 'Cases', 'North', '12']) expect(text).toContain(part);
  await expect(outline(page, 'Cases by region')).toBeVisible();

  await page.locator('.body-text p').last().click();
  await chooseFile(page, () => page.getByRole('button', { name: 'Figure…' }).click(), await sampleLogo(page));
  await expect.poll(() => pictures(page)).toBe(1);
  await write(page, 'Caption', 'A picture');
  await page.locator('.body-text p').last().click();
  await page.getByRole('menuitem', { name: 'Insert' }).click();
  await page.getByRole('menuitem', { name: 'Displayed equation' }).click();
  await page.getByLabel('Formula (TeX)').fill('\\sum_{i=1}^{n} \\frac{x_i}{\\sqrt{n}} \\foo');
  await expect(page.locator('.object-form')).toContainText('\\foo');
  await page.getByLabel('Formula (TeX)').fill('\\sum_{i=1}^{n} \\frac{x_i}{\\sqrt{n}}');
  await settled(page);
  text = await pageText(page);
  expect(text).toMatch(/Figure 1[.\s]*A picture/);
  expect(text).toContain('(1)');
  await shot(page, 'objects');
  const before = text;
  await page.reload();
  await settled(page);
  expect(await pageText(page)).toBe(before);
  expect((await exportFile(page)).name).toBe('Objects.psgsts');
});

test('statements, contributor roles, translations and publication details', async ({ page }) => {
  await createProject(page, { name: 'Metadata' });
  await outline(page, 'Authors').click();
  await page.getByRole('button', { name: 'Add author' }).click();
  await page.getByLabel('Family name').fill('Kim');
  await page.getByLabel('Given name').fill('Hana');
  await page.getByText('Contributor roles (CRediT)').click();
  await page.getByLabel('Methodology').check();
  await page.getByLabel('Writing – original draft').check();
  await shot(page, 'form-authors');
  await outline(page, 'Statements').click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.locator('.card .body-text').click();
  await page.keyboard.type('Funded by the Sample Fund.');
  await page.getByLabel('New statement').selectOption({ label: 'Author contributions' });
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(outline(page, 'Author contributions')).toBeVisible();
  await outline(page, 'Other languages').click();
  await page.getByRole('button', { name: 'Add a language' }).click();
  await page.getByLabel('Language', { exact: true }).selectOption({ label: '한국어' });
  await write(page, 'Article title', '표본 제목');
  await page.locator('.card .body-text').click();
  await page.keyboard.insertText('한국어 초록입니다.');
  await outline(page, 'Publication details').click();
  await page.getByLabel('Article number', { exact: true }).fill('e42');
  await page.getByLabel('Published').fill('1 January 2027');
  await page.getByLabel('Copyright holder and year').fill('2027 The Authors');
  await page.getByLabel('Licence', { exact: true }).selectOption({ label: 'CC BY 4.0' });
  await settled(page);
  const text = await pageText(page);
  for (const part of ['Funded by the Sample Fund.', 'Methodology', '표본 제목', '한국어 초록입니다.', 'e42', '1 January 2027', '2027 The Authors', 'CC BY 4.0']) expect(text.replace(/[\n\u00a0]/g, ' ')).toContain(part);
  await shot(page, 'form-publication');
});

test('earlier versions bring a project back', async ({ page }) => {
  await createProject(page, { name: 'Versions' });
  await write(page, 'Article title', 'First state');
  await settled(page);
  // Opening keeps the state the session began with.
  await page.reload();
  await settled(page);
  await write(page, 'Article title', 'Gone wrong');
  await settled(page);
  await page.getByRole('menuitem', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Earlier versions…' }).click();
  await expect(page.locator('dialog li')).toHaveCount(2);
  await shot(page, 'dialog-versions');
  await page.locator('dialog li').first().getByRole('button').click();
  await expect(field(page, 'Article title')).toHaveText('First state');
  await page.keyboard.press('Control+z');
  await expect(field(page, 'Article title')).toHaveText('Gone wrong');
});

test('cutting and pasting the whole body keeps objects, mentions and formatting', async ({ page }) => {
  await createProject(page, { sample: true });
  const before = await pageText(page);
  await outline(page, 'Body text').click();
  await page.locator('.body-text').click();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+x');
  await settled(page);
  expect(await pageText(page)).not.toContain('Introduction');
  await page.locator('.body-text').click();
  await page.keyboard.press('Control+v');
  await settled(page);
  // The view follows the pasted end; the comparison starts at the first page again.
  await page.locator('.pages-scroll').evaluate((e) => (e.scrollTop = 0));
  await expect.poll(() => pageText(page)).toBe(before);
  await expect(page.locator('.status-checks.is-error')).toHaveCount(0);
});
