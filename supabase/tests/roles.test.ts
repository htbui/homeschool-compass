/// <reference types="node" />
// Roles, organizers, programs and organizer credentials on the server:
// who can see and change roles, the organizer Basic tier, program moderation
// gating, and credential files in the private bucket (owner and moderators only).
import { execFileSync } from 'node:child_process';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:55421';
const KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
const run = Date.now().toString(36);
const BUCKET = 'organizer-credentials';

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
const makeModerator = (id: string) => sql(`insert into public.app_admins (user_id) values ('${id}') on conflict do nothing`);

const today = () => new Date().toISOString().slice(0, 10);
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

const profile = (p: Record<string, unknown> = {}) => ({
  displayName: 'Rocky Mountain Nature Club', nameKind: 'organization', phone: '(303) 555-0142', placeKind: 'public_place', placeName: 'Washington Park pavilion',
  placeAddress: 'S Downing St, Denver', city: 'Denver', stateCode: 'CO', zip: '80209', bio: 'Outdoor science for kids.', agreeConduct: true, agreeSafety: true, ...p,
});
const program = (p: Record<string, unknown> = {}) => ({
  title: `Nature club ${run}`, description: 'Weekly outdoor science and play.', age_min: 6, age_max: 12,
  schedule: { kind: 'weekly', days: [3], start: '09:30', end: '11:30', startsOn: today(), every: 1 },
  location_kind: 'public_place', location_name: 'Washington Park pavilion', city: 'Denver', state_code: 'CO', zip: '80209',
  cost_cents: 1500, cost_unit: 'per_session', signup_mode: 'external_link', signup_url: 'https://example.com/signup',
  subject_split: [{ subject: 'science', percent: 50 }, { subject: 'pe', percent: 50 }], ...p,
});

let fam: SupabaseClient;
let org: SupabaseClient;
let org2: SupabaseClient;
let mod: SupabaseClient;
let orgId: string;

beforeAll(async () => {
  [fam, org, org2, mod] = await Promise.all([user('rfam'), user('rorg', ['organizer']), user('rorg2', ['family', 'organizer']), user('rmod')]);
  orgId = await uidOf(org);
  makeModerator(await uidOf(mod));
});

describe('roles', () => {
  it('come from the sign-up form, or default to family', async () => {
    expect(ok(await fam.rpc('my_roles'))).toEqual(['family']);
    expect(ok(await org.rpc('my_roles'))).toEqual(['organizer']);
    expect(ok(await org2.rpc('my_roles'))).toEqual(['family', 'organizer']);
    const all = await user('rall', ['organizer', 'creator', 'family', 'admin']);
    expect(ok(await all.rpc('my_roles'))).toEqual(['family', 'creator', 'organizer']);
    const none = await user('rnone', ['admin']);
    expect(ok(await none.rpc('my_roles'))).toEqual(['family']);
  });

  it('can be changed in Settings, keeping at least one', async () => {
    const c = await user('rchg');
    expect(ok(await c.rpc('set_my_roles', { roles: ['family', 'creator', 'organizer'] }))).toEqual(['family', 'creator', 'organizer']);
    expect(ok(await c.rpc('set_my_roles', { roles: ['organizer'] }))).toEqual(['organizer']);
    expect((await c.rpc('set_my_roles', { roles: [] })).error?.message).toMatch(/at least one/);
    expect((await c.rpc('set_my_roles', { roles: ['moderator'] })).error?.message).toMatch(/Unknown role/);
    expect((await anon().rpc('set_my_roles', { roles: ['family'] })).error).toBeTruthy();
  });

  it('are private and only change through set_my_roles', async () => {
    expect(ok(await fam.from('account_roles').select('role'))).toEqual([{ role: 'family' }]);
    expect(ok(await fam.from('account_roles').select('role').eq('user_id', orgId))).toEqual([]);
    expect((await fam.from('account_roles').insert({ user_id: await uidOf(fam), role: 'organizer' })).error).toBeTruthy();
    expect((await anon().from('account_roles').select('role')).error).toBeTruthy();
    expect(ok(await fam.rpc('my_roles'))).toEqual(['family']);
  });

  it('setting up a creator profile adds the creator role', async () => {
    const c = await user('rmaker');
    ok(await c.from('creator_profiles').insert({ name: `Maker ${run}` }));
    expect(ok(await c.rpc('my_roles'))).toEqual(['family', 'creator']);
  });
});

