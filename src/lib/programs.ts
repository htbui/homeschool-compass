/**
 * Programs: classes, clubs, co-ops and camps that organizers list (and, later, families
 * add for themselves). The data model is documented at the top of
 * supabase/migrations/20261120000200_roles_programs.sql; this file mirrors it, labels it
 * for people, and checks a draft before it's saved.
 */
import { formatClock, formatDate, isDateKey } from './dates';
import { SUBJECTS } from './subjects';
import type { ClockTime, DateKey, Subject, SubjectShare, Weekday } from './types';

export type ProgramSchedule =
  | { kind: 'weekly'; days: Weekday[]; start: ClockTime; end: ClockTime; startsOn: DateKey; endsOn?: DateKey; every?: 1 | 2 | 3 | 4; notes?: string }
  | { kind: 'once'; date: DateKey; start: ClockTime; end: ClockTime; notes?: string }
  | { kind: 'flexible'; notes: string };

export type CostUnit = 'free' | 'per_session' | 'per_week' | 'per_month' | 'per_term' | 'total';
/** 'none': no sign-up (family-made entries often have none). */
export type SignupMode = 'external_link' | 'in_app' | 'none';
export type ProgramStatus = 'draft' | 'pending_review' | 'published' | 'paused' | 'declined' | 'removed';
export type LocationKind = 'public_place' | 'service_area';

export type { SubjectShare };

export interface ProgramDraft {
  title: string;
  description: string;
  ageMin: number;
  ageMax?: number;
  schedule: ProgramSchedule;
  locationKind: LocationKind;
  locationName: string;
  locationAddress: string;
  serviceArea: string;
  city: string;
  stateCode: string;
  zip: string;
  costCents: number;
  costUnit: CostUnit;
  costNotes: string;
  signupMode: SignupMode;
  signupUrl: string;
  subjectSplit: SubjectShare[];
}

export interface Program extends ProgramDraft {
  id: string;
  status: ProgramStatus;
  reviewNote?: string;
  approvedAt?: string;
  lastConfirmedAt: string;
  updatedAt?: string;
}

/** A program as families browse it, with the organizer's public name and badges. */
export interface PublicProgram extends ProgramDraft {
  id: string;
  /** An organizer's listing, or a family's shared entry (no family name or id is ever sent). */
  listerKind: 'organizer' | 'family';
  lastConfirmedAt: string;
  organizerId: string;
  organizerName: string;
  organizerKind: 'person' | 'organization' | 'family';
  organizerBadges: string[];
  /** Miles from the family's ZIP (server-side, from ZIP centroids or the ZIP-prefix fallback). */
  miles?: number;
  /** No confirmation for PROGRAM_STALE_DAYS: hidden from browse, flagged on its page. */
  stale?: boolean;
}

export const COST_UNIT_LABEL: Record<CostUnit, string> = {
  free: 'Free',
  per_session: 'per session',
  per_week: 'per week',
  per_month: 'per month',
  per_term: 'per term',
  total: 'total',
};

export const STATUS_LABEL: Record<ProgramStatus, string> = {
  draft: 'Draft',
  pending_review: '⏳ Waiting for review',
  published: '✓ Listed',
  paused: '⏸ Paused',
  declined: 'Not approved: see the note',
  removed: '🚩 Taken down by Freerange',
};

export const SIGNUP_LABEL: Record<SignupMode, string> = {
  external_link: 'Link to my sign-up page',
  in_app: 'Sign up in Freerange',
  none: 'No sign-up',
};

const DAY_PLURAL = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const time = (a: ClockTime, b: ClockTime) => `${formatClock(a)}–${formatClock(b)}`;
const day = (d: DateKey) => formatDate(d, { month: 'short', day: 'numeric', year: 'numeric' });

/** "Wednesdays, 9:30 AM–11:30 AM · from Dec 1, 2026"; "Every 2 weeks on Mon & Wed, …". */
export function scheduleLabel(s: ProgramSchedule): string {
  if (s.kind === 'flexible') return s.notes.trim();
  if (s.kind === 'once') return `${formatDate(s.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}, ${time(s.start, s.end)}`;
  const days = [...s.days].sort();
  const every = s.every && s.every > 1 ? s.every : 1;
  const which = days.length === 1 && every === 1 ? DAY_PLURAL[days[0]] : days.length === 7 ? 'every day' : days.map((d) => DAY_SHORT[d]).join(' & ');
  const lead = days.length === 7 && every === 1 ? 'Every day' : every > 1 ? `Every ${every} weeks on ${which}` : days.length === 1 ? which : `Weekly on ${which}`;
  const range = s.endsOn ? `${day(s.startsOn)} – ${day(s.endsOn)}` : `from ${day(s.startsOn)}`;
  return `${lead}, ${time(s.start, s.end)} · ${range}`;
}

