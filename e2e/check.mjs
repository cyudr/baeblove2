/**
 * Opens the built app in a real browser with invented records: every tab, every Settings page and the
 * main log forms, saving one record in each. Fails on a page error, the app's own error screen, a
 * page wider than the phone, or a record that was not saved. No real database is reached.
 *
 *   VITE_SUPABASE_URL=http://fake.supabase.test VITE_SUPABASE_PUB_KEY=fake npx vite build --outDir e2e-dist
 *   node e2e/check.mjs
 */
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { useFakeDatabase } from './fakeDatabase.mjs';
import { NOW, testData } from './testData.mjs';

const problems = [];
const server = await preview({ build: { outDir: process.env.E2E_DIST || 'e2e-dist' }, preview: { host: '127.0.0.1', port: 4180 } });
const url = server.resolvedUrls.local[0];
// GitHub's machines have Chrome; elsewhere set BROWSER_PATH.
const browser = await chromium.launch(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : { channel: 'chrome' });

/** One fresh page per check, so one failure does not stop the others. */
async function check(name, steps) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    timezoneId: 'Asia/Singapore',
    locale: 'en-GB',
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  try {
    await page.clock.install({ time: new Date(NOW) });
    const db = await useFakeDatabase(page, testData());
    await page.goto(url);
    await page.getByText('Robin').first().waitFor();
    const tab = (label) => page.locator('nav').last().getByRole('button', { name: label, exact: true }).click();
    const looksRight = async (where) => {
      await page.waitForTimeout(700);
      if (await page.getByText(/hit a problem/).count()) problems.push(`${name}: ${where} shows the error screen`);
      const wide = await page.evaluate(() => {
        const box = document.querySelector('#bae-scroll');
        return box ? box.scrollWidth - box.clientWidth : 0;
      });
      if (wide > 1) problems.push(`${name}: ${where} is ${wide} px wider than the screen`);
    };
    const saved = async (table, before, right) => {
      for (let i = 0; i < 40 && db[table].length <= before; i += 1) await page.waitForTimeout(100);
      const row = db[table].at(-1);
      if (db[table].length !== before + 1) problems.push(`${name}: ${db[table].length - before} rows saved in ${table}, expected 1`);
      else if (!right(row)) problems.push(`${name}: saved the wrong values: ${JSON.stringify(row)}`);
    };
    await steps({ page, db, tab, looksRight, saved });
    console.log(`checked ${name}`);
  } catch (e) {
    problems.push(`${name}: ${e.message.split('\n').slice(0, 4).join(' ')}`);
  } finally {
    await context.close();
  }
}

const save = (page) => page.getByRole('button', { name: 'Save', exact: true }).last().click();
const quick = (page, name) => page.locator('#bae-scroll').getByRole('button', { name, exact: true }).first().click();

