const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { _electron } = require('playwright-core');

async function check() {
  const root = path.resolve(__dirname, '..');
  const work = path.resolve(root, '../work');
  fs.mkdirSync(work, { recursive: true });
  const env = { ...process.env, COMPANION_TEST: '1', COMPANION_TEST_HIDDEN: '1',
    COMPANION_DATA_DIR: fs.mkdtempSync(path.join(work, 'editor-state-')) };
  delete env.ELECTRON_RUN_AS_NODE;
  const executable = process.env.BANXING_PACKAGED_TEST;
  const app = await _electron.launch({ executablePath: executable || require('electron'), args: executable ? [] : [root], env });
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.setBackgroundThrottling(false));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const add = page.locator('.daily-plan [data-add="events"]').first();
    const field = name => page.locator('#field-' + name);
    await add.click();
    await field('title').fill('讨论课');
    await field('start').fill('2027-03-03T13:30');
    await field('end').fill('2027-03-03T14:30');
    await field('recurring').selectOption('true');
    assert.equal(await field('weekday').inputValue(), '3');
    assert.equal(await field('startTime').inputValue(), '13:30');
    await field('startTime').fill('14:45');
    await field('recurring').selectOption('false');
    assert.equal(await field('start').inputValue(), '2027-03-03T13:30');
    await field('recurring').selectOption('true');
    assert.equal(await field('startTime').inputValue(), '14:45');
    await page.locator('#save-record').click();
    assert.equal(await field('endTime').getAttribute('aria-invalid'), 'true');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'field-endTime');
    await field('endTime').fill('15:30');

    // Hold the first real save until the user has closed the dialog and opened a new one.
    await page.evaluate(() => {
      const request = api;
      window.saveAttempts = 0;
      api = async (action, payload) => {
        if (action === 'save') {
          window.saveAttempts++;
          await new Promise(resolve => { window.releaseSave = resolve; });
        }
        return request(action, payload);
      };
    });
    await page.locator('#save-record').click();
    await page.waitForFunction(() => typeof window.releaseSave === 'function');
    await page.locator('#editor-form').evaluate(form => form.requestSubmit());
    assert.equal(await page.evaluate(() => window.saveAttempts), 1);
    await page.locator('#cancel-editor').click();
    await add.click();
    await field('title').fill('下一条安排');
    await page.evaluate(() => window.releaseSave());
    await page.waitForFunction(() => state.events.some(record => record.title === '讨论课'));
    assert.equal(await field('title').inputValue(), '下一条安排');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.add), 'events');
    await page.locator('#nav [data-page="settings"]').click();
    await page.locator('#settings-tab-data').click();
    await page.locator('[data-page="history"]').click();
    const id = await page.evaluate(() => state.history.find(entry => entry.after?.title === '讨论课').id);
    const row = page.locator(`[data-history-id="${id}"]`);
    await row.getByRole('button', { name: /撤销/ }).click();
    await page.waitForFunction(() => state.events.length === 0);
    assert.equal(await row.locator('.history-state').textContent(), '已撤销');
    await page.getByRole('button', { name: '返回数据与隐私' }).click();
    assert.equal(await page.locator('#settings-tab-data').getAttribute('aria-selected'), 'true');
    assert.deepEqual(errors, []);
    console.log('Passed: recurrence drafts, weekday default, inline validation, duplicate saves, concurrent editors, focus, history undo and return.');
  } finally { await app.close(); }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
