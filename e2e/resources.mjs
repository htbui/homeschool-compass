// The Resources tab on the device-only (local) web build: programs & benefits by state (a
// launch state, and one that isn't done yet), save, "Remind me" → an in-app notification, a
// family's own program entry, Add to plan (travel time, an edited subject split, kids) → the
// kid's day shows "at 1:00 PM · leave 12:40 PM" → the kid confirms "Did you go?" → hours split
// by subject in the records, noted family confirmed; a one-date program confirmed by the parent
// on Today; "Still happening?"; and the device-only wording for public listings. The tab sits
// inside Community (five tabs on phones, the same five in the desktop sidebar).
// `BASE_URL=http://localhost:8094 node e2e/resources.mjs` (W=390 H=844 for phone size).
import { BASE, W, click, clickLabel, expect, expectNot, finish, goto, has, load, log, OUT, page, pin, run, scenario, seed, sleep, store, TODAY, YESTERDAY } from './compass-helpers.mjs';

const wide = W >= 900;
const base = { ...seed, blocks: [], tasks: [], curricula: [], savedResources: [], resourceReminders: [], familyPrograms: [], planPrograms: [] };
const SOCCER = `Soccer ${run}`;
const NATURE = `Nature club ${run}`;
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date().getDay()];

/** Type into the visible input labelled `label` (the last one, so dialogs win). */
async function fillLabel(label, value) {
  const ok = await page.evaluate((l) => {
    const el = [...document.querySelectorAll(`input[aria-label="${l}"],textarea[aria-label="${l}"]`)].reverse().find((e) => e.offsetParent !== null);
    if (!el) return false;
    el.setAttribute('data-e2e-fill', '1');
    return true;
  }, label);
  if (!ok) throw new Error(`no input labelled "${label}"`);
  const h = await page.$('[data-e2e-fill="1"]');
  await h.evaluate((e) => { e.focus(); e.select?.(); e.removeAttribute('data-e2e-fill'); });
  await page.keyboard.press('Backspace');
  if (value) await page.keyboard.type(value);
  await sleep(150);
}
const clock = (min) => {
  const h = Math.floor(min / 60) % 24;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(min % 60).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};
const us = (key) => `${key.slice(5, 7)}/${key.slice(8, 10)}/${key.slice(0, 4)}`;
const selectedTab = () => page.evaluate(() => [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].filter((e) => e.offsetParent).map((e) => e.innerText.trim().split('\n').at(-1).trim()).filter((t) => /^[A-Za-z]+$/.test(t)).join());
// The app's tabs (one-word labels; the Segmented switchers inside screens are tabs too).
const tabs = () => page.evaluate(() => [...document.querySelectorAll('[role="tab"]')].filter((e) => e.offsetParent).map((e) => e.innerText.trim().split('\n').at(-1).trim()).filter((t) => /^[A-Za-z]+$/.test(t)));

// A session that already ended today (two hours ago), so "Did you go?" comes up.
const now = new Date();
const startMin = Math.max(0, now.getHours() * 60 + now.getMinutes() - 120);
const START = clock(Math.floor(startMin / 5) * 5);
const END = clock(Math.floor(startMin / 5) * 5 + 60);
const LEAVE = clock(Math.max(0, Math.floor(startMin / 5) * 5 - 20));

