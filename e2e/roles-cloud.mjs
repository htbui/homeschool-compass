// Roles, organizers, programs and credentials with real accounts against the local
// Supabase stack: picking roles at sign-up, the organizer onboarding gate (Basic tier),
// creating a program → moderation → public listing, a credential upload → moderator
// approval → badge → expiry, switching roles and remembering the last one per device,
// changing roles in Settings, and kid mode staying separate.
// Needs `npm run db:start` and the cloud web build: `npx expo start --web --port 8097`, then
// `BASE_URL=http://localhost:8097 node e2e/roles-cloud.mjs` (and again with W=390 H=844).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createClient } from '@supabase/supabase-js';
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE_URL ?? 'http://localhost:8081';
const W = Number(process.env.W ?? 1280);
const H = Number(process.env.H ?? 900);
const wide = W >= 900;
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

// A small credential document to upload.
const DOC = join(tmpdir(), `bg-check-${run}.pdf`);
writeFileSync(DOC, '%PDF-1.4\n% Freerange e2e background check\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');

const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayN = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
const us = (d) => `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}/${d.getFullYear()}`;
const ALL = [0, 1, 2, 3, 4, 5, 6];
const yearsAgo = (n) => { const d = new Date(); d.setFullYear(d.getFullYear() - n); d.setDate(d.getDate() - 20); return key(d); };
const familySeed = (name) => ({
  family: { familyName: name, parentName: 'Robin Diaz', parentPin: '2468', stateCode: 'CO', zip: '80202', values: [], interests: [], schoolYearStart: key(dayN(-60)), schoolYearEnd: key(dayN(200)), schoolDays: ALL, createdAt: `${key(dayN(-7))}T09:00:00.000Z` },
  children: [{ id: `kid-${run}`, name: 'Ben', birthdate: yearsAgo(6), grade: '', avatar: '🦖', color: '#3D9970', learningDifferences: [], passions: [], soloToleranceMin: 15, sparks: 0 }],
  blocks: [], tasks: [], help: [], moods: [], evidence: [], hoursLogs: [], curricula: [], expenses: [], esaAnnualAward: 0,
  noi: { schoolYear: '2026–2027', parentName: 'Robin Diaz', address: '', district: '', superintendent: '', signature: '', checklist: {} },
  purchases: [], myListings: [], myReviews: [], helpfulVotes: [], localGifts: [], followedCreators: [], mode: { kind: 'parent' },
});

