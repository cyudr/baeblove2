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
/** The tabs of the bottom bar, in order, with their sub tabs. */
const TABS = {
  Overview: [],
  Rhythms: ['Routine', 'Nursing'],
  Growth: ['Measures', 'Health', 'This stage', 'Milestones', 'Journal'],
};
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
    // A tab of the bottom bar, or one of its sub tabs.
    const tab = async (label) => {
      const bar = Object.keys(TABS).find((t) => t === label || TABS[t].includes(label));
      await page.locator('nav').last().getByRole('button', { name: bar, exact: true }).click();
      if (bar !== label) await page.getByRole('tablist', { name: bar, exact: true }).getByRole('tab', { name: label, exact: true }).click();
    };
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

/** Feed only starts the timer; Finish opens the form. */
const feedForm = async (page) => {
  await quick(page, 'Feed');
  await page.getByRole('button', { name: /^Finish the feed/ }).click();
};
const until = async (done) => {
  for (let i = 0; i < 50 && !done(); i += 1) await new Promise((r) => setTimeout(r, 100));
};
/** A finished nap from 10:45 to 11:05 today; returns how to look it up. */
const addNap = (db) => {
  db.sleep.push({ ...db.sleep[0], id: 700001, date: '2026-03-01', time: '10:45:00', end_date: '2026-03-01', end_time: '11:05:00', duration_min: 20, sleep_type: 'nap', remark: 'Invented nap' });
  return () => db.sleep.find((r) => r.id === 700001);
};
/** Deletes the first record with this button, and waits out its Undo. */
const deleteRow = async (page, name) => {
  await page.getByRole('button', { name }).first().click();
  await page.getByText('I confirm I want to delete this record.').click();
  await page.getByRole('button', { name: 'Confirm & Delete' }).click();
  await page.clock.fastForward('00:10');
};
const save = (page) => page.getByRole('button', { name: 'Save', exact: true }).last().click();
const quick = (page, name) => page.locator('#bae-scroll').getByRole('button', { name, exact: true }).first().click();