await finish(async () => {
  scenario('Resources lives in the Community tab');
  await load(base);
  await goto('/resources');
  await expect('Resources');
  log((await tabs()).join() === 'Today,Plan,Marketplace,Compass,Community', `still five tabs (${await tabs()})`);
  log((await selectedTab()) === 'Community', `Community is the selected tab (${await selectedTab()})`);
  await click('👪 Families & co-ops');
  await expect('Local families, co-ops, and field trips', 'the switcher goes to the families part');
  await click('🧭 Resources');
  await expect('What’s available to your family', 'and back to Resources');

  scenario('Programs & benefits for a launch state');
  await expect('Notice of intent to homeschool', 'Colorado’s own entries');
  await expect('Every Kid Outdoors', 'federal entries too');
  await expect('Last checked Nov', 'each entry says when it was last checked');
  await expect('high confidence');
  await clickLabel('Details for Notice of intent to homeschool');
  await expect('Who qualifies', 'details show who qualifies');
  await expect('Sources');
  await expect('ed.cde.state.co.us ↗', 'and its sources');
  await clickLabel('Save Notice of intent to homeschool');
  await expect('★ Saved');
  log((await store()).savedResources.includes('curated:co-notice-of-intent'), 'saved on the device');
  await click('★ Saved only');
  await expectNot('Every Kid Outdoors', 'saved-only hides the rest');
  await expect('Notice of intent to homeschool');
  await click('★ Saved only');
  await page.screenshot({ path: `${OUT}resources-${W}-benefits.png` });

  scenario('Remind me');
  const label = await page.evaluate(() => [...document.querySelectorAll('[aria-label^="Remind me about"]')].find((e) => e.offsetParent)?.getAttribute('aria-label'));
  log(!!label, `an entry with an upcoming date offers "Remind me" (${label})`);
  await clickLabel(label);
  const reminder = (await store()).resourceReminders[0];
  log(!!reminder && reminder.on >= TODAY, `reminder saved for ${reminder?.on} (shows from ${reminder?.remindOn})`);
  await expect('⏰ Reminder on', 'the button shows the reminder day');
  if (reminder.remindOn <= TODAY) {
    await expect('Reminder set: it’s in your notifications now');
    await goto('/notifications');
    await expect(`⏰`, 'an in-app notification');
    await expect(reminder.title.slice(0, 30));
    await click(reminder.title.slice(0, 30));
    await expect('What’s available to your family', 'tapping it opens Resources');
  } else {
    await expect('We’ll remind you on');
  }
  await goto('/resources');
  await clickLabel(`Cancel the reminder for ${reminder.title}`);
  await expect('Reminder cancelled.');
  log((await store()).resourceReminders.length === 0, 'reminder removed');

  scenario('Another state: federal + the law summary, with a "coming" note');
  await load({ ...base, family: { ...base.family, stateCode: 'NC', zip: '27601' } });
  await goto('/resources');
  await expect('North Carolina’s full list is coming');
  await expect('North Carolina: the law in brief', 'the state law summary');
  await expect('Every Kid Outdoors', 'federal entries');
  log(!(await has('Notice of intent to homeschool')), 'no Colorado entries');
  await page.screenshot({ path: `${OUT}resources-${W}-other-state.png` });

  scenario('Find & join on this device');
  await load(base);
  await goto('/resources?part=find');
  await expect('Programs come from organizers on Freerange, so they show only in the version with accounts', 'device-only wording for public listings');
  await expect('No programs in Colorado yet');

  scenario('A family’s own program → Add to plan');
  await click('Add a program you go to');
  await expect('It stays private to your family unless you share it');
  await fillLabel('Program name', SOCCER);
  await click(DAY, { exact: true });
  await fillLabel('Starts', START);
  await fillLabel('Ends', END);
  await fillLabel('Place', 'City Park field 3');
  await click('🔬 Science', { exact: true });
  await click('🏃 PE', { exact: true });
  await click('Save program', { exact: true });
  await expect('🔒 private: only your family sees it', 'saved privately');
  await expect('Hours count toward: 50% Science · 50% PE');
  await click('Add to plan');
  await expect(`Add “${SOCCER}” to your plan`);
  await click('🦖 Ben', { exact: true });
  await click('20 min', { exact: true });
  await click('⚽', { exact: true });
  await fillLabel('Science %', '60');
  await fillLabel('PE %', '40');
  await click('Add to plan', { exact: true });
  await expect('Added to your plan', 'added');
  const st = await store();
  const plan = st.planPrograms.find((p) => p.title === SOCCER);
  const blk = st.blocks.find((b) => b.programRef === plan?.id);
  log(!!plan && plan.childIds.join() === st.children[0].id && plan.travelMin === 20, 'plan entry for Ada with 20 min travel');
  log(blk && JSON.stringify(blk.split) === JSON.stringify([{ subject: 'science', percent: 60 }, { subject: 'pe', percent: 40 }]) && blk.startsOn === TODAY, `a rhythm block tagged with the edited split, from today (${JSON.stringify(blk?.split)})`);
  await goto('/resources?part=find');
  await expect(SOCCER, 'the entry shows in Find & join');
  await expect('✓ In your plan');
  await expect('Your family’s entry · 🔒 Private');

  scenario('The kid’s day shows it, and the kid confirms');
  await goto('/today');
  await expect(`📍 at ${START} · leave ${LEAVE}`, 'the parent’s agenda says when to leave');
  await click('Kid mode');
  await click('Ada');
  await pin('1357');
  await click('Okay');
  await expect(`${SOCCER} at ${START} · leave ${LEAVE}`, 'Ada’s day: at … · leave …');
  await expect(`Did you go to ${SOCCER.toLowerCase()} today?`, 'asked after the session');
  log(((await store()).hoursLogs ?? []).length === 0, 'no hours before anyone confirms');
  await click('Yes, I went!');
  await expect('You went! 🎉');
  const logs = (await store()).hoursLogs;
  log(logs.length === 2 && logs.every((l) => l.source === 'family_confirmed'), `hours logged as family confirmed (${logs.map((l) => `${l.subject}:${l.minutes}`)})`);
  log(logs.find((l) => l.subject === 'science')?.minutes === 36 && logs.find((l) => l.subject === 'pe')?.minutes === 24, 'split 60/40 → 36 + 24 min');
  await page.screenshot({ path: `${OUT}resources-${W}-kid.png` });
  await click('Grown-up exit');
  await pin('2468');
  await expect('Family Flight Deck');

  scenario('A one-date program confirmed by the parent on Today');
  await goto('/programs/mine/new');
  await fillLabel('Program name', NATURE);
  await click('One date', { exact: true });
  await fillLabel('Date', us(YESTERDAY));
  await fillLabel('Starts', '10:00 AM');
  await fillLabel('Ends', '11:30 AM');
  await fillLabel('Place', 'Nature center');
  await click('🔬 Science', { exact: true });
  await click('Save program', { exact: true });
  await click('Add to plan');
  await click('🦉 Ada', { exact: true });
  await click('Add to plan', { exact: true });
  await expect('Added to your plan');
  await goto('/today');
  await expect(`Did Ben go to ${NATURE} yesterday?`, 'Today asks the parent');
  await click('Yes, went', { exact: true });
  await expectNot(`Did Ben go to ${NATURE}`, 'answered');
  log(!(await has(`Did you go`)), 'nothing else waiting');

  scenario('Hours show in the records with their source');
  await goto('/records/hours');
  await expect('✓ family confirmed', 'each log notes who confirmed it');
  await expect('36 min');
  await expect('90 min', 'Ben’s 90 minutes of science');
  await expect('Programs: 1 h family confirmed', 'Ada’s program hours');
  await expect('Programs: 1.5 h family confirmed', 'Ben’s program hours');
  await goto('/compliance');
  await expect('Programs: 1 h family confirmed', 'Compass shows the source too');
  await page.screenshot({ path: `${OUT}resources-${W}-records.png` });

  scenario('Still happening?');
  const s = await store();
  await page.evaluate((st) => {
    const raw = JSON.parse(localStorage.getItem('freerange-v1'));
    raw.state.planPrograms = st.planPrograms.map((p) => (p.title.startsWith('Soccer') ? { ...p, lastConfirmedAt: new Date(Date.now() - 40 * 864e5).toISOString() } : p));
    localStorage.setItem('freerange-v1', JSON.stringify(raw));
  }, s);
  await goto('/resources?part=find');
  await expect(`Is “${SOCCER}” still happening?`, 'asked about a program not confirmed for 40 days');
  await click('Yes, still happening', { exact: true });
  await expectNot(`Is “${SOCCER}” still happening?`, 'answered');
  const p2 = (await store()).planPrograms.find((p) => p.title === SOCCER);
  log(Date.now() - Date.parse(p2.lastConfirmedAt) < 60_000 && !!p2.stillAskedAt, 'confirmed just now');
  const own = (await store()).familyPrograms.find((p) => p.title === SOCCER);
  log(Date.now() - Date.parse(own.lastConfirmedAt) < 60_000, 'the family’s entry is fresh again');

  scenario('Device-only: sharing needs an account');
  await goto(`/programs/${own.id}`);
  await expect('Sharing with other families needs an account', 'no sharing without an account');
  if (wide) log((await selectedTab()) === '', 'program pages sit above the tabs');
}, 'resources (local)');