export const money = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

export function costLabel(p: Pick<ProgramDraft, 'costCents' | 'costUnit' | 'costNotes'>): string {
  const base = p.costUnit === 'free' || p.costCents === 0 ? 'Free' : `${money(p.costCents)} ${COST_UNIT_LABEL[p.costUnit]}`;
  return p.costNotes.trim() ? `${base} (${p.costNotes.trim()})` : base;
}

export function programAges(min: number, max?: number): string {
  if (max === undefined || max === null) return min > 0 ? `Ages ${min}+` : 'All ages';
  return min === max ? `Age ${min}` : `Ages ${min}–${max}`;
}

export function programPlace(p: Pick<ProgramDraft, 'locationKind' | 'locationName' | 'locationAddress' | 'serviceArea' | 'city' | 'stateCode'>): string {
  const where = [p.city, p.stateCode].filter(Boolean).join(', ');
  if (p.locationKind === 'service_area') return `Comes to you: ${p.serviceArea}${where ? ` (${where})` : ''}`;
  return [p.locationName, p.locationAddress, where].filter(Boolean).join(' · ');
}

export function splitLabel(split: SubjectShare[]): string {
  return split.map((s) => `${s.percent}% ${SUBJECTS[s.subject]?.label ?? s.subject}`).join(' · ');
}

/** Split 100% evenly across subjects; the first ones get the leftover points (34/33/33). */
export function evenSplit(subjects: Subject[]): SubjectShare[] {
  const list = [...new Set(subjects)].slice(0, 6);
  if (!list.length) return [];
  const base = Math.floor(100 / list.length);
  const extra = 100 - base * list.length;
  return list.map((subject, i) => ({ subject, percent: base + (i < extra ? 1 : 0) }));
}

export function splitProblem(split: SubjectShare[]): string | undefined {
  if (!split.length) return undefined;
  if (split.length > 6) return 'at most 6 subjects';
  if (new Set(split.map((s) => s.subject)).size !== split.length) return 'each subject once';
  if (split.some((s) => !Number.isInteger(s.percent) || s.percent < 1 || s.percent > 100)) return 'whole percents from 1 to 100';
  const total = split.reduce((a, s) => a + s.percent, 0);
  return total === 100 ? undefined : `subject percents that add up to 100 (now ${total})`;
}

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

export function scheduleProblem(s: ProgramSchedule): string | undefined {
  if (s.kind === 'flexible') return s.notes.trim().length >= 3 ? undefined : 'a note on when it happens';
  if (!CLOCK.test(s.start) || !CLOCK.test(s.end)) return 'start and end times';
  if (s.end <= s.start) return 'an end time after the start';
  if (s.kind === 'once') return isDateKey(s.date) ? undefined : 'the date';
  if (!s.days.length) return 'at least one day of the week';
  if (!isDateKey(s.startsOn)) return 'the first date';
  if (s.endsOn && (!isDateKey(s.endsOn) || s.endsOn < s.startsOn)) return 'a last date after the first';
  return undefined;
}

export const validSignupUrl = (u: string) => /^https?:\/\/[^\s]+\.[^\s]+$/i.test(u.trim());

/** What's still needed before a draft can be saved, worded for the "Still needed:" hint. */
export function programProblems(d: ProgramDraft): string[] {
  return [
    d.title.trim().length < 3 && 'a name (3+ characters)',
    (!Number.isInteger(d.ageMin) || d.ageMin < 0 || d.ageMin > 99) && 'the youngest age',
    d.ageMax !== undefined && (!Number.isInteger(d.ageMax) || d.ageMax < d.ageMin || d.ageMax > 99) && 'an oldest age at or above the youngest',
    scheduleProblem(d.schedule),
    d.locationKind === 'public_place' && d.locationName.trim().length < 2 && 'the public place where it meets',
    d.locationKind === 'service_area' && d.serviceArea.trim().length < 2 && 'the area you serve',
    d.zip.trim() !== '' && !/^\d{5}$/.test(d.zip.trim()) && 'a 5-digit ZIP (or leave it blank)',
    d.costUnit !== 'free' && d.costCents <= 0 && 'the price (or choose Free)',
    d.signupMode === 'external_link' && !validSignupUrl(d.signupUrl) && 'your sign-up page’s web address',
    splitProblem(d.subjectSplit),
  ].filter((x): x is string => !!x);
}