describe('organizer profiles', () => {
  it('need the organizer role and the Basic tier fields', async () => {
    expect((await fam.rpc('save_organizer_profile', { details: profile() })).error?.message).toMatch(/organizer role/);
    expect((await org.rpc('save_organizer_profile', { details: profile({ phone: '12' }) })).error?.message).toMatch(/phone/);
    expect((await org.rpc('save_organizer_profile', { details: profile({ placeName: '' }) })).error?.message).toMatch(/public place/);
    expect((await org.rpc('save_organizer_profile', { details: profile({ placeKind: 'service_area', serviceArea: '' }) })).error?.message).toMatch(/area you serve/);
    expect((await org.rpc('save_organizer_profile', { details: profile({ agreeSafety: false }) })).error?.message).toMatch(/child-safety/);
    expect((await org.rpc('save_organizer_profile', { details: profile({ displayName: 'X' }) })).error?.message).toMatch(/name/);
    const p = ok(await org.rpc('save_organizer_profile', { details: profile() })) as { display_name: string; conduct_version: string; safety_version: string };
    expect(p.display_name).toBe('Rocky Mountain Nature Club');
    expect(p.conduct_version).toBe(p.safety_version);
    // Later edits keep the agreements without asking again.
    ok(await org.rpc('save_organizer_profile', { details: profile({ bio: 'New bio', agreeConduct: false, agreeSafety: false }) }));
    const status = ok(await org.rpc('my_organizer_status')) as { basicsComplete: boolean; badges: string[] };
    expect(status.basicsComplete).toBe(true);
    expect(status.badges).toEqual(['email_confirmed', 'organizer_basics']);
  });

  it('show their public face to anyone but keep the phone private', async () => {
    const pub = ok(await anon().from('organizer_profiles').select('display_name, place_name, city').eq('user_id', orgId).single());
    expect(pub).toEqual({ display_name: 'Rocky Mountain Nature Club', place_name: 'Washington Park pavilion', city: 'Denver' });
    expect((await anon().from('organizer_profiles').select('phone').eq('user_id', orgId)).error).toBeTruthy();
    expect((await fam.from('organizer_profiles').select('phone, conduct_agreed_at').eq('user_id', orgId)).error).toBeTruthy();
    expect((await fam.from('organizer_profiles').update({ display_name: 'Hijacked' }).eq('user_id', orgId)).error).toBeTruthy();
    expect((ok(await org.rpc('my_organizer_profile')) as { phone: string }[])[0].phone).toBe('(303) 555-0142');
    expect(ok(await fam.rpc('my_organizer_profile'))).toEqual([]);
    expect(ok(await anon().rpc('organizer_badges', { uid: orgId }))).toEqual(['email_confirmed', 'organizer_basics']);
  });

  it('Basic tier needs a confirmed email', async () => {
    const c = await user('runconf', ['organizer']);
    ok(await c.rpc('save_organizer_profile', { details: profile({ displayName: 'Unconfirmed Ursula', nameKind: 'person' }) }));
    sql(`update auth.users set email_confirmed_at = null where id = '${await uidOf(c)}'`);
    const s = ok(await c.rpc('my_organizer_status')) as { basicsComplete: boolean; emailConfirmed: boolean; badges: string[] };
    expect(s).toMatchObject({ basicsComplete: false, emailConfirmed: false, badges: [] });
  });

  it('the ID vendor hook is not callable from the app', async () => {
    expect((await org.rpc('record_organizer_vendor_verification', { uid: orgId, vendor: 'x', ref: 'y', passed: true })).error).toBeTruthy();
    expect(ok(await anon().rpc('organizer_badges', { uid: orgId }))).not.toContain('id_verified');
  });
});

