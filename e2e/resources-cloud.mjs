// The Resources tab with real accounts against the local Supabase stack: browsing programs by
// state with distance and filters (stale listings hidden), "Remind me", link-out sign-up,
// in-app sign-up (free, and paid through create-checkout's demo payments) → Expenses, Add to
// plan with the family's own split → the day shows it, the organizer's roster → marking
// attendance → the family's hours (organizer confirmed, split by the family's split), a
// family's own entry shared with families nearby (moderated first, no family name shown),
// reports on a program, and bookmarks on the server.
// Needs `npm run db:start` and the cloud web build: `npx expo start --web --port 8095`, then
// `BASE_URL=http://localhost:8095 node e2e/resources-cloud.mjs` (and again with W=390 H=844).
// Checkout only sends buyers back to http://localhost:8081 locally, so the return address is
// pointed there. CHECKOUT_FN_URL (optional) sends create-checkout to another copy of the
// function (e.g. this branch's, before the local stack serves it).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';

import { createClient } from '@supabase/supabase-js';
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE_URL ?? 'http://localhost:8081';
const W = Number(process.env.W ?? 1280);
const H = Number(process.env.H ?? 900);
const FN = process.env.CHECKOUT_FN_URL;
const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const PASSWORD = 'freerange-test-1';
const OUT = new URL('./screenshots/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n')
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const sql = (cmd) => execFileSync('docker', ['exec', '-i', 'supabase_db_freerange', 'psql', '-U', 'postgres', '-tAqc', cmd]).toString().trim();

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new' });
setTimeout(() => { console.log('WATCHDOG: timed out'); process.exit(2); }, 480000).unref();

let failures = 0;
let section = '';
const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (ok, label) => { console.log(`${ok ? 'PASS' : 'FAIL'} [${section}] ${label}`); if (!ok) failures++; };
const scenario = (name) => { section = name; console.log(`\n— ${name} (${W}×${H})`); };

const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayN = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
const TODAY = key(dayN(0));
const ALL = [0, 1, 2, 3, 4, 5, 6];
const yearsAgo = (n) => { const d = new Date(); d.setFullYear(d.getFullYear() - n); d.setDate(d.getDate() - 20); return key(d); };
const ADA = `ada-${run}`;
const BEN = `ben-${run}`;
const familySeed = (name) => ({
  family: { familyName: name, parentName: 'Robin Diaz', parentPin: '2468', stateCode: 'CO', zip: '80202', values: [], interests: [], schoolYearStart: key(dayN(-60)), schoolYearEnd: key(dayN(200)), schoolDays: ALL, createdAt: `${key(dayN(-7))}T09:00:00.000Z` },
  children: [
    { id: ADA, name: 'Ada', birthdate: yearsAgo(9), grade: '', avatar: '🦉', color: '#3D9970', learningDifferences: [], passions: [], soloToleranceMin: 15, sparks: 0 },
    { id: BEN, name: 'Ben', birthdate: yearsAgo(7), grade: '', avatar: '🦖', color: '#E07A5F', learningDifferences: [], passions: [], soloToleranceMin: 15, sparks: 0 },
  ],
  blocks: [], tasks: [], help: [], moods: [], evidence: [], hoursLogs: [], curricula: [], expenses: [], esaAnnualAward: 0,
  noi: { schoolYear: '2026–2027', parentName: 'Robin Diaz', address: '', district: '', superintendent: '', signature: '', checklist: {} },
  purchases: [], myListings: [], myReviews: [], helpfulVotes: [], localGifts: [], followedCreators: [], savedResources: [], resourceReminders: [], familyPrograms: [], planPrograms: [], mode: { kind: 'parent' },
});

