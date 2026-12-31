import { readFile, writeFile } from 'node:fs/promises';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { chooseFile, createProject, expect, exportFile, field, outline, pageText, sampleLogo, settled, shot, start, test, write } from './app';

const SECRET = 'Unpublished-finding-7431';

test('create, edit, autosave, reload', async ({ page, requests }) => {
  await start(page);
  await createProject(page, { name: 'My article' });
  await expect(page.locator('.doc-name')).toHaveValue('My article');

  await write(page, 'Article title', `Title ${SECRET}`);
  await write(page, 'Subtitle', 'A subtitle');
  await outline(page, 'Authors').click();
  await page.getByRole('button', { name: 'Add author' }).click();
  await page.getByLabel('Family name').fill('Kim');
  await page.getByLabel('Given name').fill('Hana');
  await page.getByRole('button', { name: 'Add affiliation' }).click();
  await page.getByRole('textbox', { name: 'Affiliation 1', exact: true }).fill('Sample University');
  await page.getByRole('checkbox', { name: 'Sample University' }).check();
  await page.getByLabel('Email').fill('hana@example.org');
  await page.getByLabel('Corresponding author').check();
  await page.getByLabel('ORCID iD').fill('0000-0002-1825-0098');
  await expect(page.getByText('This is not a valid ORCID iD')).toBeVisible();
  await page.getByLabel('ORCID iD').fill('0000-0002-1825-0097');
  await expect(page.getByText('This is not a valid ORCID iD')).toHaveCount(0);
  await outline(page, 'Abstract').click();
  await page.locator('.content .body-text').click();
  await page.keyboard.type('First abstract paragraph.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second abstract paragraph.');
  await outline(page, 'Keywords').click();
  await page.locator('textarea').fill('alpha\n\nbeta');
  await outline(page, 'Publication details').click();
  await page.getByLabel('Volume').fill('12');
  await page.getByLabel('Issue').fill('3');
  await page.getByLabel('Year', { exact: true }).fill('2027');
  await page.getByLabel('First page', { exact: true }).fill('101');
  await page.getByLabel('DOI', { exact: true }).fill('10.1234/example');

  await outline(page, 'Body text').click();
  const body = page.locator('.body-text');
  await body.click();
  await page.keyboard.press('Control+Alt+1');
  await page.keyboard.type('Introduction');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Plain ');
  await page.keyboard.press('Control+b');
  await page.keyboard.type('bold');
  await page.keyboard.press('Control+b');
  await page.keyboard.type(` text ${SECRET}. H`);
  await page.getByRole('button', { name: 'Subscript' }).click();
  await page.keyboard.type('2');
  await page.getByRole('button', { name: 'Subscript' }).click();
  await page.keyboard.type('O.');
  await page.keyboard.press('Enter');
  await page.locator('.tool-select').selectOption('quote');
  await page.keyboard.type('Quoted words.');
  await settled(page);

  const check = async () => {
    const text = await pageText(page);
    for (const part of [`Title ${SECRET}`, 'A subtitle', 'Hana Kim*', 'Sample University', '* Corresponding author: hana@example.org', 'First abstract paragraph.', 'Second abstract paragraph.', 'Keywords: alpha; beta', 'Vol. 12, No. 3 (2027)', 'DOI 10.1234/example', '1\u2002Introduction', `Plain bold text ${SECRET}. H2O.`, 'Quoted words.']) expect(text).toContain(part);
    expect(text).toMatch(/\n101$/);
    await expect(page.locator('.page-svg text', { hasText: /^bold$/ })).toHaveCSS('font-weight', '700');
    await expect(outline(page, 'Introduction')).toHaveText('1Introduction101');
  };
  await check();
  const before = await pageText(page);
  await page.reload();
  await settled(page);
  await check();
  expect(await pageText(page)).toBe(before);
  expect(JSON.stringify(requests)).not.toContain(SECRET);
});

test('edits made just before the tab closes are kept', async ({ page, context }) => {
  await start(page);
  await createProject(page);
  await write(page, 'Article title', 'Typed at the last moment');
  await page.close({ runBeforeUnload: false });
  const again = await context.newPage();
  await again.goto('/');
  await expect(field(again, 'Article title')).toHaveText('Typed at the last moment');
});