describe('programs', () => {
  let first: string;
  let second: string;

  it('only organizers with a profile add them, always as drafts', async () => {
    expect((await fam.from('programs').insert(program())).error).toBeTruthy();
    const noProfile = await user('rnoprof', ['organizer']);
    expect((await noProfile.from('programs').insert(program())).error?.message).toMatch(/organizer profile/);
    const row = ok(await org.from('programs').insert({ ...program(), status: 'published', approved_at: new Date().toISOString(), organizer_id: await uidOf(fam) }).select('id, status, approved_at, organizer_id, lister_kind').single()) as { id: string; status: string; approved_at: string | null; organizer_id: string; lister_kind: string };
    expect(row).toMatchObject({ status: 'draft', approved_at: null, organizer_id: orgId, lister_kind: 'organizer' });
    first = row.id;
    // Families add their own entries (Resources): always their own family's, private drafts.
    const famId = sql(`insert into public.families (name, created_by) values ('Fam ${run}', '${await uidOf(fam)}') returning id`).split('\n')[0];
    sql(`insert into public.family_members (family_id, user_id, role) values ('${famId}', '${await uidOf(fam)}', 'owner')`);
    const own = ok(await fam.from('programs').insert({ ...program(), lister_kind: 'family', family_id: famId, status: 'published' }).select('id, status, family_id, organizer_id').single()) as { id: string; status: string; family_id: string; organizer_id: string | null };
    expect(own).toMatchObject({ status: 'draft', family_id: famId, organizer_id: null });
    expect(ok(await anon().from('programs').select('id').eq('id', own.id))).toEqual([]);
    // A family entry can't pose as an organizer listing.
    expect((await fam.from('programs').insert({ ...program(), lister_kind: 'organizer' })).error).toBeTruthy();
  });

  it('reject bad schedules, subject splits, sign-up links and costs', async () => {
    const bad = async (p: Record<string, unknown>) => (await org.from('programs').insert(program(p))).error;
    expect(await bad({ schedule: { kind: 'weekly', days: [], start: '09:00', end: '10:00', startsOn: today() } })).toBeTruthy();
    expect(await bad({ schedule: { kind: 'weekly', days: [7], start: '09:00', end: '10:00', startsOn: today() } })).toBeTruthy();
    expect(await bad({ schedule: { kind: 'weekly', days: [1], start: '11:00', end: '10:00', startsOn: today() } })).toBeTruthy();
    expect(await bad({ schedule: { kind: 'once', date: '2026-02-30', start: '09:00', end: '10:00' } })).toBeTruthy();
    expect(await bad({ schedule: { kind: 'flexible', notes: '' } })).toBeTruthy();
    expect(await bad({ subject_split: [{ subject: 'science', percent: 60 }] })).toBeTruthy();
    expect(await bad({ subject_split: [{ subject: 'science', percent: 50 }, { subject: 'science', percent: 50 }] })).toBeTruthy();
    expect(await bad({ signup_url: null })).toBeTruthy();
    expect(await bad({ signup_url: 'javascript:alert(1)' })).toBeTruthy();
    expect(await bad({ cost_cents: 0, cost_unit: 'per_session' })).toBeTruthy();
    expect(await bad({ age_min: 12, age_max: 6 })).toBeTruthy();
    expect(await bad({ location_kind: 'service_area', service_area: '' })).toBeTruthy();
    const okFlex = ok(await org.from('programs').insert(program({ title: `Tutoring ${run}`, schedule: { kind: 'flexible', notes: 'By appointment' }, signup_mode: 'in_app', signup_url: null, cost_cents: 0, cost_unit: 'free', location_kind: 'service_area', location_name: '', service_area: 'Denver metro' })).select('id').single()) as { id: string };
    second = okFlex.id;
  });

  it('drafts are private; status can’t be set directly', async () => {
    expect(ok(await anon().from('programs').select('id').eq('id', first))).toEqual([]);
    expect(ok(await fam.from('programs').select('id').eq('id', first))).toEqual([]);
    expect(ok(await org.from('programs').update({ status: 'published', approved_at: new Date().toISOString() }).eq('id', first).select('status, approved_at'))).toEqual([{ status: 'draft', approved_at: null }]);
    expect(ok(await fam.from('programs').update({ title: 'Mine now' }).eq('id', first).select('id'))).toEqual([]);
    expect(ok(await fam.from('programs').delete().eq('id', first).select('id'))).toEqual([]);
  });

  it('first listings go to the moderation queue; only moderators decide', async () => {
    const noBasics = await user('rnobasics', ['organizer']);
    ok(await noBasics.rpc('save_organizer_profile', { details: profile({ displayName: 'Nobasics Nora' }) }));
    const p = ok(await noBasics.from('programs').insert(program()).select('id').single()) as { id: string };
    sql(`update auth.users set email_confirmed_at = null where id = '${await uidOf(noBasics)}'`);
    expect((await noBasics.rpc('submit_program', { pid: p.id })).error?.message).toMatch(/organizer basics/);

    expect(ok(await org.rpc('submit_program', { pid: first }))).toBe('pending_review');
    expect((await org.rpc('submit_program', { pid: first })).error?.message).toMatch(/already pending review/);
    expect(ok(await anon().from('programs').select('id').eq('id', first))).toEqual([]);
    expect((await org.rpc('program_queue')).error?.message).toMatch(/Moderators only/);
    expect((await org.rpc('decide_program', { pid: first, decision: 'approve' })).error?.message).toMatch(/Moderators only/);
    const queue = ok(await mod.rpc('program_queue')) as { id: string; organizer_phone: string; organizer_badges: string[] }[];
    const item = queue.find((q) => q.id === first)!;
    expect(item.organizer_phone).toBe('(303) 555-0142');
    expect(item.organizer_badges).toContain('organizer_basics');
    ok(await mod.rpc('decide_program', { pid: first, decision: 'approve', note: 'Looks great' }));
    const pub = ok(await anon().rpc('browse_programs', { state: 'co' })) as { id: string; organizer_name: string; organizer_badges: string[]; subject_split: unknown }[];
    expect(pub.find((x) => x.id === first)).toMatchObject({ organizer_name: 'Rocky Mountain Nature Club', organizer_badges: ['email_confirmed', 'organizer_basics'] });
    expect(ok(await anon().from('programs').select('id, title').eq('id', first))).toHaveLength(1);
  });

  it('declined programs return with a note, and can be resubmitted', async () => {
    expect(ok(await org.rpc('submit_program', { pid: second }))).toBe('pending_review');
    ok(await mod.rpc('decide_program', { pid: second, decision: 'decline', note: 'Add the ages you serve' }));
    expect(ok(await org.from('programs').select('status, review_note').eq('id', second).single())).toEqual({ status: 'declined', review_note: 'Add the ages you serve' });
    expect((await mod.rpc('decide_program', { pid: second, decision: 'approve' })).error?.message).toMatch(/already decided/);
    expect(ok(await org.rpc('submit_program', { pid: second }))).toBe('pending_review');
    ok(await mod.rpc('decide_program', { pid: second, decision: 'approve' }));
  });

  it('after two approvals an organizer publishes directly', async () => {
    const p = ok(await org.from('programs').insert(program({ title: `Third ${run}` })).select('id').single()) as { id: string };
    expect(ok(await org.rpc('submit_program', { pid: p.id }))).toBe('published');
  });

  it('an untrusted organizer’s edit to a live program goes back to review', async () => {
    ok(await org2.rpc('save_organizer_profile', { details: profile({ displayName: 'Sam Rivera', nameKind: 'person', placeKind: 'service_area', serviceArea: 'Boulder County', placeName: '' }) }));
    const p = ok(await org2.from('programs').insert(program({ title: `Chess ${run}` })).select('id').single()) as { id: string };
    ok(await org2.rpc('submit_program', { pid: p.id }));
    ok(await mod.rpc('decide_program', { pid: p.id, decision: 'approve' }));
    // Changing only the cost stays live.
    expect(ok(await org2.from('programs').update({ cost_cents: 2000 }).eq('id', p.id).select('status'))).toEqual([{ status: 'published' }]);
    expect(ok(await org2.from('programs').update({ signup_url: 'https://elsewhere.example.com' }).eq('id', p.id).select('status'))).toEqual([{ status: 'pending_review' }]);
    expect(ok(await anon().from('programs').select('id').eq('id', p.id))).toEqual([]);
  });

  it('pausing, confirming, take-downs and dropping the role', async () => {
    const before = (ok(await org.from('programs').select('last_confirmed_at').eq('id', first).single()) as { last_confirmed_at: string }).last_confirmed_at;
    ok(await org.rpc('confirm_program', { pid: first }));
    expect((ok(await org.from('programs').select('last_confirmed_at').eq('id', first).single()) as { last_confirmed_at: string }).last_confirmed_at > before).toBe(true);
    expect((await fam.rpc('confirm_program', { pid: first })).error).toBeTruthy();

    ok(await org.rpc('pause_program', { pid: first }));
    expect(ok(await anon().from('programs').select('id').eq('id', first))).toEqual([]);
    expect(ok(await org.rpc('submit_program', { pid: first }))).toBe('published');

    // Dropping the organizer role hides every listing; adding it back shows them again.
    ok(await org.rpc('set_my_roles', { roles: ['family'] }));
    expect(ok(await anon().from('programs').select('id').eq('id', first))).toEqual([]);
    ok(await org.rpc('set_my_roles', { roles: ['organizer'] }));
    expect(ok(await anon().from('programs').select('id').eq('id', first))).toHaveLength(1);

    ok(await mod.rpc('decide_program', { pid: second, decision: 'remove', note: 'Not a real program' }));
    expect(ok(await anon().from('programs').select('id').eq('id', second))).toEqual([]);
    expect((await org.from('programs').update({ title: 'Back again' }).eq('id', second)).error?.message).toMatch(/took this program down/);
    expect((await org.rpc('submit_program', { pid: second })).error).toBeTruthy();
  });
});

