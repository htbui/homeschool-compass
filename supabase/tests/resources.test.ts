/// <reference types="node" />
// The Resources tab on the server: families' own program entries (private until shared, then
// moderated), browsing with distance and staleness, "Still happening?", reports on programs,
// in-app sign-ups (free, and paid through the service-role checkout path), organizers'
// rosters and attendance → hours (organizer confirmed), and bookmarks. Row-level security:
// families see only their own sign-ups, attendance and bookmarks; organizers only their own
// programs' rosters.
import { execFileSync } from 'node:child_process';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:55421';
const KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

const anon = () => createClient(URL, KEY, { auth: { persistSession: false } });
async function user(name: string, roles?: string[]): Promise<SupabaseClient> {
  const c = anon();
  const { error } = await c.auth.signUp({ email: `${name}-${run}@example.test`, password: 'test-password-1', options: roles ? { data: { roles } } : undefined });
  if (error) throw error;
  return c;
}
const ok = <T,>(r: { data: T; error: unknown }) => {
  if (r.error) throw r.error;
  return r.data;
};
const uidOf = async (c: SupabaseClient) => (await c.auth.getUser()).data.user!.id;
const sql = (q: string) => execFileSync('docker', ['exec', '-i', 'supabase_db_freerange', 'psql', '-U', 'postgres', '-tAqc', q]).toString().trim();
async function family(c: SupabaseClient, name: string, zip = '80202'): Promise<string> {
  const fid = (ok(await c.rpc('create_family', { family_name: `${name} ${run}`, initial_data: {} })) as { family_id: string }[])[0].family_id;
  ok(await c.from('family_locations').insert({ family_id: fid, zip5: zip }));
  return fid;
}
const day = (n: number) => sql(`select (public.us_today() + ${n})::text`);

const profile = { displayName: `Nature Club ${run}`, nameKind: 'organization', phone: '(303) 555-0142', placeKind: 'public_place', placeName: 'Washington Park pavilion', city: 'Denver', stateCode: 'CO', zip: '80209', agreeConduct: true, agreeSafety: true };
const program = (p: Record<string, unknown> = {}) => ({
  title: `Program ${run}`, description: 'Outdoor science.', age_min: 5, age_max: 12,
  // Meets every day, so any recent date works for attendance.
  schedule: { kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6], start: '09:00', end: '10:00', startsOn: day(-20), every: 1 },
  location_kind: 'public_place', location_name: 'Washington Park pavilion', location_address: '701 S Franklin St', city: 'Denver', state_code: 'CO', zip: '80209',
  cost_cents: 0, cost_unit: 'free', signup_mode: 'in_app', signup_url: null,
  subject_split: [{ subject: 'science', percent: 50 }, { subject: 'pe', percent: 50 }], ...p,
});

let famA: SupabaseClient, famB: SupabaseClient, famC: SupabaseClient, org: SupabaseClient, org2: SupabaseClient, mod: SupabaseClient;
let fidA: string, fidB: string, fidC: string;
let free: string; // an organizer's free in-app program
let paid: string; // $15 per session, in-app
let linkOut: string; // external sign-up link
let otherOrgs: string; // org2's in-app program

async function listed(c: SupabaseClient, p: Record<string, unknown>) {
  const row = ok(await c.from('programs').insert(program(p)).select('id').single()) as { id: string };
  const status = ok(await c.rpc('submit_program', { pid: row.id }));
  if (status !== 'published') ok(await mod.rpc('decide_program', { pid: row.id, decision: 'approve' }));
  return row.id;
}

beforeAll(async () => {
  [famA, famB, famC, org, org2, mod] = await Promise.all([user('rs-a'), user('rs-b'), user('rs-c'), user('rs-org', ['organizer']), user('rs-org2', ['organizer']), user('rs-mod')]);
  sql(`insert into public.app_admins (user_id) values ('${await uidOf(mod)}') on conflict do nothing`);
  fidA = await family(famA, 'Ana');
  fidB = await family(famB, 'Ben', '80203');
  fidC = await family(famC, 'Cy', '33101');
  ok(await org.rpc('save_organizer_profile', { details: profile }));
  ok(await org2.rpc('save_organizer_profile', { details: { ...profile, displayName: `Chess Coach ${run}` } }));
  free = await listed(org, { title: `Free club ${run}` });
  paid = await listed(org, { title: `Paid club ${run}`, cost_cents: 1500, cost_unit: 'per_session' });
  linkOut = await listed(org, { title: `Link club ${run}`, signup_mode: 'external_link', signup_url: 'https://example.com/signup' });
  otherOrgs = await listed(org2, { title: `Chess ${run}` });
});

