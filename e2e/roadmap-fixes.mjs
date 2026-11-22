// Roadmap fixes from the Compass, Studio and Marketplace test suites, on the
// local-only web build: wrong-PIN throttling (kid and parent, survives a reload,
// a grown-up can unlock a kid), the "behind schedule" prompt for a curriculum
// past its end date, spreadsheet import reading "30 min" and "Theme: Easy", and a
// review written before owning the curriculum turning verified when it lands.
// Run: `EXPO_PUBLIC_FREERANGE_LOCAL_ONLY=1 npx expo start --web --port 8094`, then
// `BASE_URL=http://localhost:8094 node e2e/roadmap-fixes.mjs` (W=390 H=844 for phone size).
import { ADA, click, clickLabel, day, expect, expectNot, fill, finish, goto, load, log, OUT, page, pin, run, scenario, seed, sleep, store, W, bodyText } from './compass-helpers.mjs';

const locks = () => page.evaluate(() => JSON.parse(localStorage.getItem('freerange-pinlock') ?? '{}').state?.locks ?? {});
const noSideScroll = async (label) => log(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${label}: no sideways scrolling`);
/** The countdown in "… try again in 0:27." as seconds. */
const shownSeconds = async () => {
  const m = (await bodyText()).match(/again in (\d+):(\d\d)/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const keyDisabled = (d) => page.evaluate((d) => {
  const el = [...document.querySelectorAll('[role="button"],button')].reverse().find((e) => e.offsetParent && e.innerText.trim() === d);
  return el ? el.getAttribute('aria-disabled') === 'true' || el.disabled === true : null;
}, d);
const wrongTimes = async (n, code) => { for (let i = 0; i < n; i++) { await pin(code); await sleep(500); } };

const AESOP = 'l-lib-aesop-for-children';

async function journeys() {
  await load(seed);

  scenario('Kid PIN: too many wrong tries rest the pad');
  await click('Kid mode');
  await expect("Who's learning today?");
  await click('Ada');
  await expect('Enter your secret code');
  await wrongTimes(3, '1111');
  await expect('Try again (2 tries left before a break)', 'warns before the break');
  await wrongTimes(2, '1111');
  await expect('Too many tries! Take a little break. You can try again in 0:', 'kid-friendly break message with a countdown');
  const first = await shownSeconds();
  log(first !== null && first <= 30 && first >= 27, `countdown starts near 0:30 (${first})`);
  log(await keyDisabled('1'), 'keypad is disabled during the break');
  // Tap the right code anyway (forcing clicks on the disabled keys).
  await page.evaluate(() => {
    for (const d of '1357') [...document.querySelectorAll('[role="button"],button')].reverse().find((e) => e.offsetParent && e.innerText.trim() === d)?.click();
  });
  await sleep(500);
  await expectNot('How are you feeling today?', 'even the right code waits for the break to end');
  await sleep(2100);
  const later = await shownSeconds();
  log(later !== null && later < first, `countdown counts down (${first} → ${later})`);
  await page.screenshot({ path: `${OUT}roadmap-${W}-kid-lock.png` });
  await noSideScroll('Kid PIN break');

  scenario('Kid PIN: the break survives a reload');
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(900);
  await click('Ada');
  await expect('Too many tries! Take a little break.', 'still resting after a reload');
  log((await locks())[ADA]?.rests === 1, 'the break is saved on this device');
  await page.keyboard.press('Escape');
  await sleep(300);

  scenario('Parent PIN: throttled too, with grown-up wording');
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(900);
  await click('Back to parent view');
  await expect('Parent PIN');
  await wrongTimes(5, '0000');
  await expect('Too many wrong PINs. Try again in 0:', 'parent break message with a countdown');
  // Skip the wait: end the break in storage, then reload (proves it's read back from the device).
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('freerange-pinlock'));
    s.state.locks.parent.lockedUntil = Date.now() - 1;
    localStorage.setItem('freerange-pinlock', JSON.stringify(s));
  });
  await page.reload({ waitUntil: 'networkidle0' });
  await sleep(900);
  await click('Back to parent view');
  await expectNot('Too many wrong PINs', 'break over after the time passes');
  await pin('2468');
  await expect('Family Flight Deck', 'right parent PIN works after the break');
  log(!(await locks()).parent, 'a right code clears the parent count');

  scenario('Settings: a grown-up unlocks a kid');
  await goto('/settings');
  await expect('Ada typed the wrong secret code too many times', 'Settings shows the locked kid');
  await page.screenshot({ path: `${OUT}roadmap-${W}-unlock.png` });
  await click('Unlock Ada');
  await expectNot('typed the wrong secret code too many times', 'unlocked');
  log(!(await locks())[ADA], 'Ada’s count is cleared');
  await goto('/today');
  await click('Kid mode');
  await click('Ada');
  await expectNot('Too many tries', 'no break after unlocking');
  await pin('1357');
  await expect('How are you feeling today?', 'Ada gets in with her code');

  scenario('Curriculum past its end date: behind schedule');
  const overdue = {
    ...seed,
    mode: { kind: 'parent' },
    curricula: [{ ...seed.curricula[0], startDate: day(-120), targetEndDate: day(-10), lessonsDone: 10, progress: { [ADA]: 10 } }],
  };
  await load(overdue);
  await goto('/learn');
  await expect('🗓️ Behind schedule', 'status says behind schedule');
  await expect('The end date (', 'explains the end date has passed');
  await expect('Behind schedule — extend the end date to', 'asks to extend the end date');
  const text = await bodyText();
  log(!/\b20(\.0)? a day\b|20 lessons a day|about 1\d\d? lessons a week/.test(text), 'no “every lesson due today” pace');
  log(/about 2 lessons a week/.test(text), 'keeps the usual pace (about 2 a week)');
  await page.screenshot({ path: `${OUT}roadmap-${W}-overdue.png` });
  await noSideScroll('Behind schedule');
  await click('Extend to');
  await expectNot('Behind schedule — extend the end date', 'prompt goes away once extended');
  const cur = (await store()).curricula[0];
  log(cur.targetEndDate > day(30), `end date moved later (${cur.targetEndDate})`);
  await expectNot('🗓️ Behind schedule', 'no longer past the end');

  scenario('Spreadsheet import: written minutes and themes named like levels');
  await page.evaluate((run) => localStorage.setItem('freerange-studio', JSON.stringify({ state: { profile: { name: `Maple Room ${run}`, bio: '', createdAt: new Date().toISOString() }, packages: [] }, version: 0 })), run);
  await goto('/studio/import?from=sheet');
  await page.evaluate((title, rows) => {
    const set = (label, text) => {
      const l = [...document.querySelectorAll('div,span')].filter((e) => e.offsetParent && e.childElementCount === 0 && e.innerText.trim() === label).at(-1);
      let n = l;
      for (let i = 0; i < 4 && n; i++) {
        const input = n.parentElement?.querySelector('input,textarea');
        if (input) {
          const proto = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, text);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          return;
        }
        n = n.parentElement;
      }
    };
    set('Curriculum title', title);
    set('Lesson rows', rows);
  }, `Timed ${run}`, ['Lesson\tMinutes\tSteps\tTheme: Easy steps\tEasier steps', 'Count\t30 min\tCount beans\tEasy-theme step\tEasier step', 'Skip\t1h 30m\tCount by 2s\t\t', 'Add\t45 minutes\tAdd\t\t'].join('\n'));
  await sleep(400);
  await expect('Preview: 3 lessons in 1 unit', 'rows parsed');
  await click('Create lesson plan');
  await expect('saved automatically');
  const pkg = await page.evaluate((t) => JSON.parse(localStorage.getItem('freerange-studio')).state.packages.find((p) => p.title === t), `Timed ${run}`);
  const ls = pkg?.units[0].lessons ?? [];
  log(ls.map((l) => l.minutes).join() === '30,90,45', `“30 min”, “1h 30m”, “45 minutes” read as minutes (${ls.map((l) => l.minutes).join()})`);
  log(ls[0]?.themes?.[0]?.theme === 'Easy' && ls[0]?.versions?.easier?.steps[0] === 'Easier step', 'a theme called “Easy” stays a theme next to the easier level');

  scenario('A review written before getting the curriculum turns verified when it lands');
  await goto(`/listing/${AESOP}`);
  await click('Write a review');
  await expect('won’t carry a verified-purchase badge', 'not owned yet, so no badge promised');
  await clickLabel('4 stars');
  await fill("What worked, what didn't, and who it's best for.", `Read these before we owned them ${run}.`);
  await click('Post review', { exact: true });
  await expect('4.0 · 1 review');
  await expectNot('Verified purchase', 'no badge before owning it');
  await click('Get it free', { exact: true });
  await expect('It’s in your library');
  await click('Later', { exact: true });
  await expect('Verified purchase', 'badge appears once it’s owned, without editing the review');
}

await finish(journeys, 'roadmap-fixes');