describe('credentials', () => {
  const path = () => `${orgId}/bg-${run}.pdf`;
  const pdf = new Blob(['%PDF-1.4 test'], { type: 'application/pdf' });
  let credId: string;

  it('upload only into the organizer’s own folder', async () => {
    ok(await org.storage.from(BUCKET).upload(path(), pdf, { contentType: 'application/pdf' }));
    expect((await org2.storage.from(BUCKET).upload(`${orgId}/evil-${run}.pdf`, pdf, { contentType: 'application/pdf' })).error).toBeTruthy();
    expect((await fam.storage.from(BUCKET).upload(`${await uidOf(fam)}/x-${run}.pdf`, pdf, { contentType: 'application/pdf' })).error).toBeTruthy();
    expect((await org.storage.from(BUCKET).upload(path(), pdf, { contentType: 'application/pdf', upsert: true })).error).toBeTruthy();
  });

  it('files are private: the organizer and moderators only', async () => {
    expect((await org.storage.from(BUCKET).download(path())).error).toBeNull();
    expect((await mod.storage.from(BUCKET).createSignedUrl(path(), 60)).data?.signedUrl).toBeTruthy();
    expect((await org2.storage.from(BUCKET).download(path())).error).toBeTruthy();
    expect((await fam.storage.from(BUCKET).createSignedUrl(path(), 60)).data?.signedUrl).toBeFalsy();
    expect((await anon().storage.from(BUCKET).download(path())).error).toBeTruthy();
    expect(anon().storage.from(BUCKET).getPublicUrl(path()).data.publicUrl).toBeTruthy(); // a URL, but the bucket isn't public:
    const res = await fetch(anon().storage.from(BUCKET).getPublicUrl(path()).data.publicUrl);
    expect(res.ok).toBe(false);
  });

  it('submitting needs the file, an issuer and a future expiry', async () => {
    const args = { kind: 'background_check', issuer: 'Sterling Volunteers', issued_on: today(), expires_on: inDays(365), file_path: path(), file_name: 'bg.pdf' };
    expect((await org.rpc('submit_credential', { ...args, file_path: `${orgId}/missing.pdf` })).error?.message).toMatch(/Upload the document/);
    expect((await org.rpc('submit_credential', { ...args, expires_on: inDays(-2) })).error?.message).toMatch(/future/);
    expect((await org.rpc('submit_credential', { ...args, issuer: '' })).error?.message).toMatch(/issued/);
    expect((await org2.rpc('submit_credential', args)).error?.message).toMatch(/Upload the document/);
    expect((await fam.rpc('submit_credential', args)).error?.message).toMatch(/Organizers only/);
    credId = (ok(await org.rpc('submit_credential', args)) as { id: string; status: string }).id;
    expect(ok(await org.from('organizer_credentials').select('status').eq('id', credId).single())).toEqual({ status: 'pending' });
    expect(ok(await org2.from('organizer_credentials').select('id').eq('id', credId))).toEqual([]);
    expect((await org.from('organizer_credentials').update({ status: 'approved' }).eq('id', credId)).error).toBeTruthy();
  });

  it('a moderator’s approval shows the badge until it expires', async () => {
    expect((await org.rpc('decide_credential', { cred: credId, decision: 'approve' })).error?.message).toMatch(/Moderators only/);
    expect((await org.rpc('credential_queue')).error?.message).toMatch(/Moderators only/);
    const q = ok(await mod.rpc('credential_queue')) as { id: string; file_path: string; display_name: string }[];
    expect(q.find((x) => x.id === credId)).toMatchObject({ file_path: path(), display_name: 'Rocky Mountain Nature Club' });
    ok(await mod.rpc('decide_credential', { cred: credId, decision: 'approve' }));
    expect(ok(await anon().rpc('organizer_badges', { uid: orgId }))).toEqual(['email_confirmed', 'organizer_basics', 'background_check']);
    // Expiry drops it with no one doing anything.
    sql(`update public.organizer_credentials set issued_on = null, expires_on = public.us_today() - 1 where id = '${credId}'`);
    expect(ok(await anon().rpc('organizer_badges', { uid: orgId }))).toEqual(['email_confirmed', 'organizer_basics']);
    sql(`update public.organizer_credentials set expires_on = public.us_today() where id = '${credId}'`);
    expect(ok(await anon().rpc('organizer_badges', { uid: orgId }))).toContain('background_check');
  });

  it('declines, revokes and withdrawals', async () => {
    const p2 = `${orgId}/ins-${run}.png`;
    ok(await org.storage.from(BUCKET).upload(p2, new Blob(['png'], { type: 'image/png' }), { contentType: 'image/png' }));
    const id = (ok(await org.rpc('submit_credential', { kind: 'insurance', issuer: 'Acme Mutual', issued_on: null, expires_on: inDays(30), file_path: p2, file_name: 'ins.png' })) as { id: string }).id;
    ok(await mod.rpc('decide_credential', { cred: id, decision: 'decline', note: 'Policy number unreadable' }));
    expect(ok(await org.from('organizer_credentials').select('status, decision_note').eq('id', id).single())).toEqual({ status: 'declined', decision_note: 'Policy number unreadable' });
    ok(await mod.rpc('decide_credential', { cred: credId, decision: 'revoke' }));
    expect(ok(await anon().rpc('organizer_badges', { uid: orgId }))).not.toContain('background_check');
    const p3 = `${orgId}/cpr-${run}.pdf`;
    ok(await org.storage.from(BUCKET).upload(p3, pdf, { contentType: 'application/pdf' }));
    const id3 = (ok(await org.rpc('submit_credential', { kind: 'cpr_first_aid', issuer: 'Red Cross', issued_on: null, expires_on: inDays(700), file_path: p3 })) as { id: string }).id;
    ok(await org.rpc('withdraw_credential', { cred: id3 }));
    expect((ok(await mod.rpc('credential_queue')) as { id: string }[]).some((x) => x.id === id3)).toBe(false);
  });
});