export const emptyProgram = (today: DateKey, place?: Partial<Pick<ProgramDraft, 'locationKind' | 'locationName' | 'locationAddress' | 'serviceArea' | 'city' | 'stateCode' | 'zip'>>): ProgramDraft => ({
  title: '',
  description: '',
  ageMin: 5,
  ageMax: 12,
  schedule: { kind: 'weekly', days: [], start: '09:00', end: '10:00', startsOn: today, every: 1 },
  locationKind: 'public_place',
  locationName: '',
  locationAddress: '',
  serviceArea: '',
  city: '',
  stateCode: '',
  zip: '',
  costCents: 0,
  costUnit: 'free',
  costNotes: '',
  signupMode: 'external_link',
  signupUrl: '',
  subjectSplit: [],
  ...place,
});

/** Database row ↔ app shape. */
export type ProgramRow = Record<string, unknown>;

export function toRow(d: ProgramDraft): ProgramRow {
  const free = d.costUnit === 'free' || d.costCents <= 0;
  return {
    title: d.title.trim(),
    description: d.description.trim(),
    age_min: d.ageMin,
    age_max: d.ageMax ?? null,
    schedule: d.schedule.kind === 'weekly' ? { ...d.schedule, days: [...d.schedule.days].sort(), every: d.schedule.every ?? 1, endsOn: d.schedule.endsOn || undefined } : d.schedule,
    location_kind: d.locationKind,
    location_name: d.locationKind === 'public_place' ? d.locationName.trim() : '',
    location_address: d.locationKind === 'public_place' ? d.locationAddress.trim() : '',
    service_area: d.locationKind === 'service_area' ? d.serviceArea.trim() : '',
    city: d.city.trim(),
    state_code: d.stateCode || null,
    zip: d.zip.trim() || null,
    cost_cents: free ? 0 : Math.round(d.costCents),
    cost_unit: free ? 'free' : d.costUnit,
    cost_notes: d.costNotes.trim(),
    signup_mode: d.signupMode,
    signup_url: d.signupUrl.trim() || null,
    subject_split: d.subjectSplit,
  };
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');

export function draftFromRow(r: ProgramRow): ProgramDraft {
  return {
    title: str(r.title),
    description: str(r.description),
    ageMin: Number(r.age_min ?? 0),
    ageMax: r.age_max === null || r.age_max === undefined ? undefined : Number(r.age_max),
    schedule: r.schedule as ProgramSchedule,
    locationKind: (r.location_kind as LocationKind) ?? 'public_place',
    locationName: str(r.location_name),
    locationAddress: str(r.location_address),
    serviceArea: str(r.service_area),
    city: str(r.city),
    stateCode: str(r.state_code),
    zip: str(r.zip),
    costCents: Number(r.cost_cents ?? 0),
    costUnit: (r.cost_unit as CostUnit) ?? 'free',
    costNotes: str(r.cost_notes),
    signupMode: (r.signup_mode as SignupMode) ?? 'external_link',
    signupUrl: str(r.signup_url),
    subjectSplit: Array.isArray(r.subject_split) ? (r.subject_split as SubjectShare[]) : [],
  };
}

export function programFromRow(r: ProgramRow): Program {
  return {
    ...draftFromRow(r),
    id: String(r.id),
    status: r.status as ProgramStatus,
    reviewNote: str(r.review_note) || undefined,
    approvedAt: str(r.approved_at) || undefined,
    lastConfirmedAt: str(r.last_confirmed_at),
    updatedAt: str(r.updated_at) || undefined,
  };
}

export function publicFromRow(r: ProgramRow): PublicProgram {
  const miles = r.miles === null || r.miles === undefined ? undefined : Number(r.miles);
  return {
    ...draftFromRow(r),
    id: String(r.id),
    listerKind: r.lister_kind === 'family' ? 'family' : 'organizer',
    lastConfirmedAt: str(r.last_confirmed_at),
    organizerId: r.organizer_id ? String(r.organizer_id) : '',
    organizerName: str(r.organizer_name),
    organizerKind: r.organizer_kind === 'organization' ? 'organization' : r.organizer_kind === 'family' ? 'family' : 'person',
    organizerBadges: Array.isArray(r.organizer_badges) ? (r.organizer_badges as string[]) : [],
    miles: miles !== undefined && Number.isFinite(miles) ? miles : undefined,
    stale: r.stale === true ? true : undefined,
  };
}

/** What an organizer can do with a program next. */
export function programActions(status: ProgramStatus): ('submit' | 'resume' | 'pause' | 'withdraw' | 'edit')[] {
  switch (status) {
    case 'draft':
    case 'declined':
      return ['edit', 'submit'];
    case 'pending_review':
      return ['edit', 'withdraw'];
    case 'published':
      return ['edit', 'pause'];
    case 'paused':
      return ['edit', 'resume'];
    default:
      return [];
  }
}

/** Shown after submitting, by the status the server chose. */
export function submitMessage(status: string): string {
  return status === 'published'
    ? 'Listed: families can find it in Resources → Find & join now.'
    : 'Sent to Freerange moderators. Your first listings are checked by a person; it goes live once it’s approved.';
}
