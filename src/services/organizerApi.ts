import { uid } from '@/lib/id';
import { badgeList, type Credential, type CredentialKind, type OrganizerBadge, type OrganizerProfileDraft } from '@/lib/organizer';
import { programFromRow, publicFromRow, toRow, type Program, type ProgramDraft, type ProgramRow, type PublicProgram } from '@/lib/programs';
import { useRoles } from '@/store/useRoles';

import { friendlyError, supabase } from './cloud';
import { readForUpload } from './media';
import { organizerFromRow } from './roles';

/**
 * Organizers: their profile (the Basic tier), programs, credentials, and the moderators'
 * side of all three. Everything here needs a Freerange account.
 *
 * TODO(ID vendor): "ID verified" for organizers, paid for by the organizer at checkout.
 * Not built: it needs a vendor account and a fee decision. The server hook is
 * record_organizer_vendor_verification() (supabase/migrations/20261120000200_roles_programs.sql,
 * next to the families' record_vendor_verification()); once an edge function starts a paid
 * vendor session, make startOrganizerIdCheck() open it and set VENDOR_ORGANIZER_ID_CHECK.
 */
export const VENDOR_ORGANIZER_ID_CHECK = false;

export async function startOrganizerIdCheck(): Promise<never> {
  throw new Error('ID checks aren’t available yet.');
}

const BUCKET = 'organizer-credentials';

const db = () => {
  if (!supabase) throw new Error('Organizer tools need a Freerange account.');
  return supabase;
};
function check<T>(r: { data: T; error: unknown }): T {
  if (r.error) throw new Error(friendlyError(r.error));
  return r.data;
}
async function me(): Promise<string> {
  const { data } = await db().auth.getUser();
  if (!data.user) throw new Error('Please sign in again.');
  return data.user.id;
}

// ───────────────────────────── Profile and status

export interface OrganizerStatus {
  emailConfirmed: boolean;
  hasProfile: boolean;
  basicsComplete: boolean;
  policyVersion: string;
  trusted: boolean;
  badges: OrganizerBadge[];
}

export async function organizerStatus(): Promise<OrganizerStatus> {
  const r = check(await db().rpc('my_organizer_status')) as Omit<OrganizerStatus, 'badges'> & { badges: unknown };
  return { ...r, badges: badgeList(r.badges) };
}

