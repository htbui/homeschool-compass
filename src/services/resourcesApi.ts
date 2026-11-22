import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { toRow, type ProgramRow } from '@/lib/programs';
import type { AttendanceRow } from '@/lib/resources/attendance';
import type { FamilyProgram } from '@/lib/resources/programsView';
import type { FundingSource, Subject, SubjectShare } from '@/lib/types';
import { useAccount } from '@/store/useAccount';
import { useStore } from '@/store/useStore';

import { friendlyError, supabase } from './cloud';

/**
 * Resources on the server: bookmarks, sharing a family's own program entry (moderated),
 * "Still happening?", in-app sign-ups (paid ones through create-checkout), organizer-confirmed
 * attendance, and the organizer's roster. Browsing listings is in organizerApi.ts
 * (browsePrograms / publicProgram). Without an account these aren't used: the tab works from
 * the bundled curated list and the family's own entries on the device.
 */

/** Signed in with a family, and not waiting on a "which family?" choice. */
export const resourcesLive = () => !!supabase && !!useAccount.getState().userId && !!useAccount.getState().familyId && !useAccount.getState().conflict;

const db = () => {
  if (!supabase) throw new Error('This needs a Freerange account.');
  return supabase;
};
function check<T>(r: { data: T; error: unknown }): T {
  if (r.error) throw new Error(friendlyError(r.error));
  return r.data;
}
const familyId = () => {
  const f = useAccount.getState().familyId;
  if (!f) throw new Error('Sign in (Settings → Account & sync) first.');
  return f;
};

// ───────────────────────────── Bookmarks

/** Bookmark refs the server knows: "curated:<id>" and "program:<uuid>". The family's own entries ("mine:") stay on the device. */
export const serverRef = (ref: string) => /^(curated|program):/.test(ref);

export async function myBookmarks(): Promise<string[]> {
  const rows = check(await db().from('resource_bookmarks').select('ref').eq('family_id', familyId())) as { ref: string }[];
  return rows.map((r) => r.ref);
}

export async function setBookmark(ref: string, on: boolean) {
  if (!serverRef(ref)) return;
  if (on) {
    const { data } = await db().auth.getUser();
    const { error } = await db().from('resource_bookmarks').upsert({ family_id: familyId(), ref, created_by: data.user?.id }, { onConflict: 'family_id,ref', ignoreDuplicates: true });
    if (error) throw new Error(friendlyError(error));
  } else check(await db().from('resource_bookmarks').delete().eq('family_id', familyId()).eq('ref', ref));
}

/** Pull the account's bookmarks into the store (keeping this device's own-entry saves). */
export async function refreshBookmarks() {
  if (!resourcesLive()) return;
  const server = await myBookmarks();
  const local = useStore.getState().savedResources.filter((r) => !serverRef(r));
  useStore.getState().setSaved([...server, ...local]);
}

// ───────────────────────────── Sharing a family entry

export type SharedStatus = NonNullable<FamilyProgram['shared']>['status'];

/** Share (or re-share after edits) the family's own entry: a moderator checks it before families nearby see it. */
export async function shareFamilyProgram(p: FamilyProgram): Promise<NonNullable<FamilyProgram['shared']>> {
  const row = { ...toRow({ ...p, signupMode: p.signupMode === 'in_app' ? 'none' : p.signupMode }), lister_kind: 'family', family_id: familyId(), local_ref: p.id };
  const saved = p.shared?.id
    ? (check(await db().from('programs').update(row).eq('id', p.shared.id).select('id, status').maybeSingle()) as { id: string; status: SharedStatus } | null)
    : undefined;
  const id = saved?.id ?? (check(await db().from('programs').insert(row).select('id, status').single()) as { id: string; status: SharedStatus }).id;
  const status = saved?.status ?? 'draft';
  const next = status === 'draft' || status === 'declined' || status === 'paused' ? ((check(await db().rpc('submit_program', { pid: id })) as SharedStatus)) : status;
  return { id, status: next };
}

