/**
 * Organizers: the Basic tier (required to list programs publicly), precise verification
 * badges, child-safety credentials with expiry dates, and the organizer policies.
 * Mirrors supabase/migrations/20261120000200_roles_programs.sql.
 */
import { diffDays } from './dates';
import type { DateKey } from './types';

/** Bump with the policy text; must match organizer_policy_version() on the server. */
export const POLICY_VERSION = 'draft-2026-11-20';

export interface Policy {
  title: string;
  status: string;
  sections: { heading: string; body: string }[];
}

const DRAFT = 'DRAFT, pending legal review. This placeholder text is not final and may change before launch.';

export const CODE_OF_CONDUCT: Policy = {
  title: 'Organizer code of conduct',
  status: DRAFT,
  sections: [
    { heading: 'Be who you say you are', body: 'Use your real name or your organization’s real name, keep your contact details current, and describe your programs honestly: what happens, who leads it, the ages it suits, what it costs, and where it meets.' },
    { heading: 'Treat families with respect', body: 'Welcome every family that fits your program’s stated ages and requirements. No harassment, discrimination, or pressure to buy anything not described in the listing.' },
    { heading: 'Keep listings fresh', body: 'Update or pause a program when the schedule, place, or price changes, and confirm it is still happening when Freerange asks. Cancel with as much notice as you can.' },
    { heading: 'Handle money fairly', body: 'Charge only the price shown. State your refund and cancellation policy before families sign up.' },
    { heading: 'Respect privacy', body: 'Use families’ details only to run your program. Don’t share them, sell them, or add families to mailing lists without asking.' },
    { heading: 'Moderation', body: 'Freerange moderators may review, pause, or remove listings and organizer pages that break this code, and may ask for more information at any time.' },
  ],
};

export const CHILD_SAFETY_POLICY: Policy = {
  title: 'Child-safety policy',
  status: DRAFT,
  sections: [
    { heading: 'Public, observable settings', body: 'Meet in public places or places open to parents. Parents or guardians are welcome to observe any session.' },
    { heading: 'No one-on-one isolation', body: 'Avoid being alone with a child out of sight of other adults. When one-on-one time is part of the program (for example tutoring), keep it observable and interruptible, and tell parents ahead of time.' },
    { heading: 'Communication goes through parents', body: 'Contact children only through or with their parents or guardians. No private messages, social media contact, or gifts to children.' },
    { heading: 'Photos and personal information', body: 'Ask parents before photographing children, and never post a child’s full name, school, or location.' },
    { heading: 'Screening and training', body: 'Everyone who works directly with children in your program should be screened and trained to the standard that fits the activity. Upload background checks, safety training, CPR / first aid, and insurance to show families what was checked.' },
    { heading: 'Report concerns', body: 'Report suspected abuse or neglect to local authorities right away (in an emergency, call 911), and tell Freerange at support@freerangehomeschooling.com.' },
  ],
};

/** Every badge says exactly what was checked; there is never a vague "trusted" badge. */
export type OrganizerBadge = 'email_confirmed' | 'organizer_basics' | 'id_verified' | 'background_check' | 'safesport' | 'cpr_first_aid' | 'insurance';

export const BADGE_LABEL: Record<OrganizerBadge, string> = {
  email_confirmed: 'Email confirmed',
  organizer_basics: 'Organizer basics complete',
  id_verified: 'ID verified',
  background_check: 'Background check on file',
  safesport: 'Child-safety training on file',
  cpr_first_aid: 'CPR / first aid certified',
  insurance: 'Insured',
};

export const BADGE_ICON: Record<OrganizerBadge, string> = {
  email_confirmed: '✉️',
  organizer_basics: '✅',
  id_verified: '🪪',
  background_check: '🛡️',
  safesport: '🧒',
  cpr_first_aid: '⛑️',
  insurance: '📄',
};

const BADGE_ORDER = Object.keys(BADGE_LABEL) as OrganizerBadge[];

/** Known badges from the server, in a stable order (unknown ones are dropped). */
export const badgeList = (raw: unknown): OrganizerBadge[] => (Array.isArray(raw) ? BADGE_ORDER.filter((b) => raw.includes(b)) : []);

export type CredentialKind = 'background_check' | 'safesport' | 'cpr_first_aid' | 'insurance';