/** A browser "device" with its own storage, plus helpers bound to it. */
async function device(name) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: W, height: H });
  page.setDefaultTimeout(15000);
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${name}: PAGEERROR ${e.message}`));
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
      for (const end = Date.now() + 4000; Date.now() < end; await sleep(300)) if (!(await text()).includes(t)) { ok = true; break; }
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
    roles: () => page.evaluate(() => JSON.parse(localStorage.getItem('freerange-roles') ?? '{}').state ?? {}),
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
    path: () => new URL(page.url()).pathname,
    async pin(digits) { for (const c of digits) await d.click(c, { exact: true }); await sleep(300); },
  };
  return d;
}

/** Sign up on the account screen, picking roles on the form. */
async function signUp(d, email, pick) {
  await d.goto('/account');
  await d.click('Create account', { exact: true });
  await d.fill('Email', email);
  await d.fill('Password', PASSWORD);
  await pick();
  await d.click('Create account', { exact: true });
}
async function signIn(d, email) {
  await d.goto('/account');
  await d.fill('Email', email);
  await d.fill('Password', PASSWORD);
  await d.click('Sign in', { exact: true });
  await sleep(1500);
}
const chipOn = (d, label) => d.page.evaluate((l) => [...document.querySelectorAll('[role="checkbox"],[role="radio"]')].find((e) => e.offsetParent && e.innerText.trim() === l)?.getAttribute('aria-checked'), label);
const uidOf = (email) => sql(`select id from auth.users where email = '${email}'`);

async function organizerProfile(d, name) {
  await d.fill('Organization name', name);
  await d.fill('Phone', '(303) 555-0142');
  await d.fill('Meeting place', 'Washington Park pavilion');
  await d.fill('City', 'Denver');
  await d.click('Choose a state…');
  await d.click('Colorado', { exact: true });
  await d.fill('ZIP code (optional)', '80209');
}

const PROGRAM = `Nature club ${run}`;
const ORG_EMAIL = `org-${run}@example.test`;
const MOD_EMAIL = `rmod-${run}@example.test`;
const ALL_EMAIL = `all-${run}@example.test`;

try {
  // ───────────────────────────── Sign-up as an organizer
  scenario('Sign-up asks which roles');
  const O = await device('organizer');
  await O.seed(null);
  await O.goto('/account');
  await O.click('Create account', { exact: true });
  await O.expect('I’m here as…');
  log((await chipOn(O, '👪 A parent or family')) === 'true', 'family is picked by default');
  await O.click('All of these', { exact: true });
  log((await chipOn(O, '📣 An event organizer')) === 'true' && (await chipOn(O, '🎨 A curriculum creator')) === 'true', '"All of these" picks every role');
  await O.click('All of these', { exact: true });
  log((await chipOn(O, '📣 An event organizer')) === 'false', 'and unpicks them again');
  await signUp(O, ORG_EMAIL, async () => {
    await O.click('📣 An event organizer', { exact: true });
    await O.click('👪 A parent or family', { exact: true });
  });
  await O.expect('Become a Freerange organizer', 'an organizer-only sign-up goes straight to organizer onboarding', 20000);
  log(JSON.stringify((await O.roles()).accountRoles) === '["organizer"]', `roles saved on the account (${JSON.stringify((await O.roles()).accountRoles)})`);
  log(sql(`select string_agg(role, ',') from account_roles where user_id = '${uidOf(ORG_EMAIL)}'`) === 'organizer', 'server has just the organizer role');

  scenario('Organizer onboarding gate');
  await O.goto('/organizer');
  await O.expect('Become a Freerange organizer', 'the organizer area opens on the profile until it is set up');
  await O.click('An organization', { exact: true });
  await O.expect('Still needed:', 'save is blocked until the basics are there');
  await O.expect('agreeing to the code of conduct');
  await organizerProfile(O, `Rocky Mountain Nature Club ${run}`);
  await O.expect('DRAFT, pending legal review', 'policies marked as drafts');
  await O.click('Read the organizer code of conduct');
  await O.expect('Be who you say you are', 'the code of conduct can be read before agreeing');
  await O.clickLabel('I agree to the organizer code of conduct');
  await O.expect('agreeing to the child-safety policy', 'still needs the child-safety policy');
  await O.clickLabel('I agree to the child-safety policy');
  await O.expectNot('Still needed:', 'nothing missing');
  await O.click('Save and continue', { exact: true });
  await O.expect('Your programs', 'organizer home after onboarding');
  await O.expect('Organizer basics complete');
  await O.expect('Email confirmed', 'precise badge: email');
  log(!/trusted/i.test(await O.text()), 'no vague "trusted" badge anywhere');
  const orgTabs = await O.page.evaluate(() => [...document.querySelectorAll('[role="tab"]')].filter((e) => e.offsetParent).map((e) => e.innerText.trim().split('\n').at(-1)));
  log(orgTabs.join() === 'Programs,Rosters,Verification', `organizer tabs (${orgTabs})`);
  await O.click('Rosters');
  await O.expect('No in-app sign-ups yet', 'rosters explain in-app sign-ups (e2e/resources-cloud.mjs covers the roster itself)');

  scenario('Program creation → moderation → public');
  await O.goto('/organizer');
  await O.click('New program');
  await O.fill('Program name', PROGRAM);
  await O.fill('Description', 'Outdoor science and play every week.');
  await O.fill('Youngest age', '6');
  await O.fill('Oldest age (optional)', '12');
  await O.expect('Still needed:', 'a new program needs its day and sign-up link');
  await O.click('Wed', { exact: true });
  await O.click('Every 2 weeks', { exact: true });
  await O.click('Paid per session', { exact: true });
  await O.fill('Price', '15');
  await O.fill('Sign-up page', 'https://example.com/nature-signup');
  await O.click('🔬 Science', { exact: true });
  await O.click('🏃 PE', { exact: true });
  log((await O.page.$eval('input[aria-label="Science %"]', (e) => e.value)) === '50', 'subject split starts even (50/50)');
  await O.fill('Science %', '60');
  await O.expect('subject percents that add up to 100 (now 110)', 'split has to add up to 100');
  await O.fill('PE %', '40');
  await O.expectNot('Still needed:');
  log((await O.page.$eval('input[aria-label="Place"]', (e) => e.value)) === 'Washington Park pavilion', 'the meeting place comes from the organizer profile');
  await O.click('Save draft', { exact: true });
  await O.expect('Edit program', 'saved as a draft');
  await O.goto('/organizer');
  await O.expect(PROGRAM);
  await O.expect('Every 2 weeks on Wed', 'weekly recurrence shown');
  await O.expect('$15 per session');
  await O.click('List it', { exact: true });
  await O.expect('Sent to Freerange moderators', 'first listing goes to the moderation queue');
  await O.expect('Waiting for review');
  const row = sql(`select status || '|' || signup_mode || '|' || (subject_split::text) || '|' || (schedule->>'every') from programs where title = '${PROGRAM}'`);
  log(row.startsWith('pending_review|external_link|') && row.includes('"percent": 60') && row.endsWith('|2'), `stored for the Resources tab (${row})`);

  const A = await device('visitor');
  // A family browsing, signed out (programs are public).
  await A.seed(familySeed(`Visitors ${run}`));
  await A.goto('/programs');
  await A.click('Everywhere', { exact: true });
  await A.expect('Classes, clubs and camps from local organizers', 'programs browse opens on a signed-out device');
  log(!(await A.text()).includes(PROGRAM), 'not public while waiting for review');

  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
  const { error: modErr } = await sb.auth.signUp({ email: MOD_EMAIL, password: PASSWORD });
  if (modErr) throw modErr;
  sql(`insert into public.app_admins (user_id) values ('${uidOf(MOD_EMAIL)}') on conflict do nothing`);
  const M = await device('moderator');
  await M.seed(null);
  await signIn(M, MOD_EMAIL);
  await M.goto('/moderation');
  await M.click('📣 Programs');
  await M.expect(PROGRAM, 'the program is in the moderation queue');
  await M.expect('First listing');
  await M.expect('(303) 555-0142', 'moderators see the organizer’s phone');
  await M.fill('Note to the organizer (kept with the decision)', 'Welcome!');
  await M.click('Approve and list', { exact: true });
  await M.expectNot(PROGRAM, 'approved programs leave the queue');

  await A.goto('/programs');
  await A.click('Everywhere', { exact: true });
  await A.expect(PROGRAM, 'approved program is public');
  await A.expect('Organizer basics complete', 'with the organizer’s precise badges');
  await A.click(PROGRAM);
  await A.expect('Sign up on the organizer’s site', 'sign-up link mode');
  await A.expect('Suggested hours: 60% Science · 40% PE');
  await A.expect('Ages 6–12');
  await A.page.screenshot({ path: `${OUT}roles-cloud-${W}-program.png` });
  await O.goto('/organizer');
  await O.expect('✓ Listed', 'organizer sees it listed');

  scenario('Credential upload → approval → badge → expiry');
  await O.goto('/organizer/verification');
  await O.expect('Identity verified');
  await O.expect('Coming soon', 'ID checks are a clear stub');
  await O.clickLabel('Upload Background check');
  await O.fill('Issued by', `Sterling Volunteers ${run}`);
  await O.fill('Expires on', us(dayN(365)));
  await O.expect('Still needed: the document');
  const [chooser] = await Promise.all([O.page.waitForFileChooser(), O.click('Choose a file')]);
  await chooser.accept([DOC]);
  await O.expect(`bg-check-${run}.pdf`, 'file picked');
  await O.click('Send for review', { exact: true });
  await O.expect('Waiting for review', 'credential waits for a moderator');
  const path = sql(`select file_path from organizer_credentials where user_id = '${uidOf(ORG_EMAIL)}' and status = 'pending'`);
  log(path.startsWith(`${uidOf(ORG_EMAIL)}/`), 'stored in the organizer’s own folder');
  log(sql(`select public from storage.buckets where id = 'organizer-credentials'`) === 'f', 'the bucket is private');
  const anonRes = await fetch(`${SUPABASE_URL}/storage/v1/object/public/organizer-credentials/${path}`);
  log(!anonRes.ok, 'the file has no public address');

  await M.goto('/moderation');
  await M.click('📄 Credentials');
  await M.expect(`Sterling Volunteers ${run}`, 'credential in the moderators’ queue');
  const opened = new Promise((resolve) => M.ctx.once('targetcreated', (t) => resolve(t)));
  await M.click('Open the document');
  const target = await Promise.race([opened, sleep(8000).then(() => null)]);
  let fileOk = false;
  if (target) {
    for (let i = 0; i < 20 && !fileOk; i++) { fileOk = /organizer-credentials/.test(target.url()) && /token=/.test(target.url()); if (!fileOk) await sleep(300); }
    (await target.page())?.close().catch(() => {});
  }
  log(fileOk, 'moderator opens the private file through a signed link');
  await M.click('Approve badge', { exact: true });
  await M.expectNot(`Sterling Volunteers ${run}`, 'approved credentials leave the queue');

  await O.goto('/organizer/verification');
  await O.expect('Background check on file', 'badge shows after approval');
  await O.expect('✓ Approved');
  await A.goto('/programs');
  await A.click('Everywhere', { exact: true });
  await A.expect('Background check on file', 'families see the new badge');

  sql(`update organizer_credentials set issued_on = null, expires_on = public.us_today() - 1 where file_path = '${path}'`);
  await O.goto('/organizer/verification');
  await O.expect('Expired: upload a new one', 'expired credentials ask for a new upload');
  await O.expectNot('Background check on file', 'the badge drops off on its own');
  await A.goto('/programs');
  await A.click('Everywhere', { exact: true });
  await A.expect(PROGRAM);
  await A.expectNot('Background check on file', 'and families no longer see it');

  // ───────────────────────────── Several roles: switching and remembering
  scenario('All roles: setup, switching and remembering');
  const F = await device('multi');
  await F.seed(familySeed(`Diaz Family ${run}`));
  await F.expect('Family Flight Deck');
  await signUp(F, ALL_EMAIL, () => F.click('All of these', { exact: true }));
  await F.expect('☁️ Synced', 'a family picking every role keeps its family on sign-up', 20000);
  log(JSON.stringify((await F.roles()).accountRoles) === '["family","creator","organizer"]', 'all three roles saved');
  await F.expect('Finish setting up', 'the setups for the other roles are offered');
  await F.expect('Set up your storefront');
  await F.click('Set up your organizer profile');
  await F.expect('Become a Freerange organizer');
  await F.click('Me, by name', { exact: true });
  await F.fill('Your real name', 'Robin Diaz');
  await F.fill('Phone', '720-555-0199');
  await F.click('A service area', { exact: true });
  await F.fill('Area you serve', 'Boulder County');
  await F.clickLabel('I agree to the organizer code of conduct');
  await F.clickLabel('I agree to the child-safety policy');
  await F.click('Save and continue', { exact: true });
  await F.expect('Your programs');
  log((await F.roles()).last === 'organizer', 'organizer remembered');
  await F.goto('/');
  log(F.path().startsWith('/organizer'), `reopens in the organizer area (${F.path()})`);

  // Three roles: a menu (header) on phones, the sidebar list on desktop.
  if (wide) await F.clickLabel('Switch to Family');
  else {
    await F.clickLabel('Switch role, now Organizer');
    await F.expect('Switch role');
    await F.clickLabel('Switch to Family');
  }
  await F.expect('Family Flight Deck', 'one switch back to the family home');
  log((await F.store()).mode.kind === 'parent', 'switching never enters kid mode');
  await F.goto('/');
  await F.expect('Family Flight Deck', 'reopens as family');
  if (wide) await F.clickLabel('Switch to Creator');
  else {
    await F.clickLabel('Switch role, now Family');
    await F.clickLabel('Switch to Creator');
  }
  await F.expect('Your creator profile', 'creator role opens the storefront setup the first time');
  await F.fill('Creator or shop name', `Diaz Makes ${run}`);
  await F.click('Open my Studio', { exact: true });
  await F.expect(`🎨 Diaz Makes ${run}`);
  await F.goto('/');
  log(F.path().startsWith('/studio'), 'reopens in Studio');

  scenario('Kid mode stays separate');
  await F.goto('/today');
  await F.click('Kid mode');
  await F.click('Ben');
  await F.click('Happy');
  for (const p of ['/organizer', '/studio', '/settings', '/programs']) {
    await F.goto(p);
    const t = await F.text();
    log(t.includes('Grown-up exit') && !t.includes('Your programs') && !t.includes('Your roles'), `${p} → kid’s day`);
  }
  log(!(await F.page.$('[aria-label^="Switch role"]')) && !(await F.page.$('[aria-label="Switch to Organizer"]')), 'no role switcher in kid mode');
  await F.click('Grown-up exit');
  await F.pin('1111');
  await F.expect('Try again', 'wrong PIN keeps kid mode');
  await sleep(600);
  await F.pin('2468');
  await F.expect('Family Flight Deck', 'parent PIN leaves kid mode');

  scenario('Roles change in Settings');
  await F.goto('/settings');
  await F.expect('Your roles');
  await F.clickLabel('Creator role');
  for (let i = 0; i < 20 && sql(`select count(*) from account_roles where user_id = '${uidOf(ALL_EMAIL)}'`) !== '2'; i++) await sleep(300);
  log(sql(`select string_agg(role, ',' order by role) from account_roles where user_id = '${uidOf(ALL_EMAIL)}'`) === 'family,organizer', 'removing a role saves on the server');
  log(JSON.stringify((await F.roles()).accountRoles) === '["family","organizer"]', 'and on the device');
  await F.goto('/today');
  if (!wide) await F.expect('Switch to Organizer', 'with two roles the header switches in one tap');
  else log(!!(await F.page.$('[aria-label="Switch to Organizer"]')) && !(await F.page.$('[aria-label="Switch to Creator"]')), 'sidebar lists only the roles held');

  // The organizer-only account adds the family role later.
  await O.goto('/settings');
  await O.expect('Your roles', 'organizer-only accounts have Settings too');
  await O.clickLabel('Family role');
  for (let i = 0; i < 20 && !(await O.roles()).accountRoles?.includes('family'); i++) await sleep(300);
  await O.goto('/organizer');
  if (wide) log(!!(await O.page.$('[aria-label="Switch to Family"]')), 'family appears in the sidebar');
  else await O.expect('Set up a family', 'adding the family role offers its setup');
  // Dropping the organizer role takes its programs off the public list.
  await O.goto('/settings');
  await O.clickLabel('Organizer role');
  for (let i = 0; i < 20 && (await O.roles()).accountRoles?.includes('organizer'); i++) await sleep(300);
  await A.goto('/programs');
  await A.click('Everywhere', { exact: true });
  await A.expectNot(PROGRAM, 'programs of someone who dropped the organizer role are hidden');
  await O.page.screenshot({ path: `${OUT}roles-cloud-${W}-settings.png` });
} catch (e) {
  failures++;
  console.log(`FAIL [${section}] ${e.message}`);
}

const relevant = errors.filter((e) => !/DevTools|Download the React|Failed to load resource/.test(e));
console.log(`\n${failures ? `❌ ${failures} failure(s)` : '✅ all roles (cloud) scenarios passed'} · console errors: ${relevant.length}`);
for (const e of relevant.slice(0, 10)) console.log('  ', e.slice(0, 300));
await browser.close();
process.exit(failures || relevant.length ? 1 : 0);