/** Stop sharing: the server copy is deleted (the entry stays on the family's devices). */
export async function unshareFamilyProgram(sharedId: string) {
  check(await db().from('programs').delete().eq('id', sharedId));
}

/** The status of each shared copy, by the entry's id on the device. */
export async function mySharedEntries(): Promise<Record<string, NonNullable<FamilyProgram['shared']>>> {
  const rows = check(await db().rpc('my_shared_entries')) as { id: string; local_ref: string | null; status: SharedStatus; review_note: string | null; moderator_hidden: boolean }[];
  return Object.fromEntries(rows.filter((r) => r.local_ref).map((r) => [r.local_ref!, { id: r.id, status: r.status, reviewNote: r.review_note ?? undefined, hidden: r.moderator_hidden || undefined }]));
}

/** Bring the shared copies' statuses (approved, declined with a note, hidden) onto the device's entries. */
export async function refreshSharedEntries() {
  if (!resourcesLive()) return;
  const map = await mySharedEntries();
  const s = useStore.getState();
  for (const p of s.familyPrograms) {
    const server = map[p.id];
    const same = JSON.stringify(server ?? null) === JSON.stringify(p.shared ?? null);
    if (!same && (server || p.shared)) s.upsertFamilyProgram({ ...p, shared: server });
  }
}

// ───────────────────────────── Still happening?

export async function confirmStillHappening(programId: string, still: boolean, note = '') {
  check(await db().rpc('confirm_still_happening', { pid: programId, still, note }));
}

// ───────────────────────────── Sign-ups

export interface Signup {
  id: string;
  programId: string;
  status: 'pending_payment' | 'active' | 'cancelled';
  kids: { ref: string; name: string; age?: number | null }[];
  split: SubjectShare[];
  amountCents: number;
  fundingSource: FundingSource;
  demo: boolean;
  label: string;
}

type SignupRow = { id: string; program_id: string; status: Signup['status']; kids: Signup['kids']; subject_split: SubjectShare[]; amount_cents: number; funding_source: FundingSource; demo: boolean; family_label: string };
const toSignup = (r: SignupRow): Signup => ({
  id: r.id, programId: r.program_id, status: r.status, kids: r.kids, split: r.subject_split ?? [], amountCents: Number(r.amount_cents ?? 0), fundingSource: r.funding_source, demo: !!r.demo, label: r.family_label,
});

export async function mySignup(programId: string): Promise<Signup | undefined> {
  const r = check(await db().from('program_signups').select('*').eq('program_id', programId).eq('family_id', familyId()).maybeSingle()) as SignupRow | null;
  return r ? toSignup(r) : undefined;
}

export async function signUp(programId: string, kids: Signup['kids'], split: SubjectShare[], label: string, funding: FundingSource): Promise<Signup> {
  return toSignup(check(await db().rpc('sign_up_for_program', { pid: programId, kids, split, label, funding })) as SignupRow);
}

export async function cancelSignup(id: string) {
  check(await db().rpc('cancel_program_signup', { sid: id }));
}

export async function setSignupSplit(id: string, split: SubjectShare[]) {
  check(await db().rpc('set_signup_split', { sid: id, split }));
}

export type PayResult = { status: 'done'; signup: Signup } | { status: 'pending'; message: string } | { status: 'error'; message: string };

/**
 * Pay for a pending sign-up through the same create-checkout function as the Marketplace:
 * the price comes from the server, Stripe Checkout takes the payment in production, and local
 * development completes it at once as a labelled demo payment.
 */
