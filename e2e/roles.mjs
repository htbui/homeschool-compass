// Roles on the device-only (local) web build: a family that sets up Studio becomes a family
// and a creator, switches between them in one tap (header on phones, sidebar on desktop),
// gets each role's own tabs and home, and the device remembers the last role. Organizer
// tools and program browsing explain they need an account. Kid mode stays separate:
// role areas are unreachable from it, and leaving it still needs the parent PIN.
// `BASE_URL=http://localhost:8096 node e2e/roles.mjs` (W=390 H=844 for phone size).
import { BASE, W, click, clickLabel, expect, expectNot, fill, finish, goTab, goto, has, load, log, OUT, page, pin, scenario, seed, sleep, store } from './compass-helpers.mjs';

const wide = W >= 900;
const roles = () => page.evaluate(() => JSON.parse(localStorage.getItem('freerange-roles') ?? '{}').state ?? {});
const tabs = () => page.evaluate(() => [...document.querySelectorAll('[role="tab"]')].filter((e) => e.offsetParent).map((e) => e.innerText.trim().split('\n').at(-1).trim()));
const switchTo = async (area, role) => {
  // Phones: the one-tap button in the header. Desktop: the role list in the sidebar.
  if (wide) await clickLabel(`Switch to ${role}`);
  else await click(`Switch to ${area}`);
  await sleep(800);
};

await finish(async () => {
  scenario('A family is only a family until it sets up Studio');
  await load(seed);
  await expect('Family Flight Deck');
  await expectNot('Switch to Studio', 'no role switcher with one role');
  await goto('/settings');
  await expect('Your roles');
  await expect('This copy of Freerange keeps everything on this device.', 'device-only wording for roles');
  log(!(await has('Organizer role')) && !(await page.$('[aria-label="Organizer role"]')), 'no organizer role offered on a device-only build');
  const famChecked = await page.$eval('[aria-label="Family role"]', (e) => e.getAttribute('aria-checked'));
  log(famChecked === 'true', 'family role is on');

  scenario('Creator onboarding reuses the Studio storefront setup');
  await click('Switch to Studio');
  await expect('Your creator profile');
  await fill('Maple Room Studio', `Maple Room ${W}`);
  await click('Open my Studio');
  await expect(`🎨 Maple Room ${W}`, 'Studio home after setup');
  log((await roles()).last === 'creator', 'creator is now the remembered role');
  log((await tabs()).join() === 'Studio,Sales,Payouts', `creator tabs in the ${wide ? 'sidebar' : 'phone bar'} (${await tabs()})`);
  await goTab('Payouts');
  await expect('Coming soon', 'payouts placeholder');
  await expect('Stripe Connect');
  await goTab('Sales');
  await expect('Sales & storefront');
  await expect('Open my storefront');
  await page.screenshot({ path: `${OUT}roles-${W}-creator.png` });

  scenario('Switching and remembering per device');
  await goto('/');
  log(/\/studio/.test(page.url()), `opens in Studio (${page.url().replace(BASE, '')})`);
  await goto('/studio');
  await switchTo('Compass', 'Family');
  await expect('Family Flight Deck', 'switched to the family home');
  log((await roles()).last === 'family', 'family remembered');
  log((await store()).mode.kind === 'parent', 'switching never enters kid mode');
  if (!wide) log((await tabs()).join() === 'Today,Plan,Marketplace,Compass,Community', 'family tabs are back');
  await goto('/');
  await expect('Family Flight Deck', 'reopens as family');
  await switchTo('Studio', 'Creator');
  await expect(`🎨 Maple Room ${W}`, 'one tap back to Studio');
  log((await store()).mode.kind === 'parent', 'still a grown-up, not kid mode');
  await goto('/');
  log(/\/studio/.test(page.url()), 'reopens in Studio');

  scenario('Organizer tools and programs need an account');
  await goto('/organizer');
  await expect('Organizer tools');
  await expect('Listing programs for other families needs a Freerange account', 'device-only organizer note');
  await goto('/programs');
  await expect('Programs come from organizers on Freerange', 'device-only programs note');
  await goto('/community');
  await expect('Programs near you', 'Community links to programs');

  scenario('Kid mode stays separate from roles');
  await goto('/today');
  await click('Kid mode');
  await click('Ben');
  await click('Happy');
  await expect('My day');
  for (const path of ['/studio', '/studio/sales', '/organizer', '/organizer/setup', '/programs', '/settings']) {
    await goto(path);
    const t = await page.evaluate(() => document.body.innerText);
    log(t.includes('Grown-up exit') && !t.includes('Sales & storefront') && !t.includes('Your roles') && !t.includes('Organizer tools'), `${path} → Ben’s own day`);
  }
  log((await store()).mode.kind === 'kid', 'still in kid mode');
  log(!(await has('Switch to Studio')) && !(await page.$('[aria-label="Switch to Creator"]')), 'no role switcher in kid mode');
  await click('Grown-up exit');
  await pin('1111');
  await expect('Try again', 'wrong parent PIN keeps kid mode');
  await sleep(600);
  await pin('2468');
  await expect('Family Flight Deck', 'parent PIN leaves kid mode to the family home');
  log((await store()).mode.kind === 'parent', 'back to grown-up mode');
  await page.screenshot({ path: `${OUT}roles-${W}-family.png` });
}, 'roles (local)');