const kids = (...names: string[]) => names.map((n, i) => ({ ref: `kid-${n.toLowerCase()}-${run}`, name: n, age: 6 + i }));

describe('family entries', () => {
  let entry: string;

  it('are the family’s own, private drafts, and never in-app sign-ups', async () => {
    const row = ok(await famA.from('programs').insert({ ...program({ title: `Swim ${run}`, signup_mode: 'none' }), lister_kind: 'family', family_id: fidB, local_ref: `fp-${run}`, status: 'published' }).select('id, status, family_id, created_by').single()) as { id: string; status: string; family_id: string };
    entry = row.id;
    expect(row).toMatchObject({ status: 'draft', family_id: fidA });
    expect(ok(await famB.from('programs').select('id').eq('id', entry))).toEqual([]);
    expect(ok(await anon().from('programs').select('id').eq('id', entry))).toEqual([]);
    expect((await famA.from('programs').insert({ ...program({ title: `Nope ${run}` }), lister_kind: 'family', family_id: fidA })).error?.message).toMatch(/organizer's own sign-up/);
    expect((await famB.from('programs').update({ title: 'Hijack' }).eq('id', entry).select('id')).data).toEqual([]);
    expect(ok(await famA.rpc('my_shared_entries'))).toEqual([expect.objectContaining({ id: entry, local_ref: `fp-${run}`, status: 'draft' })]);
    expect(ok(await famB.rpc('my_shared_entries'))).toEqual([]);
  });

  it('sharing waits for a moderator; then families nearby see it without the family’s name', async () => {
    expect(ok(await famA.rpc('submit_program', { pid: entry }))).toBe('pending_review');
    expect((ok(await anon().rpc('browse_programs', { state: 'CO' })) as { id: string }[]).some((p) => p.id === entry)).toBe(false);
    expect((await famB.rpc('submit_program', { pid: entry })).error).toBeTruthy();
    const queue = ok(await mod.rpc('program_queue')) as { id: string; lister_kind: string; organizer_name: string }[];
    expect(queue.find((q) => q.id === entry)).toMatchObject({ lister_kind: 'family', organizer_name: `Family: Ana ${run}` });
    ok(await mod.rpc('decide_program', { pid: entry, decision: 'approve' }));
    const pub = (ok(await famB.rpc('browse_programs', { state: 'co', near_zip: '80203' })) as { id: string; lister_kind: string; organizer_name: string; organizer_id: string | null; miles: number | null }[]).find((p) => p.id === entry)!;
    expect(pub).toMatchObject({ lister_kind: 'family', organizer_name: 'A Freerange family', organizer_id: null });
    // Distance from the browsing family's ZIP (the ZIP-prefix fallback without centroids).
    expect(pub.miles).not.toBeNull();
    // The table itself never shows a family's entry (or its family id) to anyone else.
    expect(ok(await anon().from('programs').select('id, family_id').eq('id', entry))).toEqual([]);
    expect(ok(await famB.from('programs').select('id').eq('id', entry))).toEqual([]);
    expect(ok(await anon().rpc('program_detail', { pid: entry }))).toHaveLength(1);
  });

  it('editing what families read sends it back to a moderator', async () => {
    expect(ok(await famA.from('programs').update({ cost_notes: 'Bring a towel' }).eq('id', entry).select('status'))).toEqual([{ status: 'published' }]);
    expect(ok(await famA.from('programs').update({ title: `Swim club ${run}` }).eq('id', entry).select('status'))).toEqual([{ status: 'pending_review' }]);
    ok(await mod.rpc('decide_program', { pid: entry, decision: 'approve' }));
  });

  it('can be reported by others (hidden after three reports) but not by the family itself', async () => {
    expect((await famA.rpc('report_content', { kind: 'program', target: entry, why: 'spam' })).error?.message).toMatch(/your own program/);
    expect((await famB.rpc('report_content', { kind: 'program', target: entry, why: 'copyright', info: 'x', reach: 'y' })).error?.message).toMatch(/another reason/);
    expect(ok(await famB.rpc('report_content', { kind: 'program', target: entry, why: 'misleading', info: 'It stopped' }))).toEqual({ hidden: false });
    expect(ok(await famC.rpc('report_content', { kind: 'program', target: entry, why: 'misleading' }))).toEqual({ hidden: false });
    expect(ok(await org.rpc('report_content', { kind: 'program', target: entry, why: 'spam' }))).toEqual({ hidden: true });
    expect((ok(await anon().rpc('browse_programs', {})) as { id: string }[]).some((p) => p.id === entry)).toBe(false);
    expect(ok(await anon().rpc('program_detail', { pid: entry }))).toEqual([]);
    const events = ok(await famA.from('moderation_events').select('target_kind, action').eq('target_id', entry)) as { target_kind: string; action: string }[];
    expect(events).toEqual([{ target_kind: 'program', action: 'auto_hidden' }]);
    const q = (ok(await mod.rpc('moderation_queue')) as { target_kind: string; target_id: string; title: string; state: string; owner: string }[]).find((x) => x.target_id === entry)!;
    expect(q).toMatchObject({ target_kind: 'program', title: `Program: Swim club ${run}`, state: 'hidden' });
    // Hiding survives the family's own edits; only a moderator brings it back.
    ok(await famA.from('programs').update({ moderator_hidden: false, cost_notes: 'x' }).eq('id', entry));
    expect(ok(await anon().rpc('program_detail', { pid: entry }))).toEqual([]);
    expect((await famB.rpc('moderate', { kind: 'program', target: entry, action: 'restore' })).error).toBeTruthy();
    ok(await mod.rpc('moderate', { kind: 'program', target: entry, action: 'restore' }));
    expect(ok(await anon().rpc('program_detail', { pid: entry }))).toHaveLength(1);
  });

  it('stale listings drop out of browsing until someone says it’s still happening', async () => {
    const stale = Number(sql(`select public.program_stale_days()`));
    expect(stale).toBe(90);
    sql(`update public.programs set last_confirmed_at = now() - interval '${stale + 1} days' where id = '${free}'`);
    expect((ok(await anon().rpc('browse_programs', {})) as { id: string }[]).some((p) => p.id === free)).toBe(false);
    expect((ok(await anon().rpc('program_detail', { pid: free })) as { stale: boolean }[])[0].stale).toBe(true);
    expect((await anon().rpc('confirm_still_happening', { pid: free, still: true })).error).toBeTruthy();
    ok(await famB.rpc('confirm_still_happening', { pid: free, still: false, note: 'Not sure' }));
    expect((ok(await anon().rpc('program_detail', { pid: free })) as { stale: boolean }[])[0].stale).toBe(true);
    ok(await famB.rpc('confirm_still_happening', { pid: free, still: true }));
    expect((ok(await anon().rpc('browse_programs', {})) as { id: string }[]).some((p) => p.id === free)).toBe(true);
    // One answer per family per day, seen only by that family.
    expect(ok(await famB.from('program_confirmations').select('still').eq('program_id', free))).toEqual([{ still: true }]);
    expect(ok(await famA.from('program_confirmations').select('still').eq('program_id', free))).toEqual([]);
    expect((await famB.from('program_confirmations').insert({ program_id: free, family_id: fidB, still: true })).error).toBeTruthy();
  });
});

describe('sign-ups and rosters', () => {
  let signupA: string;

  it('free in-app listings sign kids up at once; link-out listings don’t', async () => {
    const s = ok(await famA.rpc('sign_up_for_program', { pid: free, kids: kids('Ada', 'Ben'), label: 'Pat L.' })) as { id: string; status: string; amount_cents: number; subject_split: unknown; family_id: string };
    signupA = s.id;
    expect(s).toMatchObject({ status: 'active', amount_cents: 0, family_id: fidA, subject_split: [{ subject: 'science', percent: 50 }, { subject: 'pe', percent: 50 }] });
    expect((await famA.rpc('sign_up_for_program', { pid: free, kids: kids('Ada') })).error?.message).toMatch(/already signed up/);
    expect((await famA.rpc('sign_up_for_program', { pid: linkOut, kids: kids('Ada') })).error?.message).toMatch(/organizer's own page/);
    expect((await famA.rpc('sign_up_for_program', { pid: free, kids: [] })).error).toBeTruthy();
    expect((await famC.rpc('sign_up_for_program', { pid: free, kids: [{ ref: 'bad ref!', name: 'X' }] })).error?.message).toMatch(/at least one kid/);
    expect((await anon().rpc('sign_up_for_program', { pid: free, kids: kids('Ada') })).error).toBeTruthy();
    expect((await org.rpc('sign_up_for_program', { pid: free, kids: kids('Zed') })).error).toBeTruthy();
  });

  it('families see only their own sign-ups, and can’t write them directly', async () => {
    expect(ok(await famA.from('program_signups').select('id'))).toEqual([{ id: signupA }]);
    expect(ok(await famB.from('program_signups').select('id').eq('id', signupA))).toEqual([]);
    expect(ok(await org.from('program_signups').select('id').eq('id', signupA))).toEqual([]);
    expect((await famA.from('program_signups').update({ status: 'cancelled' }).eq('id', signupA)).error).toBeTruthy();
    expect((await famA.from('program_signups').insert({ program_id: free, family_id: fidA, family_label: 'x', kids: kids('Ada') })).error).toBeTruthy();
  });

  it('organizers see their own programs’ rosters (first names and ages), nobody else does', async () => {
    const roster = ok(await org.rpc('program_roster', { pid: free })) as { signup_id: string; family_label: string; child_name: string; child_age: number }[];
    expect(roster.map((r) => [r.family_label, r.child_name, r.child_age])).toEqual([['Pat L.', 'Ada', 6], ['Pat L.', 'Ben', 7]]);
    expect((await org2.rpc('program_roster', { pid: free })).error?.message).toMatch(/organizer sees/);
    expect((await famA.rpc('program_roster', { pid: free })).error).toBeTruthy();
    expect((await anon().rpc('program_roster', { pid: free })).error).toBeTruthy();
    expect(ok(await org2.rpc('program_roster', { pid: otherOrgs }))).toEqual([]);
  });

  it('the family sets its own split for future hours', async () => {
    expect((await famA.rpc('set_signup_split', { sid: signupA, split: [{ subject: 'pe', percent: 60 }] })).error?.message).toMatch(/add up to 100/);
    expect((await famB.rpc('set_signup_split', { sid: signupA, split: [] })).error).toBeTruthy();
    ok(await famA.rpc('set_signup_split', { sid: signupA, split: [{ subject: 'science', percent: 25 }, { subject: 'pe', percent: 75 }] }));
  });

  it('paid listings wait for payment, priced on the server, and only the checkout path can mark them paid', async () => {
    const s = ok(await famB.rpc('sign_up_for_program', { pid: paid, kids: kids('Bo', 'Cal', 'Di'), funding: 'esa' })) as { id: string; status: string; amount_cents: number; funding_source: string };
    expect(s).toMatchObject({ status: 'pending_payment', amount_cents: 4500, funding_source: 'esa' });
    expect((await famB.rpc('program_signup_record', { signup: s.id, buyer_family: fidB, pay_status: 'paid', is_demo: true })).error).toBeTruthy();
    // Not on the roster until it's paid.
    expect((ok(await org.rpc('program_roster', { pid: paid })) as unknown[]).length).toBe(0);
    // Someone else's family can't pay it off.
    expect(() => sql(`select public.program_signup_record('${s.id}', '${fidA}', 'paid', true)`)).toThrow(/isn't available/);
    const out = JSON.parse(sql(`select public.program_signup_record('${s.id}', '${fidB}', 'paid', true)`));
    expect(out).toMatchObject({ order_id: `ps-${s.id}`, total: 45, title: `Paid club ${run}`, signup: { status: 'active', demo: true, amount_cents: 4500 } });
    expect((ok(await org.rpc('program_roster', { pid: paid })) as unknown[]).length).toBe(3);
  });

  it('a Stripe payment settles through settle_order(), like Marketplace orders', async () => {
    const s = ok(await famC.rpc('sign_up_for_program', { pid: paid, kids: kids('Eve') })) as { id: string };
    expect(JSON.parse(sql(`select public.program_signup_record('${s.id}', '${fidC}', 'pending', false)`))).toMatchObject({ total: 15, signup: { status: 'pending_payment' } });
    sql(`update public.program_signups set provider_session = 'cs_test_${run}' where id = '${s.id}'`);
    sql(`select public.settle_order('cs_test_${run}', true, null)`);
    expect(ok(await famC.from('program_signups').select('status, paid_at').eq('id', s.id).single())).toMatchObject({ status: 'active' });
    // A failed payment cancels a pending one.
    ok(await famC.rpc('cancel_program_signup', { sid: s.id }));
    const again = ok(await famC.rpc('sign_up_for_program', { pid: paid, kids: kids('Eve') })) as { id: string; status: string };
    expect(again.status).toBe('pending_payment');
    sql(`select public.settle_order(null, false, 'ps-${again.id}')`);
    expect(ok(await famC.from('program_signups').select('status').eq('id', again.id).single())).toEqual({ status: 'cancelled' });
  });
});

describe('attendance → hours', () => {
  const ref = (n: string) => `kid-${n.toLowerCase()}-${run}`;
  let signupA: string;

  beforeAll(async () => {
    signupA = (ok(await famA.from('program_signups').select('id').eq('program_id', free).single()) as { id: string }).id;
  });

  it('only the program’s organizer marks it, on a day it met, not in the future', async () => {
    const marks = [{ signupId: signupA, childRef: ref('Ada'), present: true }];
    expect((await org2.rpc('mark_attendance', { pid: free, session_date: day(-1), marks })).error?.message).toMatch(/organizer marks/);
    expect((await famA.rpc('mark_attendance', { pid: free, session_date: day(-1), marks })).error).toBeTruthy();
    expect((await org.rpc('mark_attendance', { pid: free, session_date: day(3), marks })).error?.message).toMatch(/after the session/);
    expect((await org.rpc('mark_attendance', { pid: free, session_date: day(-90), marks })).error?.message).toMatch(/last 60 days/);
    expect((await org.rpc('mark_attendance', { pid: free, session_date: day(-30), marks })).error?.message).toMatch(/doesn't meet/);
    expect((await org.rpc('mark_attendance', { pid: free, session_date: day(-1), marks: [{ signupId: signupA, childRef: 'kid-nobody', present: true }] })).error?.message).toMatch(/isn't signed up/);
    const otherSignup = (ok(await famB.from('program_signups').select('id').eq('program_id', paid).single()) as { id: string }).id;
    expect((await org.rpc('mark_attendance', { pid: free, session_date: day(-1), marks: [{ signupId: otherSignup, childRef: ref('Bo'), present: true }] })).error?.message).toMatch(/isn't signed up/);
  });

  it('present kids get the session’s hours split by the family’s own split, noted organizer confirmed', async () => {
    expect(ok(await org.rpc('mark_attendance', { pid: free, session_date: day(-1), marks: [{ signupId: signupA, childRef: ref('Ada'), present: true }, { signupId: signupA, childRef: ref('Ben'), present: false }] }))).toBe(2);
    const rows = ok(await famA.from('program_attendance').select('child_ref, present, minutes, hours, source').eq('program_id', free).order('child_ref')) as { child_ref: string; present: boolean; minutes: number; hours: unknown; source: string }[];
    expect(rows).toEqual([
      { child_ref: ref('Ada'), present: true, minutes: 60, hours: [{ subject: 'science', minutes: 15 }, { subject: 'pe', minutes: 45 }], source: 'organizer_confirmed' },
      { child_ref: ref('Ben'), present: false, minutes: 0, hours: [], source: 'organizer_confirmed' },
    ]);
    // Changing a mark updates the same row (no double hours).
    ok(await org.rpc('mark_attendance', { pid: free, session_date: day(-1), marks: [{ signupId: signupA, childRef: ref('Ben'), present: true }] }));
    expect(ok(await famA.from('program_attendance').select('id').eq('program_id', free))).toHaveLength(2);
    expect((ok(await famA.from('program_attendance').select('minutes').eq('child_ref', ref('Ben')).single()) as { minutes: number }).minutes).toBe(60);
  });

  it('families see only their own attendance; organizers only their programs’', async () => {
    expect(ok(await famB.from('program_attendance').select('id').eq('program_id', free))).toEqual([]);
    expect((await anon().from('program_attendance').select('id')).error?.message).toMatch(/permission denied/);
    expect(ok(await org2.from('program_attendance').select('id').eq('program_id', free))).toEqual([]);
    expect(ok(await org.from('program_attendance').select('id').eq('program_id', free))).toHaveLength(2);
    expect((await famA.from('program_attendance').insert({ program_id: free, signup_id: signupA, family_id: fidA, child_ref: ref('Ada'), session_date: day(-2), present: true, minutes: 600 })).error).toBeTruthy();
    expect((await org.from('program_attendance').update({ minutes: 600 }).eq('program_id', free)).error).toBeTruthy();
  });

  it('flexible programs need the session length', async () => {
    const flex = await listed(org, { title: `Tutoring ${run}`, schedule: { kind: 'flexible', notes: 'By appointment' } });
    const s = ok(await famA.rpc('sign_up_for_program', { pid: flex, kids: kids('Ada') })) as { id: string };
    const marks = [{ signupId: s.id, childRef: ref('Ada'), present: true }];
    expect((await org.rpc('mark_attendance', { pid: flex, session_date: day(-1), marks })).error?.message).toMatch(/how long/);
    ok(await org.rpc('mark_attendance', { pid: flex, session_date: day(-1), marks, minutes: 45 }));
    expect(ok(await famA.from('program_attendance').select('minutes, hours').eq('program_id', flex).single())).toEqual({ minutes: 45, hours: [{ subject: 'science', minutes: 23 }, { subject: 'pe', minutes: 22 }] });
  });

  it('a cancelled sign-up leaves the roster', async () => {
    const s = ok(await famC.rpc('sign_up_for_program', { pid: free, kids: kids('Fay') })) as { id: string };
    ok(await famC.rpc('cancel_program_signup', { sid: s.id }));
    expect((ok(await org.rpc('program_roster', { pid: free })) as { child_name: string }[]).map((r) => r.child_name)).not.toContain('Fay');
    expect((await org.rpc('mark_attendance', { pid: free, session_date: day(-1), marks: [{ signupId: s.id, childRef: ref('Fay'), present: true }] })).error).toBeTruthy();
    expect((await famB.rpc('cancel_program_signup', { sid: signupA })).error).toBeTruthy();
  });
});

describe('bookmarks', () => {
  it('are the family’s own', async () => {
    ok(await famA.from('resource_bookmarks').insert({ family_id: fidA, ref: 'curated:co-esa', created_by: await uidOf(famA) }));
    ok(await famA.from('resource_bookmarks').insert({ family_id: fidA, ref: `program:${free}`, created_by: await uidOf(famA) }));
    expect((ok(await famA.from('resource_bookmarks').select('ref').order('ref')) as { ref: string }[]).map((r) => r.ref)).toEqual(['curated:co-esa', `program:${free}`]);
    expect(ok(await famB.from('resource_bookmarks').select('ref'))).toEqual([]);
    expect((await anon().from('resource_bookmarks').select('ref')).error?.message).toMatch(/permission denied/);
    expect((await famB.from('resource_bookmarks').insert({ family_id: fidA, ref: 'curated:sneaky', created_by: await uidOf(famB) })).error).toBeTruthy();
    expect((await famA.from('resource_bookmarks').insert({ family_id: fidA, ref: 'curated:x', created_by: await uidOf(famB) })).error).toBeTruthy();
    expect((await famA.from('resource_bookmarks').insert({ family_id: fidA, ref: 'javascript:alert(1)', created_by: await uidOf(famA) })).error).toBeTruthy();
    expect(ok(await famB.from('resource_bookmarks').delete().eq('family_id', fidA).select('ref'))).toEqual([]);
    ok(await famA.from('resource_bookmarks').delete().eq('ref', 'curated:co-esa'));
    expect((ok(await famA.from('resource_bookmarks').select('ref')) as { ref: string }[]).map((r) => r.ref)).toEqual([`program:${free}`]);
  });
});

describe('browsing', () => {
  it('filters by state and gives distance from the family’s ZIP', async () => {
    const co = ok(await anon().rpc('browse_programs', { state: 'CO', near_zip: '80202' })) as { id: string; miles: number | null; organizer_badges: string[] }[];
    const mine = co.find((p) => p.id === free)!;
    expect(mine.miles).not.toBeNull();
    expect(mine.organizer_badges).toContain('organizer_basics');
    expect((ok(await anon().rpc('browse_programs', { state: 'FL' })) as { id: string }[]).some((p) => p.id === free)).toBe(false);
    expect((ok(await anon().rpc('browse_programs', { near_zip: 'nope' })) as { miles: number | null }[]).every((p) => p.miles === null)).toBe(true);
    // Exact address shown for a public place.
    expect((ok(await anon().rpc('program_detail', { pid: free })) as { location_address: string }[])[0].location_address).toBe('701 S Franklin St');
  });
});