export async function payForSignup(s: Signup, programId: string): Promise<PayResult> {
  try {
    const returnUrl = Platform.OS === 'web' ? `${window.location.origin}/programs/${programId}?signup=done` : Linking.createURL(`/programs/${programId}`, { queryParams: { signup: 'done' } });
    const { data, error } = await db().functions.invoke('create-checkout', { body: { programSignupId: s.id, fundingSource: s.fundingSource, returnUrl } });
    if (error) throw new Error(await functionError(error));
    if (data?.signup) return { status: 'done', signup: toSignup(data.signup as SignupRow) };
    if (data?.url) {
      if (Platform.OS === 'web') {
        window.location.assign(data.url);
        return { status: 'pending', message: 'Opening secure checkout…' };
      }
      await WebBrowser.openAuthSessionAsync(data.url, returnUrl);
      const after = await mySignup(programId);
      return after?.status === 'active' ? { status: 'done', signup: after } : { status: 'pending', message: 'Your sign-up shows here once the payment goes through.' };
    }
    return { status: 'error', message: 'Checkout didn’t start. Please try again.' };
  } catch (e) {
    return { status: 'error', message: friendlyError(e) };
  }
}

async function functionError(error: unknown): Promise<string> {
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = await ctx.json();
      if (body?.error) return body.error;
    } catch {
      // fall through
    }
  }
  return friendlyError(error);
}

// ───────────────────────────── Attendance (the family's side)

type AttendanceDbRow = { id: string; program_id: string; signup_id: string; child_ref: string; session_date: string; present: boolean; minutes: number; hours: { subject: Subject; minutes: number }[]; programs?: { title?: string } | null };
const toAttendance = (r: AttendanceDbRow): AttendanceRow => ({
  id: r.id, programId: r.program_id, signupId: r.signup_id, childRef: r.child_ref, sessionDate: r.session_date, present: r.present, minutes: r.minutes, hours: r.hours ?? [], title: r.programs?.title,
});

/** Sessions organizers marked for this family's kids (the last school year or so). */
export async function myAttendance(): Promise<AttendanceRow[]> {
  const rows = check(await db().from('program_attendance').select('id, program_id, signup_id, child_ref, session_date, present, minutes, hours, programs(title)').eq('family_id', familyId()).order('session_date', { ascending: false }).limit(1000)) as unknown as AttendanceDbRow[];
  return rows.map(toAttendance);
}

/** Organizer-confirmed attendance → hours in the family's records (idempotent). Returns whether anything changed. */
export async function syncOrganizerHours(): Promise<boolean> {
  if (!resourcesLive()) return false;
  const rows = await myAttendance();
  return useStore.getState().applyOrganizerAttendance(rows);
}

// ───────────────────────────── Rosters (the organizer's side)

export interface RosterKid {
  signupId: string;
  familyLabel: string;
  childRef: string;
  childName: string;
  childAge?: number;
}

export async function programRoster(programId: string): Promise<RosterKid[]> {
  const rows = check(await db().rpc('program_roster', { pid: programId })) as { signup_id: string; family_label: string; child_ref: string; child_name: string; child_age: number | null }[];
  return rows.map((r) => ({ signupId: r.signup_id, familyLabel: r.family_label, childRef: r.child_ref, childName: r.child_name, childAge: r.child_age ?? undefined }));
}

/** Who was marked present at one session ("<signupId>|<childRef>" → present). */
export async function sessionAttendance(programId: string, date: string): Promise<Record<string, boolean>> {
  const rows = check(await db().from('program_attendance').select('signup_id, child_ref, present').eq('program_id', programId).eq('session_date', date)) as { signup_id: string; child_ref: string; present: boolean }[];
  return Object.fromEntries(rows.map((r) => [`${r.signup_id}|${r.child_ref}`, r.present]));
}

export async function markAttendance(programId: string, date: string, marks: { signupId: string; childRef: string; present: boolean }[], minutes?: number): Promise<number> {
  return check(await db().rpc('mark_attendance', { pid: programId, session_date: date, marks, minutes: minutes ?? null })) as number;
}

/** Programs with sign-ups inside Freerange, for the roster tab. */
export async function inAppPrograms(): Promise<{ id: string; title: string; schedule: ProgramRow['schedule'] }[]> {
  const { data } = await db().auth.getUser();
  const rows = check(await db().from('programs').select('id, title, schedule').eq('organizer_id', data.user?.id ?? '').eq('signup_mode', 'in_app').order('updated_at', { ascending: false })) as { id: string; title: string; schedule: ProgramRow['schedule'] }[];
  return rows;
}