test('undo and redo cover text, layout and master in one history', async ({ page }) => {
  await start(page);
  await createProject(page);
  await write(page, 'Article title', 'One');
  await outline(page, 'Body text').click();
  await page.locator('.body-text').click();
  await page.keyboard.type('Body words');
  await page.getByLabel('Title size').fill('30');
  await settled(page);
  await page.keyboard.press('Control+z');
  await expect(page.getByLabel('Title size')).toHaveValue('19');
  await page.locator('.body-text').click();
  await page.keyboard.press('Control+z');
  await expect(page.locator('.body-text')).not.toContainText('Body words');
  await page.keyboard.press('Control+Shift+z');
  await expect(page.locator('.body-text')).toContainText('Body words');
  // Typing continues in the restored text rather than in a stale copy.
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' again');
  await settled(page);
  expect(await pageText(page)).toContain('Body words again');
});

test('export, delete, open again, import as a copy', async ({ page }) => {
  await start(page);
  await createProject(page, { name: 'Round trip 往返', article: 'zh-Hant', sample: true });
  const before = await pageText(page);
  const file = await exportFile(page);
  expect(file.name).toBe('Round trip 往返.psgsts');

  await page.keyboard.press('Control+o');
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: /^Delete: / }).click();
  await expect(page.locator('dialog .project-list')).toHaveCount(0);
  await chooseFile(page, () => page.locator('dialog footer .btn').first().click(), file.path);
  await settled(page);
  expect(await pageText(page)).toBe(before);

  await page.getByRole('menuitem', { name: 'File' }).click();
  await chooseFile(page, () => page.getByRole('menuitem', { name: 'Import as a copy…' }).click(), file.path);
  await expect(page.locator('.notice')).toContainText('Imported as a new project.');
  await settled(page);
  expect(await pageText(page)).toBe(before);
  await page.keyboard.press('Control+o');
  await expect(page.locator('dialog .project-list li')).toHaveCount(2);
});

test('a file that differs from the stored project asks what to do', async ({ page }) => {
  await start(page);
  await createProject(page, { name: 'Shared' });
  await write(page, 'Article title', 'Version A');
  await settled(page);
  const file = await exportFile(page);
  await write(page, 'Article title', 'Version B');
  await settled(page);
  await page.keyboard.press('Control+o');
  await chooseFile(page, () => page.locator('dialog footer .btn').first().click(), file.path);
  await expect(page.getByRole('heading', { name: 'This project is already in this browser' })).toBeVisible();
  await shot(page, 'dialog-conflict');
  await page.getByRole('button', { name: 'Replace the version here' }).click();
  await expect(field(page, 'Article title')).toHaveText('Version A');
  await page.keyboard.press('Control+z');
  await expect(field(page, 'Article title')).toHaveText('Version B');
});

test('a bad file never touches the open project', async ({ page }, info) => {
  await start(page);
  await createProject(page, { name: 'Safe' });
  await write(page, 'Article title', 'Must survive');
  await settled(page);
  const file = await exportFile(page);
  const good = new Uint8Array(await readFile(file.path));
  const newer = unzipSync(good);
  newer['manifest.json'] = strToU8(strFromU8(newer['manifest.json']!).replace('"version":2', '"version":3'));
  const cases: [string, Uint8Array, RegExp][] = [
    ['cut.psgsts', good.slice(0, good.length - 60), /damaged or incomplete/],
    ['text.psgsts', strToU8('not a project'), /is not a PSG Scholarly Typesetting Studio project/],
    ['newer.psgsts', zipSync(newer), /saved by a newer version/],
  ];
  for (const [name, bytes, message] of cases) {
    const path = info.outputPath(name);
    await writeFile(path, bytes);
    await page.keyboard.press('Control+o');
    await chooseFile(page, () => page.locator('dialog footer .btn').first().click(), path);
    await expect(page.locator('dialog')).toContainText(message);
    await expect(page.locator('dialog')).toContainText('The project you had open has not been changed.');
    if (name === 'cut.psgsts') await shot(page, 'dialog-damaged');
    await page.locator('dialog .btn-primary').click();
    await expect(field(page, 'Article title')).toHaveText('Must survive');
  }
  await page.reload();
  await expect(field(page, 'Article title')).toHaveText('Must survive');
});