await Promise.all([
  check('tabs', async ({ page, tab, looksRight }) => {
    const bar = await page.locator('nav').last().getByRole('button').allInnerTexts();
    if (bar.join() !== Object.keys(TABS).join()) problems.push(`tabs: the bar shows ${bar.join(', ')}`);
    for (const label of Object.entries(TABS).flatMap(([name, subTabs]) => (subTabs.length ? subTabs : [name]))) {
      await tab(label);
      await looksRight(label);
      if (process.env.SHOT_TABS) await page.screenshot({ path: `${process.env.SHOT_TABS}-${label.replace(' ', '-')}.png` });
    }
    // The bar comes back to the sub tab used last, also after a reload.
    await tab('Rhythms');
    await page.getByRole('tab', { name: 'Nursing', exact: true, selected: true }).waitFor();
    await tab('Growth');
    await page.getByRole('tab', { name: 'Journal', exact: true, selected: true }).waitFor();
    await page.reload();
    await page.getByRole('tab', { name: 'Journal', exact: true, selected: true }).waitFor();
  }),
  check('vaccine form from Measures', async ({ page, tab }) => {
    await tab('Measures');
    await page.locator('[data-log-tiles]').getByRole('button', { name: 'Vaccine', exact: true }).click();
    await page.getByRole('tab', { name: 'Health', exact: true, selected: true }).waitFor();
    // The same form switches to the weigh-in.
    await page.getByRole('group', { name: 'What to log' }).getByRole('button', { name: 'Measure', exact: true }).click();
    await page.getByLabel('Raw weight', { exact: true }).waitFor();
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
    const rows = (found) => found.evaluateAll((all) => new Set(all.map((e) => Math.round(e.getBoundingClientRect().top))).size);
    if ((await rows(page.getByRole('group', { name: 'Rhythms to show' }).getByRole('button'))) !== 1) problems.push('Align: the rhythms are not on one row');
    if ((await rows(page.getByRole('switch', { name: /^(Sequence|Stool only)$/ }))) !== 1) problems.push('Align: Sequence and Stool only are not on one row');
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
  check('loading that stops halfway', async ({ page, tab }) => {
    // How many marks of a kind Align draws: none when its table did not come in.
    const marks = (layer) => page.locator(`[data-layer="${layer}"] [data-tip-key]`).count();
    const openAlign = async () => {
      await tab('Routine');
      await page.getByRole('tab', { name: 'Align', exact: true }).click();
      await page.waitForTimeout(700);
    };
    const notice = page.getByText(/^Some records have not loaded yet/);
    await openAlign();
    const all = { sleep: await marks('sleep'), milk: await marks('milk') };
    const broken = new Set(['sleep', 'growth', 'entries']);
    await page.route(/\/rest\/v1\//, (route) => {
      const table = new URL(route.request().url()).pathname.split('/').pop();
      if (!broken.has(table)) return route.fallback();
      // sleep never answers, the others lose the connection.
      if (table !== 'sleep') return route.abort();
    });

    // With the copy kept on the phone the cards are filled, and the app says more is to come.
    await page.reload();
    await page.getByText('Robin').first().waitFor();
    await openAlign();
    await page.clock.fastForward('00:09');
    await notice.waitFor();
    await page.waitForTimeout(500);
    if ((await marks('sleep')) !== all.sleep) problems.push(`loading halfway: ${await marks('sleep')} of ${all.sleep} sleeps from the copy`);
    if (process.env.SHOT_LOADING) await page.screenshot({ path: process.env.SHOT_LOADING });

    // Without a copy: the other tables show, and the missing one comes in by itself.
    broken.delete('entries');
    await page.evaluate(() => caches.delete('bae-data-v1'));
    await page.reload();
    await page.getByText('Robin').first().waitFor();
    await openAlign();
    if ((await marks('milk')) !== all.milk) problems.push('loading halfway: feeds wait for a table that does not answer');
    if ((await marks('sleep')) !== 0) problems.push('loading halfway: the broken connection was not broken');
    broken.clear();
    for (let i = 0; i < 20 && (await marks('sleep')) !== all.sleep; i += 1) {
      await page.clock.fastForward('00:05');
      await page.waitForTimeout(200);
    }
    if (!all.sleep || (await marks('sleep')) !== all.sleep) problems.push(`loading halfway: ${await marks('sleep')} of ${all.sleep} sleeps after the connection came back`);
    await notice.waitFor({ state: 'detached' });
  }),
  check('Milk intake stays on today', async ({ page, db, tab }) => {
    await tab('Routine');
    const strip = page.getByRole('group', { name: /^Milk intake by day/ });
    await strip.waitFor();
    // The day named in the card's header, and the day whose bar fills most of the strip.
    const shows = async (when, date) => {
      await page.waitForTimeout(900);
      const words = new RegExp(`\\b${Number(date.slice(8))}\\b`);
      let picked;
      let bar;
      // On a slow machine the sideways move is still going after that wait, and the header follows the bar.
      for (let i = 0; i < 20; i += 1) {
        picked = await page.getByLabel('Jump to milk intake date').inputValue();
        bar = await strip.evaluate((el) => {
          const mid = el.getBoundingClientRect().left + el.clientWidth / 2;
          return [...el.children].find((c) => c.getBoundingClientRect().left <= mid && c.getBoundingClientRect().right > mid)?.getAttribute('aria-label');
        });
        if (picked === date && words.test(bar ?? '')) return;
        await page.waitForTimeout(200);
      }
      problems.push(`Milk intake ${when}: header on ${picked}, bar on ${bar}, expected ${date}`);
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
    await feedForm(page);
    await page.getByRole('button', { name: '120.0', exact: true }).click();
    await save(page);
    await saved('routine', before, (r) => r.formula_mL === 120 && !r.feed_duration_min && r.date === '2026-03-01' && r.time.startsWith('11:25'));
  }),
  check('the Feed button only starts the timer', async ({ page, db, saved }) => {
    const before = db.routine.length;
    await quick(page, 'Feed');
    const running = page.getByRole('button', { name: /^Feed in progress/ });
    await running.waitFor();
    await page.clock.fastForward('12:00');
    // Pressing Feed again keeps the same feed.
    await quick(page, 'Feed');
    await page.waitForTimeout(500);
    if (await page.locator('[data-bae-open-form]').count()) problems.push('the Feed button only starts the timer: the form opened');
    if (process.env.SHOT_FEED) await page.screenshot({ path: `${process.env.SHOT_FEED}-card.png` });
    await page.getByRole('button', { name: /^Finish the feed/ }).click();
    await page.getByRole('button', { name: '120.0', exact: true }).click();
    if (process.env.SHOT_FEED) await page.screenshot({ path: `${process.env.SHOT_FEED}-form.png` });
    await save(page);
    await saved('routine', before, (r) => r.formula_mL === 120 && r.feed_duration_min === 12 && r.time.startsWith('11:25'));
  }),
  check('cancel a feed', async ({ page, db }) => {
    const before = db.routine.length;
    const running = page.getByRole('button', { name: /^Feed in progress/ });
    // A mistaken press: gone at once.
    await quick(page, 'Feed');
    await page.getByRole('button', { name: /^Cancel the feed/ }).click();
    await running.waitFor({ state: 'detached' });
    // Timed for a while: asks first, and saves nothing.
    await feedForm(page);
    await page.getByRole('button', { name: '120.0', exact: true }).click();
    await page.getByRole('button', { name: 'Cancel feed', exact: true }).click();
    await page.getByText('I confirm I want to delete this record.').click();
    await page.getByRole('button', { name: 'Confirm & Delete' }).click();
    await running.waitFor({ state: 'detached' });
    if (db.routine.length !== before) problems.push('cancel a feed: a cancelled feed was saved');
  }),
  check('Feed in the + menu opens the form', async ({ page, db, tab, saved }) => {
    const before = db.routine.length;
    // Milestones has no log tiles of its own. Where a tab shows some, the + button steps aside.
    await tab('Milestones');
    await page.getByRole('button', { name: 'Quick log', exact: true }).click();
    await page.getByRole('dialog', { name: 'Quick log' }).getByRole('button', { name: 'Feed', exact: true }).click();
    await page.getByRole('button', { name: 'Start the feed timer' }).waitFor();
    await page.getByRole('button', { name: '120.0', exact: true }).click();
    await save(page);
    await saved('routine', before, (r) => r.formula_mL === 120 && !r.feed_duration_min && r.time.startsWith('11:25'));
  }),
  check('log a feed from Milk intake', async ({ page, db, tab, saved }) => {
    const before = db.routine.length;
    await tab('Routine');
    const log = page.getByRole('button', { name: 'Log a feed given', exact: true });
    await log.scrollIntoViewIfNeeded();
    if (process.env.SHOT_MILK) { await page.waitForTimeout(900); await page.screenshot({ path: `${process.env.SHOT_MILK}-card.png` }); }
    await log.click();
    await page.getByRole('button', { name: '120.0', exact: true }).click();
    await save(page);
    await saved('routine', before, (r) => r.formula_mL === 120 && r.date === '2026-03-01' && r.time.startsWith('11:25'));
    // A day before: the form opens on that day.
    await page.getByLabel('Jump to milk intake date').fill('2026-02-27');
    await page.getByRole('button', { name: 'Log a feed for 2026-02-27' }).click();
    if ((await page.getByLabel('Date', { exact: true }).inputValue()) !== '2026-02-27') problems.push('log a feed from Milk intake: the form is not on the day in view');
    await page.getByRole('button', { name: 'Close', exact: true }).last().click();
  }),
  check('log a planned feed once given', async ({ page, db, tab, saved }) => {
    const before = db.routine.length;
    await tab('Routine');
    await page.getByRole('button', { name: 'Add a planned feed for today' }).click();
    await page.getByLabel('Time', { exact: true }).fill('11:10');
    if (process.env.SHOT_MILK) await page.screenshot({ path: `${process.env.SHOT_MILK}-planned.png` });
    await page.getByRole('button', { name: 'Already given? Log the feed' }).click();
    await page.getByRole('button', { name: 'Start the feed timer' }).waitFor();
    await save(page);
    await saved('routine', before, (r) => r.formula_mL > 0 && r.date === '2026-03-01' && r.time.startsWith('11:10'));
  }),
  check('log a past feed', async ({ page, db, saved }) => {
    const before = db.routine.length;
    await feedForm(page);
    await page.getByLabel('Time', { exact: true }).fill('10:05');
    await page.clock.fastForward('02:00');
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
  check('asleep or awake on Overview', async ({ page, db, tab, saved }) => {
    const before = db.sleep.length;
    await page.locator('[data-sleep-state="awake"]').click();
    await page.getByRole('button', { name: /^Asleep for/ }).waitFor();
    await tab('Overview');
    await page.locator('[data-sleep-state="asleep"]').scrollIntoViewIfNeeded();
    await page.clock.fastForward('00:02');
    await page.waitForTimeout(300);
    if (await page.getByRole('button', { name: /^Asleep for/ }).count()) problems.push('asleep on Overview: the floating Asleep button is shown as well');
    await page.clock.fastForward('30:00');
    await page.locator('[data-sleep-state="asleep"]').click();
    await save(page);
    await saved('sleep', before, (r) => r.duration_min === 30);
    await tab('Overview');
    await quick(page, 'Previous day');
    await page.getByText('Yesterday', { exact: true }).first().waitFor();
    await quick(page, 'Back to today');
    await page.getByRole('button', { name: 'Back to today' }).waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Open Rhythms' }).click();
    await page.locator('#routine-rhythms').waitFor();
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
  check('delete a feed and restore it', async ({ page, db, tab, looksRight }) => {
    await tab('Routine');
    const feed = structuredClone(db.routine.find((r) => r.date === '2026-03-01' && r.time.startsWith('10:30')));
    const there = () => db.routine.find((r) => r.id === feed.id);
    await deleteRow(page, /^Delete .* 10:30$/);
    await until(() => !there());
    await page.getByRole('button', { name: /^Recently deleted/ }).click();
    await page.getByText('Deleted, 3 days left').waitFor();
    await looksRight('Recently deleted');
    if (process.env.SHOT_DELETED) { await page.getByRole('button', { name: /^Recently deleted/ }).scrollIntoViewIfNeeded(); await page.screenshot({ path: process.env.SHOT_DELETED }); }
    await page.getByRole('button', { name: /^Restore Bottle|^Restore Feed/ }).click();
    await until(there);
    const { created_at: _a, ...back } = there() ?? {};
    const { created_at: _b, ...was } = feed;
    if (Object.keys(was).some((k) => back[k] !== was[k])) problems.push(`restore a feed: came back as ${JSON.stringify(back)}`);
    await page.getByRole('button', { name: /^Edit .* 10:30$/ }).first().waitFor();
    await until(() => !db.entries.some((r) => r.payload?.__entry_type === 'deleted_record'));
    if (db.entries.some((r) => r.payload?.__entry_type === 'deleted_record')) problems.push('restore a feed: its copy is still kept');
  }),
  check('resume a saved nap', async ({ page, db, tab }) => {
    const nap = addNap(db);
    await page.reload();
    await tab('Routine');
    const before = db.sleep.length;
    await page.getByRole('button', { name: 'Resume the timer of nap 10:45' }).click();
    await page.getByText('Sleep timer running again, from 10:45.').waitFor();
    if (await page.getByRole('button', { name: /^Delete sleep entry .* 10:45$/ }).count()) problems.push('resume a saved nap: it is still listed as finished');
    if (process.env.SHOT_RESUMED) await page.screenshot({ path: process.env.SHOT_RESUMED });
    await page.clock.fastForward('20:00');
    await page.getByRole('button', { name: /^Asleep for/ }).click();
    await save(page);
    await until(() => nap().duration_min === 60);
    if (db.sleep.length !== before || nap().duration_min !== 60 || nap().remark !== 'Invented nap') problems.push(`resume a saved nap: ${db.sleep.length - before} added, saved ${JSON.stringify(nap())}`);
  }),
  check('resume a deleted nap, cancel it and resume again', async ({ page, db, tab }) => {
    const nap = addNap(db);
    await page.reload();
    await tab('Routine');
    await deleteRow(page, /^Delete sleep entry .* 10:45$/);
    await until(() => !nap());
    await page.getByRole('button', { name: /^Recently deleted/ }).click();
    await page.getByRole('button', { name: /^Resume Nap/ }).click();
    await page.getByText('Sleep timer running again, from 10:45.').waitFor();
    if (!nap()) problems.push('resume a deleted nap: the record did not come back');
    await page.locator('[aria-controls="routine-activity-body"]').first().click();
    await page.getByRole('button', { name: 'Cancel', exact: true }).first().click();
    await page.getByText('Cancelled timer, 3 days left').waitFor();
    if (nap()?.duration_min !== 20) problems.push('cancel a resumed nap: the saved nap changed');
    await page.getByRole('button', { name: /^Resume Nap/ }).click();
    await page.getByRole('button', { name: /^Asleep for/ }).waitFor();
  }),
  check('resume a saved feed', async ({ page, db, tab }) => {
    const row = { ...db.routine.find((r) => r.date === '2026-03-01' && r.time.startsWith('10:30')) };
    Object.assign(db.routine.find((r) => r.id === row.id), { feed_duration_min: 10 });
    await page.reload();
    await tab('Routine');
    const before = db.routine.length;
    await page.getByRole('button', { name: /^Resume the timer of .* 10:30$/ }).click();
    await page.getByText('Feed timer running again at 10 min.').waitFor();
    await page.clock.fastForward('05:00');
    await page.getByRole('button', { name: /^Finish the feed/ }).click();
    await page.getByRole('button', { name: 'Update entry' }).click();
    const now = () => db.routine.find((r) => r.id === row.id);
    await until(() => now().feed_duration_min === 15);
    if (db.routine.length !== before || now().feed_duration_min !== 15 || now().formula_mL !== 120 || !now().time.startsWith('10:30')) {
      problems.push(`resume a saved feed: ${db.routine.length - before} added, saved ${JSON.stringify(now())}`);
    }
    await page.getByRole('button', { name: /^Feed in progress/ }).waitFor({ state: 'detached' });
  }),
  check('resume a saved latch', async ({ page, db, tab }) => {
    const latch = { ...db.nursing[0], id: 700002, date: '2026-03-01', time: '10:40:00', sessionType: 'latch', method: null, side: 'left', durationMin: 10, leftDurationMin: 10, volumeMl: null, storageLocation: null, stashItemId: null, remark: null };
    db.nursing.push(latch);
    await page.reload();
    await tab('Nursing');
    const before = db.nursing.length;
    await page.getByRole('button', { name: 'Resume the timer of latch 10:40' }).click();
    await page.getByText('Latch timer running again at 10 min.').waitFor();
    await page.clock.fastForward('05:00');
    await page.getByRole('button', { name: /^Finish/ }).first().click();
    await page.locator('form button[type=submit]').last().click();
    const now = () => db.nursing.find((r) => r.id === latch.id);
    await until(() => now().durationMin === 15);
    if (db.nursing.length !== before || now().durationMin !== 15 || now().side !== 'left') problems.push(`resume a saved latch: ${db.nursing.length - before} added, saved ${JSON.stringify(now())}`);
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