await Promise.all([
  check('tabs', async ({ tab, looksRight }) => {
    for (const label of ['Overview', 'Growth', 'Routine', 'Nursing', 'Stages']) {
      await tab(label);
      await looksRight(label);
    }
  }),
  check('24-hour milk in Rhythms, Feed', async ({ page, tab, looksRight }) => {
    await tab('Routine');
    await page.getByRole('tablist', { name: 'Trend metric' }).getByRole('tab', { name: 'Feed', exact: true }).click();
    const title = page.getByText('Moving 24-hour milk', { exact: true });
    await title.waitFor();
    await looksRight('Rhythms, Feed');
    if (process.env.SHOT) { await title.scrollIntoViewIfNeeded(); await page.screenshot({ path: process.env.SHOT }); }
  }),
  check('Align: stool only and layers', async ({ page, tab, looksRight }) => {
    await tab('Routine');
    await page.getByRole('tab', { name: 'Align', exact: true }).click();
    const rhythm = (name) => page.getByRole('group', { name: /hythms to show$/ }).getByRole('button', { name, exact: true });
    const layers = () => page.locator('[data-layer]').evaluateAll((all) => all.map((g) => g.dataset.layer).join());
    const diapers = () => page.locator('[data-layer="diaper"] [data-tip-key]').count();
    const expectLayers = async (when, right) => {
      await page.waitForTimeout(300);
      if ((await layers()) !== right) problems.push(`Align ${when}: layers ${await layers()}, expected ${right}`);
    };
    await page.locator('[data-layer]').first().waitFor();
    await expectLayers('on opening', 'sleep,milk');
    const stoolSwitch = page.getByRole('switch', { name: 'Stool only', exact: true });
    if (await stoolSwitch.count()) problems.push('Align: Stool only is offered without Diaper');
    await rhythm('Diaper').click();
    await expectLayers('with diaper added', 'sleep,milk,diaper');
    const all = await diapers();
    await stoolSwitch.click();
    await page.waitForTimeout(300);
    const stool = await diapers();
    // Every other invented diaper is wet only.
    if (!stool || Math.abs(stool * 2 - all) > 2) problems.push(`Align: ${stool} of ${all} diapers shown with stool only`);
    if (process.env.SHOT_ALIGN) { await stoolSwitch.scrollIntoViewIfNeeded(); await page.screenshot({ path: process.env.SHOT_ALIGN }); }
    await rhythm('Sleep').click();
    await rhythm('Sleep').click();
    await expectLayers('with sleep tapped last', 'milk,diaper,sleep');
    await looksRight('Rhythms, Align');
    if (process.env.SHOT_ALIGN) await page.screenshot({ path: process.env.SHOT_ALIGN.replace('.png', '-2.png') });
  }),
  check('Milk intake stays on today', async ({ page, db, tab }) => {
    await tab('Routine');
    const strip = page.getByRole('group', { name: /^Milk intake by day/ });
    await strip.waitFor();
    // The day named in the card's header, and the day whose bar fills most of the strip.
    const shows = async (when, date) => {
      await page.waitForTimeout(900);
      const picked = await page.getByLabel('Jump to milk intake date').inputValue();
      const bar = await strip.evaluate((el) => {
        const mid = el.getBoundingClientRect().left + el.clientWidth / 2;
        return [...el.children].find((c) => c.getBoundingClientRect().left <= mid && c.getBoundingClientRect().right > mid)?.getAttribute('aria-label');
      });
      const words = String(Number(date.slice(8)));
      if (picked !== date || !new RegExp(`\\b${words}\\b`).test(bar ?? '')) problems.push(`Milk intake ${when}: header on ${picked}, bar on ${bar}, expected ${date}`);
    };
    await shows('on opening', '2026-03-01');
    await page.setViewportSize({ width: 844, height: 390 });
    await shows('after turning the phone', '2026-03-01');
    await page.setViewportSize({ width: 390, height: 844 });
    await shows('after turning it back', '2026-03-01');
    // A day chosen by hand stays until the app was away for a while.
    const away = async (time) => {
      const set = (state) => page.evaluate((v) => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
        document.dispatchEvent(new Event('visibilitychange'));
      }, state);
      await set('hidden');
      await page.clock.fastForward(time);
      await set('visible');
    };
    await page.getByLabel('Jump to milk intake date').fill('2026-02-27');
    await shows('on a chosen day', '2026-02-27');
    await away('00:20');
    await shows('after a short look elsewhere', '2026-02-27');
    await away('10:00');
    await shows('after coming back to the app', '2026-03-01');
    await page.clock.fastForward('13:00:00');
    await shows('after midnight', '2026-03-02');
    // Nothing logged for some days: still today, not the last day with a feed.
    db.routine = db.routine.filter((r) => r.date < '2026-02-26');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await tab('Routine');
    await strip.waitFor();
    await shows('with no recent feeds', '2026-03-02');
  }),
  check('settings', async ({ page, looksRight }) => {
    const pages = ['Family', 'Data and History', 'Reports & backup', 'Check records', 'Reminders', 'Lullabies', 'Day, units & display', 'Privacy & lock'];
    for (const label of pages) {
      await page.getByRole('button', { name: 'Settings & Profiles' }).click();
      await page.getByRole('menuitem', { name: new RegExp(`^${label}`) }).click();
      await page.getByRole('heading', { level: 1, name: label }).waitFor();
      await looksRight(label);
    }
  }),
  check('log a feed', async ({ page, db, saved }) => {
    const before = db.routine.length;
    await quick(page, 'Feed');
    await page.getByRole('button', { name: '120.0', exact: true }).click();
    await save(page);
    await saved('routine', before, (r) => r.formula_mL === 120 && !r.feed_duration_min && r.date === '2026-03-01' && r.time.startsWith('11:25'));
  }),
  check('the Feed button starts the feed timer', async ({ page, db, saved }) => {
    const before = db.routine.length;
    await quick(page, 'Feed');
    await page.getByRole('button', { name: 'Pause the feed timer' }).last().waitFor();
    if (process.env.SHOT_FEED) { await page.waitForTimeout(1200); await page.screenshot({ path: process.env.SHOT_FEED }); }
    await page.getByRole('button', { name: 'Close', exact: true }).last().click();
    await page.clock.fastForward('12:00');
    await quick(page, 'Feed');
    await page.getByRole('button', { name: '120.0', exact: true }).click();
    await save(page);
    await saved('routine', before, (r) => r.formula_mL === 120 && r.feed_duration_min === 12 && r.time.startsWith('11:25'));
  }),
  check('cancel a feed', async ({ page, db, tab }) => {
    const before = db.routine.length;
    const running = page.getByRole('button', { name: /^Feed in progress/ });
    // A mistaken press: gone at once.
    await tab('Routine');
    await quick(page, 'Feed');
    await page.getByRole('button', { name: 'Cancel feed', exact: true }).click();
    await page.getByRole('button', { name: 'Pause the feed timer' }).first().waitFor({ state: 'detached' });
    // Timed for a while: asks first, and saves nothing.
    await quick(page, 'Feed');
    await page.getByRole('button', { name: '120.0', exact: true }).click();
    if (process.env.SHOT_CANCEL) {
      await page.getByRole('button', { name: 'Cancel feed', exact: true }).scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${process.env.SHOT_CANCEL}-form.png` });
    }
    await page.getByRole('button', { name: 'Close', exact: true }).last().click();
    await page.clock.fastForward('05:00');
    await running.waitFor();
    if (process.env.SHOT_CANCEL) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOT_CANCEL}-card.png` }); }
    await page.getByRole('button', { name: /^Cancel the feed/ }).click();
    await page.getByText('I confirm I want to delete this record.').click();
    await page.getByRole('button', { name: 'Confirm & Delete' }).click();
    await running.waitFor({ state: 'detached' });
    if (db.routine.length !== before) problems.push('cancel a feed: a cancelled feed was saved');
  }),
  check('log a past feed', async ({ page, db, saved }) => {
    const before = db.routine.length;
    await quick(page, 'Feed');
    await page.getByLabel('Time', { exact: true }).fill('10:05');
    await page.clock.fastForward('02:00');
    await page.getByText('This feed started before the timer').waitFor();
    if (process.env.SHOT_PAST) await page.screenshot({ path: process.env.SHOT_PAST });
    await page.getByRole('button', { name: '120.0', exact: true }).click();
    await save(page);
    await saved('routine', before, (r) => r.formula_mL === 120 && !r.feed_duration_min && r.time.startsWith('10:05'));
  }),
  check('log a diaper', async ({ page, db, saved }) => {
    const before = db.routine.length;
    await quick(page, 'Diaper');
    await page.getByRole('button', { name: 'Wet', exact: true }).click();
    await save(page);
    await saved('routine', before, (r) => /wet/i.test(r.diaper) && !r.formula_mL);
  }),
  check('start a sleep from Overview', async ({ page, db, saved }) => {
    const before = db.sleep.length;
    await quick(page, 'Sleep');
    const awake = page.getByRole('button', { name: /^Asleep for/ });
    await awake.waitFor();
    if (process.env.SHOT_SLEEP) { await page.waitForTimeout(1200); await page.screenshot({ path: process.env.SHOT_SLEEP }); }
    if (db.sleep.length !== before) problems.push('start a sleep from Overview: a sleep was saved before baby woke up');
    await page.clock.fastForward('45:00');
    await awake.click();
    await save(page);
    await saved('sleep', before, (r) => r.duration_min === 45 && r.time.startsWith('11:25') && r.end_time.startsWith('12:10'));
  }),
  check('log a past sleep', async ({ page, db, tab, saved }) => {
    const before = db.sleep.length;
    await tab('Routine');
    await page.getByRole('button', { name: 'Log an activity' }).click();
    await save(page);
    await saved('sleep', before, (r) => r.duration_min === 60 && r.time.startsWith('10:25') && r.end_time.startsWith('11:25'));
  }),
  check('log a weight', async ({ page, db, tab, saved }) => {
    const before = db.growth.length;
    await tab('Growth');
    await page.getByRole('button', { name: 'Measure', exact: true }).first().click();
    await page.getByLabel('Raw weight', { exact: true }).fill('5.5');
    await save(page);
    await saved('growth', before, (r) => r.raw_weight === 5.5 && r.daily_weight === 5.5 - (r.clothes_weight ?? 0));
  }),
  check('log a pump', async ({ page, db, tab, saved }) => {
    const before = db.nursing.length;
    await tab('Nursing');
    await quick(page, 'Pump');
    await page.getByLabel('Left mL').fill('4');
    await page.getByLabel('Right mL').fill('3');
    await save(page);
    await saved('nursing', before, (r) => r.volumeMl === 7 && r.sessionType === 'expression');
  }),
]);

await browser.close();
await server.close();
if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('\nAll screens open and every form saves.');
process.exit(0);