/** A browser "device" with its own storage, plus helpers bound to it. */
async function device(name) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: W, height: H });
  page.setDefaultTimeout(15000);
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${name}: PAGEERROR ${e.message}`));
  await page.setRequestInterception(true);
  page.on('request', async (req) => {
    if (req.method() === 'POST' && req.url().includes('/functions/v1/create-checkout')) {
      let body = {};
      try {
        body = JSON.parse(req.postData() ?? '{}');
      } catch {
        return req.continue();
      }
      if (typeof body.returnUrl === 'string') body.returnUrl = body.returnUrl.replace(new URL(BASE).origin, 'http://localhost:8081');
      if (!FN) return req.continue({ postData: JSON.stringify(body) });
      const res = await fetch(FN, { method: 'POST', headers: { 'content-type': 'application/json', authorization: req.headers().authorization ?? '' }, body: JSON.stringify(body) });
      return req.respond({ status: res.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: await res.text() });
    }
    return req.continue();
  });
  const text = () => page.evaluate(() => document.body.innerText);
  const d = {
    page,
    ctx,
    text,
    async waitFor(t, ms = 15000) {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(300)) if ((await text()).includes(t)) return true;
      return false;
    },
    async expect(t, label = `shows "${t}"`, ms) { log(await d.waitFor(t, ms), `${name}: ${label}`); },
    async expectNot(t, label = `hides "${t}"`) {
      let ok = false;
      for (const end = Date.now() + 5000; Date.now() < end; await sleep(300)) if (!(await text()).includes(t)) { ok = true; break; }
      log(ok, `${name}: ${label}`);
    },
    async click(t, { exact = false } = {}) {
      for (const end = Date.now() + 8000; Date.now() < end; await sleep(300)) {
        const ok = await page.evaluate((t, exact) => {
          const el = [...document.querySelectorAll('[role],button,a,[tabindex]')].reverse().find((e) => e.offsetParent !== null && e.innerText && (exact ? e.innerText.trim() === t : e.innerText.trim().includes(t)) && e.getAttribute('aria-disabled') !== 'true' && !['tablist', 'radiogroup', 'main', 'dialog'].includes(e.getAttribute('role')));
          el?.click();
          return !!el;
        }, t, exact);
        if (ok) return sleep(500);
      }
      throw new Error(`[${section}] ${name}: nothing clickable with text "${t}"`);
    },
    async clickLabel(label) {
      for (const end = Date.now() + 8000; Date.now() < end; await sleep(300)) {
        const ok = await page.evaluate((l) => {
          const el = [...document.querySelectorAll(`[aria-label="${l}"]`)].reverse().find((e) => e.offsetParent !== null);
          el?.click();
          return !!el;
        }, label);
        if (ok) return sleep(500);
      }
      throw new Error(`[${section}] ${name}: nothing labelled "${label}"`);
    },
    async fill(label, value) {
      const h = await page.waitForFunction((l) => [...document.querySelectorAll(`input[aria-label="${l}"],textarea[aria-label="${l}"]`)].reverse().find((e) => e.offsetParent !== null), {}, label).catch(() => null);
      if (!h) throw new Error(`[${section}] ${name}: no input for "${label}"`);
      await h.evaluate((e) => { e.focus(); e.select?.(); });
      await page.keyboard.press('Backspace');
      if (value) await page.keyboard.type(value);
      await sleep(150);
    },
    store: () => page.evaluate(() => JSON.parse(localStorage.getItem('freerange-v1') ?? '{}').state ?? {}),
    async goto(path) { await page.goto(`${BASE}${path}`, { waitUntil: 'networkidle0' }); await sleep(900); },
    async seed(state) {
      await page.goto(BASE, { waitUntil: 'networkidle0' });
      await page.evaluate((state) => {
        localStorage.clear();
        if (state) localStorage.setItem('freerange-v1', JSON.stringify({ state, version: 0 }));
      }, state);
      await d.goto('/');
    },
  };
  return d;
}

// ───────────────────────────── Accounts and programs set up through the API

const api = () => createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
const must = (r) => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};
async function apiUser(email, roles) {
  const c = api();
  must(await c.auth.signUp({ email, password: PASSWORD, options: roles ? { data: { roles } } : undefined }));
  return c;
}
const ORG_EMAIL = `rorg-${run}@example.test`;
const FAM_EMAIL = `rfam-${run}@example.test`;
const org = await apiUser(ORG_EMAIL, ['organizer']);
const mod = await apiUser(`rmod-${run}@example.test`);
sql(`insert into public.app_admins (user_id) values ('${(await mod.auth.getUser()).data.user.id}') on conflict do nothing`);
must(await org.rpc('save_organizer_profile', { details: { displayName: `Rocky Mountain Nature Club ${run}`, nameKind: 'organization', phone: '(303) 555-0142', placeKind: 'public_place', placeName: 'Washington Park pavilion', city: 'Denver', stateCode: 'CO', zip: '80209', agreeConduct: true, agreeSafety: true } }));
const program = (p) => ({
  description: 'Outdoor science and games.', age_min: 5, age_max: 12,
  schedule: { kind: 'weekly', days: ALL, start: '06:00', end: '07:00', startsOn: key(dayN(-14)), every: 1 },
  location_kind: 'public_place', location_name: 'Washington Park pavilion', location_address: '701 S Franklin St', city: 'Denver', state_code: 'CO', zip: '80209',
  cost_cents: 0, cost_unit: 'free', signup_mode: 'in_app', signup_url: null, subject_split: [{ subject: 'science', percent: 50 }, { subject: 'pe', percent: 50 }], ...p,
});
async function listed(p) {
  const { id } = must(await org.from('programs').insert(program(p)).select('id').single());
  if (must(await org.rpc('submit_program', { pid: id })) !== 'published') must(await mod.rpc('decide_program', { pid: id, decision: 'approve' }));
  return id;
}
const FREE = `Nature club ${run}`;
const PAID = `Chess club ${run}`;
const LINK = `Swim team ${run}`;
const STALE = `Old pottery class ${run}`;
const freeId = await listed({ title: FREE });
const paidId = await listed({ title: PAID, cost_cents: 1200, cost_unit: 'per_session', subject_split: [{ subject: 'math', percent: 100 }] });
const linkId = await listed({ title: LINK, signup_mode: 'external_link', signup_url: 'https://example.com/swim-signup', subject_split: [{ subject: 'pe', percent: 100 }] });
const staleId = await listed({ title: STALE });
sql(`update public.programs set last_confirmed_at = now() - interval '120 days' where id = '${staleId}'`);

try {
  // ───────────────────────────── A family signs up
  scenario('A family signs in');
  const F = await device('family');
  await F.seed(familySeed(`Diaz Family ${run}`));
  await F.goto('/account');
  await F.click('Create account', { exact: true });
  await F.fill('Email', FAM_EMAIL);
  await F.fill('Password', PASSWORD);
  await F.click('Create account', { exact: true });
  await F.expect('☁️ Synced', 'family uploaded after sign-up', 20000);
  const fid = sql(`select m.family_id from family_members m join auth.users u on u.id = m.user_id where u.email = '${FAM_EMAIL}'`);
  log(/^[0-9a-f-]{36}$/.test(fid), 'family on the server');

  scenario('Browse by state, with distance and filters; stale listings hidden');
  await F.goto('/resources?part=find');
  await F.expect(FREE, 'an organizer’s listing in Colorado');
  await F.expect(PAID);
  await F.expect(LINK);
  await F.expect('within 25 mi', 'distance from the family’s ZIP');
  log(!(await F.text()).includes(STALE), 'a listing nobody confirmed in 90+ days is hidden');
  await F.click('Free only', { exact: true });
  await F.expectNot(PAID, 'free only hides paid programs');
  await F.click('Free only', { exact: true });
  await F.click('Everywhere', { exact: true });
  await F.expect(FREE);
  await F.page.screenshot({ path: `${OUT}resources-cloud-${W}-find.png` });
  await F.goto(`/programs/${staleId}`);
  await F.expect('hidden from browsing until someone does', 'its page still opens, flagged');

  scenario('Bookmarks and Remind me with an account');
  await F.goto('/resources');
  await F.clickLabel('Save Notice of intent to homeschool');
  for (let i = 0; i < 20 && sql(`select count(*) from resource_bookmarks where family_id = '${fid}'`) !== '1'; i++) await sleep(300);
  log(sql(`select ref from resource_bookmarks where family_id = '${fid}'`) === 'curated:co-notice-of-intent', 'saved to the account');
  const remind = await F.page.evaluate(() => [...document.querySelectorAll('[aria-label^="Remind me about"]')].find((e) => e.offsetParent)?.getAttribute('aria-label'));
  await F.clickLabel(remind);
  await F.expect('⏰ Reminder on', 'reminder set');
  for (let i = 0; i < 20 && !sql(`select data->'resourceReminders' from workspaces where family_id = '${fid}'`).includes('resourceId'); i++) await sleep(500);
  log(sql(`select data->'resourceReminders' from workspaces where family_id = '${fid}'`).includes('resourceId'), 'the reminder syncs to the family’s other devices');

  scenario('Link-out sign-up');
  await F.goto(`/programs/${linkId}`);
  await F.expect('Sign up on the organizer’s site', 'listing set to the organizer’s own sign-up');
  const opened = new Promise((resolve) => F.ctx.once('targetcreated', (t) => resolve(t)));
  await F.click('Sign up on the organizer’s site');
  const tab = await Promise.race([opened, sleep(8000).then(() => null)]);
  let url = '';
  for (let i = 0; tab && i < 20 && !/example\.com/.test(url); i++) { url = tab.url(); await sleep(300); }
  log(/example\.com\/swim-signup/.test(url), `opens the organizer’s page (${url})`);
  (await tab?.page())?.close().catch(() => {});

  scenario('Report a program');
  await F.click('🚩 Report');
  await F.expect('Report this program');
  await F.click('Misleading or not as described');
  await F.click('Send report', { exact: true });
  await F.expect('Thanks, we got it.');
  log(sql(`select count(*) from reports where target_kind = 'program' and target_id = '${linkId}'`) === '1', 'the report reached the moderators');
  await F.click('Done', { exact: true });

  scenario('In-app sign-up (free) → Add to plan with the family’s split');
  await F.goto(`/programs/${freeId}`);
  await F.click('Sign up in Freerange', { exact: true });
  await F.expect(`Sign up for “${FREE}”`);
  await F.click('Sign up', { exact: true });
  await F.expect('✓ Signed up: Ada, Ben', 'both kids signed up');
  log(sql(`select status || '|' || jsonb_array_length(kids) || '|' || family_label from program_signups where program_id = '${freeId}' and family_id = '${fid}'`) === 'active|2|Robin Diaz', 'roster entry on the server');
  await F.click('Add to plan');
  await F.expect(`Add “${FREE}” to your plan`);
  await F.fill('Science %', '25');
  await F.fill('PE %', '75');
  await F.click('Add to plan', { exact: true });
  await F.expect('Added to your plan');
  for (let i = 0; i < 20 && !sql(`select subject_split::text from program_signups where program_id = '${freeId}' and family_id = '${fid}'`).includes('25'); i++) await sleep(300);
  log(sql(`select subject_split::text from program_signups where program_id = '${freeId}' and family_id = '${fid}'`).includes('"percent": 25'), 'the family’s own split goes to the server for organizer-confirmed hours');
  await F.goto('/today');
  await F.expect('📍 at 6:00 AM', 'the session shows in the day');

  scenario('In-app sign-up (paid) through checkout → Expenses');
  await F.goto(`/programs/${paidId}`);
  await F.click('Sign up in Freerange', { exact: true });
  await F.click('🦖 Ben', { exact: true });
  await F.expect('Total: $12', 'priced per kid');
  await F.click('Sign up and pay $12', { exact: true });
  await F.expect('Signed up and paid $12', 'paid through checkout', 20000);
  await F.expect('demo payment');
  log(sql(`select status || '|' || demo || '|' || amount_cents from program_signups where program_id = '${paidId}' and family_id = '${fid}'`) === 'active|true|1200', 'paid on the server (demo payment, priced there)');
  const exp = (await F.store()).expenses.find((e) => e.category === 'classes');
  log(exp?.amount === 12 && exp.description.includes(PAID), `the fee is in Expenses (${exp?.description})`);
  await F.page.screenshot({ path: `${OUT}resources-cloud-${W}-paid.png` });

  // ───────────────────────────── The organizer marks attendance
  scenario('Organizer roster → attendance → the family’s hours');
  const O = await device('organizer');
  await O.seed(null);
  await O.goto('/account');
  await O.fill('Email', ORG_EMAIL);
  await O.fill('Password', PASSWORD);
  await O.click('Sign in', { exact: true });
  await sleep(1500);
  await O.goto('/organizer/rosters');
  await O.expect('Rosters & attendance');
  await O.click(FREE, { exact: true });
  await O.expect('2 kids signed up', 'roster for the free program');
  await O.expect('Robin Diaz', 'the family’s roster name');
  log(!(await O.text()).includes('80202') && !(await O.text()).includes(FAM_EMAIL), 'no address or email on the roster');
  const yesterday = dayN(-1).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  await O.click(yesterday, { exact: true });
  await O.page.evaluate(() => {
    // Mark Ada (the first kid on the list) as came.
    const chip = [...document.querySelectorAll('[role="checkbox"]')].find((e) => e.offsetParent && e.innerText.includes('Not marked'));
    chip?.click();
  });
  await sleep(300);
  await O.click('Save attendance', { exact: true });
  await O.expect('1 of 2 came', 'saved');
  log(sql(`select count(*) filter (where present) || '/' || count(*) from program_attendance where program_id = '${freeId}'`) === '1/2', 'attendance on the server');
  await O.page.screenshot({ path: `${OUT}resources-cloud-${W}-roster.png` });

  await F.goto('/resources');
  for (let i = 0; i < 20 && !(await F.store()).hoursLogs?.some((l) => l.source === 'organizer_confirmed'); i++) await sleep(500);
  const orgLogs = (await F.store()).hoursLogs.filter((l) => l.source === 'organizer_confirmed');
  log(orgLogs.length === 2 && orgLogs.find((l) => l.subject === 'science')?.minutes === 15 && orgLogs.find((l) => l.subject === 'pe')?.minutes === 45, `organizer-confirmed hours split by the family’s split (${orgLogs.map((l) => `${l.subject}:${l.minutes}`)})`);
  await F.goto('/records/hours');
  await F.expect('✓ organizer confirmed', 'records note the source');
  await F.expect('Programs: 1 h organizer confirmed');

  // ───────────────────────────── A family's own entry, shared
  scenario('A family’s own entry, shared with families nearby');
  await F.goto('/programs/mine/new');
  const OWN = `Library Lego club ${run}`;
  await F.fill('Program name', OWN);
  await F.click('Flexible', { exact: true });
  await F.fill('When it happens', 'Most Thursday afternoons');
  await F.fill('Place', 'Central Library');
  await F.fill('ZIP code (optional)', '80204');
  await F.click('Save program', { exact: true });
  await F.expect('🔒 private: only your family sees it');
  await F.click('Share with families nearby', { exact: true });
  await F.expect('Sent to Freerange moderators', 'sharing goes to a moderator first');
  const shared = sql(`select id || '|' || status || '|' || lister_kind from programs where title = '${OWN}'`);
  log(/\|pending_review\|family$/.test(shared), `shared copy waiting for review (${shared})`);
  const sharedId = shared.split('|')[0];
  const V = await device('visitor');
  await V.seed(familySeed(`Visitors ${run}`));
  await V.goto('/resources?part=find');
  await V.expect(FREE);
  log(!(await V.text()).includes(OWN), 'not public before a moderator approves it');
  must(await mod.rpc('decide_program', { pid: sharedId, decision: 'approve' }));
  await V.goto('/resources?part=find');
  await V.expect(OWN, 'public once approved');
  await V.expect('by A Freerange family', 'without the family’s name');
  log(!(await V.text()).includes('Diaz'), 'the family stays anonymous');
  await F.goto('/resources?part=find');
  await F.expect('Shared with families nearby', 'the family sees it’s shared');
} catch (e) {
  failures++;
  console.log(`FAIL [${section}] ${e.message}`);
}

const relevant = errors.filter((e) => !/DevTools|Download the React|Failed to load resource/.test(e));
console.log(`\n${failures ? `❌ ${failures} failure(s)` : '✅ all resources (cloud) scenarios passed'} · console errors: ${relevant.length}`);
for (const e of relevant.slice(0, 10)) console.log('  ', e.slice(0, 300));
await browser.close();
process.exit(failures || relevant.length ? 1 : 0);