export async function saveOrganizerProfile(d: OrganizerProfileDraft, agree: { conduct: boolean; safety: boolean }) {
  const row = check(
    await db().rpc('save_organizer_profile', {
      details: { ...d, website: d.website.trim() ? (/^https?:\/\//i.test(d.website.trim()) ? d.website.trim() : `https://${d.website.trim()}`) : '', agreeConduct: agree.conduct, agreeSafety: agree.safety },
    }),
  ) as Record<string, unknown>;
  const p = organizerFromRow(row);
  useRoles.getState().setOrganizer(p);
  return p;
}

export interface OrganizerPage {
  userId: string;
  displayName: string;
  nameKind: 'person' | 'organization';
  bio: string;
  website?: string;
  place: Pick<OrganizerProfileDraft, 'placeKind' | 'placeName' | 'placeAddress' | 'serviceArea' | 'city' | 'stateCode'>;
  badges: OrganizerBadge[];
}

const PUBLIC_COLUMNS = 'user_id, display_name, name_kind, bio, website, place_kind, place_name, place_address, service_area, city, state_code';

/** An organizer's public page (no phone or agreements). */
export async function organizerPage(userId: string): Promise<OrganizerPage | undefined> {
  const [row, badges] = await Promise.all([db().from('organizer_profiles').select(PUBLIC_COLUMNS).eq('user_id', userId).maybeSingle(), db().rpc('organizer_badges', { uid: userId })]);
  const r = check(row) as Record<string, string> | null;
  if (!r) return undefined;
  const p = organizerFromRow(r);
  return { userId, displayName: p.displayName, nameKind: p.nameKind, bio: p.bio, website: p.website || undefined, place: p, badges: badgeList(check(badges)) };
}

// ───────────────────────────── Programs (the organizer's own)

export async function myPrograms(): Promise<Program[]> {
  // The organizer's own listings (a parent's shared family entries live in Resources).
  const rows = check(await db().from('programs').select('*').eq('created_by', await me()).eq('lister_kind', 'organizer').order('updated_at', { ascending: false })) as ProgramRow[];
  return rows.map(programFromRow);
}

export async function myProgram(id: string): Promise<Program | undefined> {
  const r = check(await db().from('programs').select('*').eq('id', id).maybeSingle()) as ProgramRow | null;
  return r ? programFromRow(r) : undefined;
}

/** Create or update; returns the saved program (the server may send a live one back to review). */
export async function saveProgram(id: string | undefined, d: ProgramDraft): Promise<Program> {
  const row = toRow(d);
  const r = id
    ? check(await db().from('programs').update(row).eq('id', id).select('*').single())
    : check(await db().from('programs').insert({ ...row, lister_kind: 'organizer' }).select('*').single());
  return programFromRow(r as ProgramRow);
}

export async function deleteProgram(id: string) {
  check(await db().from('programs').delete().eq('id', id));
}

/** List it: straight to the public list, or to the moderators first. Returns the new status. */
export async function submitProgram(id: string): Promise<string> {
  return check(await db().rpc('submit_program', { pid: id })) as string;
}

export async function pauseProgram(id: string) {
  check(await db().rpc('pause_program', { pid: id }));
}

export async function confirmProgram(id: string) {
  check(await db().rpc('confirm_program', { pid: id }));
}

// ───────────────────────────── Browsing (anyone)

/** Listed programs (organizers' and families' shared entries) confirmed recently, with miles from `nearZip`. */
export async function browsePrograms(state?: string, nearZip?: string): Promise<PublicProgram[]> {
  const rows = check(await db().rpc('browse_programs', { state: state || null, near_zip: nearZip || null })) as ProgramRow[];
  return rows.map(publicFromRow);
}

/** One listed program's page (stale ones too, flagged `stale`). */
export async function publicProgram(id: string, nearZip?: string): Promise<PublicProgram | undefined> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
  const rows = check(await db().rpc('program_detail', { pid: id, near_zip: nearZip || null })) as ProgramRow[];
  return rows[0] ? publicFromRow(rows[0]) : undefined;
}

// ───────────────────────────── Credentials

const credFromRow = (r: Record<string, unknown>): Credential => ({
  id: String(r.id),
  kind: r.kind as CredentialKind,
  issuer: String(r.issuer ?? ''),
  issuedOn: (r.issued_on as string) || undefined,
  expiresOn: String(r.expires_on),
  fileName: String(r.file_name ?? ''),
  status: r.status as Credential['status'],
  decisionNote: (r.decision_note as string) || undefined,
  createdAt: String(r.created_at),
});

export async function myCredentials(): Promise<Credential[]> {
  const rows = check(await db().from('organizer_credentials').select('*').order('created_at', { ascending: false })) as Record<string, unknown>[];
  return rows.map(credFromRow);
}

export interface PickedFile {
  uri: string;
  name: string;
  mimeType?: string;
  size?: number;
}

export const MAX_CREDENTIAL_MB = 10;
const EXT: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' };

/** Upload the document to the private bucket, then send it to the moderators. */
export async function submitCredential(c: { kind: CredentialKind; issuer: string; issuedOn?: string; expiresOn: string; file: PickedFile }): Promise<Credential> {
  if ((c.file.size ?? 0) > MAX_CREDENTIAL_MB * 1024 * 1024) throw new Error(`That file is over ${MAX_CREDENTIAL_MB} MB.`);
  const read = await readForUpload(c.file.uri);
  const contentType = c.file.mimeType || read.contentType;
  const ext = EXT[contentType];
  if (!ext) throw new Error('Upload a PDF or a photo (JPEG, PNG, WebP or HEIC).');
  const path = `${await me()}/${c.kind}-${uid('f').replace(/[^A-Za-z0-9_-]/g, '')}.${ext}`;
  const up = await db().storage.from(BUCKET).upload(path, read.body, { contentType, upsert: false });
  if (up.error) throw new Error('The document didn’t upload. Check your connection and try again.');
  const row = check(
    await db().rpc('submit_credential', { kind: c.kind, issuer: c.issuer.trim(), issued_on: c.issuedOn || null, expires_on: c.expiresOn, file_path: path, file_name: c.file.name.slice(0, 200) }),
  ) as Record<string, unknown>;
  return credFromRow(row);
}

export async function withdrawCredential(id: string) {
  check(await db().rpc('withdraw_credential', { cred: id }));
}

/** A short-lived link to a credential document (the organizer's own, or any for moderators). */
export async function credentialFileUrl(path: string): Promise<string> {
  const { data, error } = await db().storage.from(BUCKET).createSignedUrl(path, 600);
  if (error || !data?.signedUrl) throw new Error('Couldn’t open that document.');
  return data.signedUrl;
}

// ───────────────────────────── Moderators

export interface ProgramQueueItem extends PublicProgram {
  submittedAt?: string;
  organizerPhone: string;
  organizerEmail: string;
  approvedCount: number;
}

export async function programQueue(): Promise<ProgramQueueItem[]> {
  const rows = check(await db().rpc('program_queue')) as ProgramRow[];
  return rows.map((r) => ({
    ...publicFromRow({ ...r, zip: '', cost_notes: '', subject_split: [], last_confirmed_at: r.submitted_at }),
    submittedAt: (r.submitted_at as string) || undefined,
    organizerPhone: String(r.organizer_phone ?? ''),
    organizerEmail: String(r.organizer_email ?? ''),
    approvedCount: Number(r.approved_count ?? 0),
  }));
}

export async function decideProgram(id: string, decision: 'approve' | 'decline' | 'remove', note?: string) {
  check(await db().rpc('decide_program', { pid: id, decision, note: note?.trim() || null }));
}

export interface CredentialQueueItem {
  id: string;
  userId: string;
  kind: CredentialKind;
  issuer: string;
  issuedOn?: string;
  expiresOn: string;
  filePath: string;
  fileName: string;
  createdAt: string;
  displayName: string;
  phone: string;
  email: string;
  badges: OrganizerBadge[];
}

export async function credentialQueue(): Promise<CredentialQueueItem[]> {
  const rows = check(await db().rpc('credential_queue')) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id), userId: String(r.user_id), kind: r.kind as CredentialKind, issuer: String(r.issuer), issuedOn: (r.issued_on as string) || undefined, expiresOn: String(r.expires_on),
    filePath: String(r.file_path), fileName: String(r.file_name ?? ''), createdAt: String(r.created_at), displayName: String(r.display_name), phone: String(r.phone ?? ''), email: String(r.email ?? ''), badges: badgeList(r.badges),
  }));
}

export async function decideCredential(id: string, decision: 'approve' | 'decline', note?: string) {
  check(await db().rpc('decide_credential', { cred: id, decision, note: note?.trim() || null }));
}