test('dropping a project file opens it', async ({ page }) => {
  await start(page);
  await createProject(page, { name: 'Dropped' });
  const { path } = await exportFile(page);
  const bytes = [...(await readFile(path))];
  await page.getByRole('menuitem', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Close project' }).click();
  await expect(page.locator('.start')).toBeVisible();
  await page.evaluate((data) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(data)], 'Dropped.psgsts'));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
  }, bytes);
  await expect(page.locator('.doc-name')).toHaveValue('Dropped');
});

test('one project cannot be edited in two tabs at once', async ({ page, context }) => {
  await start(page);
  await createProject(page, { name: 'Single' });
  const second = await context.newPage();
  await second.goto('/');
  await expect(second.locator('.start')).toBeVisible();
  await second.locator('.project-open').click();
  await expect(second.locator('dialog')).toContainText('open in another tab');
  await second.locator('dialog .btn-primary').click();
  await page.close();
  await second.locator('.project-open').click();
  await expect(second.locator('.doc-name')).toHaveValue('Single');
});

test('input methods compose Korean and Chinese without losing or doubling characters', async ({ page }) => {
  await start(page);
  await createProject(page, { article: 'ko' });
  const client = await page.context().newCDPSession(page);
  const compose = async (...steps: string[]) => {
    for (const text of steps) await client.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
    await client.send('Input.insertText', { text: steps.at(-1)! });
    // Long enough for a layout and an autosave to happen between two words.
    await page.waitForTimeout(120);
  };
  await field(page, 'Article title').click();
  await compose('ㅎ', '하', '한', '한ㄱ', '한글');
  await compose('zi', '字');
  await expect(field(page, 'Article title')).toHaveText('한글字');
  await outline(page, 'Body text').click();
  await page.locator('.body-text').click();
  await compose('ㅈ', '조', '좊', '조파', '조판');
  await page.keyboard.press('Enter');
  await compose('pai', '排');
  await compose('ban', '版');
  await settled(page);
  await expect(page.locator('.body-text p')).toHaveText(['조판', '排版']);
  expect(await pageText(page)).toContain('조판\n排版');
});

test('a very long pasted paragraph is stored, reopened and exported', async ({ page }) => {
  await start(page);
  await createProject(page, { name: 'Long paste' });
  await outline(page, 'Body text').click();
  const editor = page.locator('.body-text');
  await editor.click();
  await editor.evaluate((element) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', `${'lorem ipsum '.repeat(10_000)}finis`);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('.outline-item').first()).toBeVisible();
  await settled(page);
  await page.reload();
  await expect(page.locator('.doc-name')).toHaveValue('Long paste');
  await settled(page);
  await outline(page, 'Body text').click();
  await expect(editor).toContainText('finis');
  expect((await exportFile(page)).name).toBe('Long paste.psgsts');
});

test('deleting a project in one tab keeps what another tab can still undo', async ({ page, context }) => {
  await start(page);
  await createProject(page, { name: 'Unrelated' });
  await page.getByRole('menuitem', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Close project' }).click();
  await createProject(page, { name: 'With logo' });
  await page.locator('#tab-master').click();
  await chooseFile(page, () => page.getByRole('button', { name: 'Choose image…' }).click(), await sampleLogo(page));
  await expect(page.locator('.page-svg image')).toHaveCount(1);
  await page.getByRole('button', { name: 'Remove logo' }).click();
  await expect(page.locator('.page-svg image')).toHaveCount(0);
  await settled(page);

  const second = await context.newPage();
  await second.goto('/');
  second.once('dialog', (d) => void d.accept());
  await second.getByRole('button', { name: 'Delete: Unrelated' }).click();
  await expect(second.locator('.project-list li')).toHaveCount(1);

  await page.bringToFront();
  await page.keyboard.press('Control+z');
  await settled(page);
  await page.reload();
  await expect(page.locator('.page-svg image')).toHaveCount(1);
  expect((await exportFile(page)).name).toBe('With logo.psgsts');
});