export const CREDENTIAL_INFO: Record<CredentialKind, { label: string; hint: string; issuerExample: string }> = {
  background_check: { label: 'Background check', hint: 'A report or certificate from a background-check provider.', issuerExample: 'Sterling Volunteers' },
  safesport: { label: 'Child-safety training (e.g. SafeSport)', hint: 'A training certificate, like SafeSport or Darkness to Light.', issuerExample: 'U.S. Center for SafeSport' },
  cpr_first_aid: { label: 'CPR / first aid', hint: 'Your current CPR or first-aid card.', issuerExample: 'American Red Cross' },
  insurance: { label: 'Liability insurance', hint: 'A certificate of insurance showing the policy dates.', issuerExample: 'Acme Mutual' },
};

export const CREDENTIAL_KINDS = Object.keys(CREDENTIAL_INFO) as CredentialKind[];

export interface Credential {
  id: string;
  kind: CredentialKind;
  issuer: string;
  issuedOn?: DateKey;
  expiresOn: DateKey;
  fileName: string;
  status: 'pending' | 'approved' | 'declined' | 'withdrawn' | 'revoked';
  decisionNote?: string;
  createdAt: string;
}

export type CredentialState = 'pending' | 'active' | 'expiring' | 'expired' | 'declined' | 'revoked' | 'withdrawn';

/** Days before expiry when an organizer is asked to upload a new one. */
export const EXPIRY_WARNING_DAYS = 30;

/** Approved credentials count until (and including) their expiry date, then lapse on their own. */
export function credentialState(c: Pick<Credential, 'status' | 'expiresOn'>, today: DateKey): CredentialState {
  if (c.status !== 'approved') return c.status;
  const left = diffDays(today, c.expiresOn);
  if (left < 0) return 'expired';
  return left <= EXPIRY_WARNING_DAYS ? 'expiring' : 'active';
}

export const CREDENTIAL_STATE_LABEL: Record<CredentialState, string> = {
  pending: '⏳ Waiting for review',
  active: '✓ Approved',
  expiring: '⚠️ Expires soon: upload a new one',
  expired: 'Expired: upload a new one',
  declined: 'Not approved: see the note',
  revoked: 'Removed by Freerange: see the note',
  withdrawn: 'Withdrawn',
};

/** The latest credential of each kind (what the organizer sees on their checklist). */
export function latestByKind(list: Credential[]): Partial<Record<CredentialKind, Credential>> {
  const out: Partial<Record<CredentialKind, Credential>> = {};
  for (const c of [...list].filter((x) => x.status !== 'withdrawn').sort((a, b) => a.createdAt.localeCompare(b.createdAt))) out[c.kind] = c;
  return out;
}

export interface OrganizerProfileDraft {
  displayName: string;
  nameKind: 'person' | 'organization';
  phone: string;
  placeKind: 'public_place' | 'service_area';
  placeName: string;
  placeAddress: string;
  serviceArea: string;
  city: string;
  stateCode: string;
  zip: string;
  bio: string;
  website: string;
}

export const emptyOrganizerDraft = (): OrganizerProfileDraft => ({ displayName: '', nameKind: 'person', phone: '', placeKind: 'public_place', placeName: '', placeAddress: '', serviceArea: '', city: '', stateCode: '', zip: '', bio: '', website: '' });

/** 10–15 digits, written the usual ways (mirrors save_organizer_profile()). */
export const validPhone = (p: string) => /^\+?[0-9 ().-]{7,24}$/.test(p.trim()) && p.replace(/\D/g, '').length >= 10 && p.replace(/\D/g, '').length <= 15;

/** What's still missing for the Basic tier, worded for the "Still needed:" hint. */
export function basicsMissing(d: OrganizerProfileDraft, agreed: { conduct: boolean; safety: boolean }): string[] {
  return [
    d.displayName.trim().length < 2 && 'your name or organization’s name',
    !validPhone(d.phone) && 'a phone number with area code',
    d.placeKind === 'public_place' && d.placeName.trim().length < 2 && 'a public meeting place',
    d.placeKind === 'service_area' && d.serviceArea.trim().length < 2 && 'the area you serve',
    d.zip.trim() !== '' && !/^\d{5}$/.test(d.zip.trim()) && 'a 5-digit ZIP (or leave it blank)',
    !agreed.conduct && 'agreeing to the code of conduct',
    !agreed.safety && 'agreeing to the child-safety policy',
  ].filter((x): x is string => !!x);
}

/** The public place or service area, in one line. */
export function placeLine(p: Pick<OrganizerProfileDraft, 'placeKind' | 'placeName' | 'placeAddress' | 'serviceArea' | 'city' | 'stateCode'>): string {
  const where = [p.city, p.stateCode].filter(Boolean).join(', ');
  if (p.placeKind === 'service_area') return `Serves ${p.serviceArea}${where ? ` (${where})` : ''}`;
  return [p.placeName, p.placeAddress, where].filter(Boolean).join(' · ');
}
