import { distanceBand } from '../community';
import { addDays, ageOn, diffDays, formatClock, isDateKey, localDateKey, toMinutes, weekdayOf } from '../dates';
import { blockRunsOn } from '../schedule';
import type { ProgramDraft, ProgramSchedule, PublicProgram } from '../programs';
import type { Child, DateKey, ID, Subject, SubjectShare, Task, Weekday } from '../types';

/**
 * Find & join: browsing programs (organizers' listings and families' shared entries from
 * the server, plus the family's own private entries on this device), filtering, distance,
 * and freshness.
 */

/**
 * A listed program with no confirmation (organizer save, "still happening", or a family's
 * "Still happening? Yes") for this many days drops out of browsing. Mirrors
 * public.program_stale_days() in supabase/migrations/20261122000100_resources.sql.
 */
export const PROGRAM_STALE_DAYS = 90;
/** Families who added a program are asked "Still happening?" when it's this old… */
export const STILL_HAPPENING_DAYS = 30;
/** …and not asked again for this long after they answer or dismiss it. */
export const STILL_HAPPENING_SNOOZE_DAYS = 30;

/** A family's own program entry: kept on its devices (synced), private unless shared. */
export interface FamilyProgram extends ProgramDraft {
  id: ID;
  createdAt: string;
  /** The family last said it's still happening (or saved it). */
  lastConfirmedAt: string;
  /** The copy shared with families nearby (moderated before it's public). */
  shared?: { id: string; status: 'draft' | 'pending_review' | 'published' | 'paused' | 'declined' | 'removed'; reviewNote?: string; hidden?: boolean };
}

/** A program the family added to its plan (blocks and tasks point at it through `programRef`). */
export interface PlanProgram {
  id: ID;
  /** A listing from the server, or the family's own entry. */
  source: 'listing' | 'mine';
  /** Server program id, or the FamilyProgram id. */
  programId: string;
  title: string;
  icon: string;
  childIds: ID[];
  blockId?: ID;
  schedule: ProgramSchedule;
  /** What the family sees offline: the place line and who runs it. */
  place: string;
  organizerName?: string;
  split: SubjectShare[];
  travelMin: number;
  /** The in-app sign-up, when the family signed up inside Freerange. */
  signupId?: string;
  addedAt: string;
  /** When the lister last confirmed it (the listing's, or the family's own). */
  lastConfirmedAt: string;
  /** When the family last answered (or put off) "Still happening?". */
  stillAskedAt?: string;
}

/** The family's own entry in the same shape as a listing, for one browse list. */
export function asListing(p: FamilyProgram): PublicProgram & { mine: true } {
  return { ...p, listerKind: 'family', organizerId: '', organizerName: 'Your family', organizerKind: 'family', organizerBadges: [], mine: true };
}

/**
 * Miles between two ZIP codes on this device: 0 for the same ZIP, about 20 for the same
 * 3-digit prefix (≈ the same metro area), unknown otherwise. The same fallback the
 * server's zip_miles() uses when it has no ZIP centroids.
 */
export function approxZipMiles(a?: string, b?: string): number | undefined {
  if (!a || !b || !/^\d{5}$/.test(a) || !/^\d{5}$/.test(b)) return undefined;
  if (a === b) return 0;
  return a.slice(0, 3) === b.slice(0, 3) ? 20 : undefined;
}

/** "within 5 mi", or undefined when the distance isn't known. */
export const milesBand = (miles?: number) => (miles === undefined ? undefined : distanceBand(miles));

/** The weekdays a program meets (none for flexible ones). */
export function programDays(s: ProgramSchedule): Weekday[] {
  if (s.kind === 'weekly') return [...s.days].sort();
  if (s.kind === 'once') return isDateKey(s.date) ? [weekdayOf(s.date)] : [];
  return [];
}

/** Does the program meet on this date? Mirrors public.program_meets_on() (flexible programs: any day). */
export function programMeetsOn(s: ProgramSchedule, date: DateKey): boolean {
  if (s.kind === 'flexible') return true;
  if (s.kind === 'once') return s.date === date;
  return blockRunsOn({ days: s.days, startsOn: s.startsOn, endsOn: s.endsOn, everyWeeks: s.every }, date);
}

/** The program's most recent meeting days, today first, looking back `lookback` days (for marking attendance). */
export function recentSessions(s: ProgramSchedule, today: DateKey, count = 6, lookback = 60): DateKey[] {
  const out: DateKey[] = [];
  if (s.kind === 'flexible') return [today];
  for (let i = 0; i <= lookback && out.length < count; i++) {
    const d = addDays(today, -i);
    if (programMeetsOn(s, d)) out.push(d);
  }
  return out;
}

/** Kids' ages today. */
export const kidAges = (kids: Pick<Child, 'birthdate'>[], today?: DateKey) => kids.map((k) => ageOn(k.birthdate, today));

export const fitsAge = (p: Pick<ProgramDraft, 'ageMin' | 'ageMax'>, age: number) => age >= p.ageMin && age <= (p.ageMax ?? 99);

export interface ProgramFilter {
  /** Only programs this close (unknown distances are left out). */
  maxMiles?: number;
  /** Only programs at least one of these ages fits. */
  ages?: number[];
  subject?: Subject;
  freeOnly?: boolean;
  /** Only programs that meet on this weekday. */
  day?: Weekday;
}

/** Filter and sort: nearest first (unknown distance last), then most recently confirmed. */
export function filterPrograms<P extends Pick<PublicProgram, 'ageMin' | 'ageMax' | 'schedule' | 'subjectSplit' | 'costUnit' | 'costCents' | 'lastConfirmedAt'> & { miles?: number }>(list: P[], f: ProgramFilter): P[] {
  return list
    .filter((p) => f.maxMiles === undefined || (p.miles !== undefined && p.miles <= f.maxMiles))
    .filter((p) => !f.ages?.length || f.ages.some((a) => fitsAge(p, a)))
    .filter((p) => !f.subject || p.subjectSplit.some((s) => s.subject === f.subject))
    .filter((p) => !f.freeOnly || p.costUnit === 'free' || p.costCents === 0)
    .filter((p) => f.day === undefined || programDays(p.schedule).includes(f.day))
    .sort((a, b) => (a.miles ?? Infinity) - (b.miles ?? Infinity) || b.lastConfirmedAt.localeCompare(a.lastConfirmedAt));
}

/** Days since a timestamp or date (local calendar days). */
export function daysSince(at: string, today: DateKey): number {
  return Math.max(0, diffDays(localDateKey(at), today));
}

/** No confirmation for PROGRAM_STALE_DAYS (the server hides these from browsing too). */
export const isStale = (lastConfirmedAt: string, today: DateKey, days = PROGRAM_STALE_DAYS) => !!lastConfirmedAt && daysSince(lastConfirmedAt, today) > days;

/** Programs in the plan to ask "Still happening?" about. */
export function stillHappeningDue(list: PlanProgram[], today: DateKey): PlanProgram[] {
  return list.filter(
    (p) => p.lastConfirmedAt && daysSince(p.lastConfirmedAt, today) >= STILL_HAPPENING_DAYS && (!p.stillAskedAt || daysSince(p.stillAskedAt, today) >= STILL_HAPPENING_SNOOZE_DAYS),
  );
}

/** "Last confirmed Nov 2, 2026" / "Last confirmed today". */
export function confirmedLabel(at: string, today: DateKey): string {
  const n = daysSince(at, today);
  if (n === 0) return 'Last confirmed today';
  if (n === 1) return 'Last confirmed yesterday';
  if (n < 60) return `Last confirmed ${n} days ago`;
  return `Last confirmed ${new Date(`${localDateKey(at)}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
}

/** "⚽ Soccer at 1:00 PM · leave 12:40 PM" for a program session in a kid's or parent's day. */
export function sessionLine(t: Pick<Task, 'icon' | 'title' | 'start' | 'travelMin'>): string {
  const leave = t.travelMin ? ` · leave ${formatClock(minus(t.start, t.travelMin))}` : '';
  return `${t.icon} ${t.title} at ${formatClock(t.start)}${leave}`;
}

/** "at 1:00 PM · leave 12:40 PM" (the caption under a session's title). */
export function sessionWhen(t: Pick<Task, 'start' | 'travelMin'>): string {
  return `at ${formatClock(t.start)}${t.travelMin ? ` · leave ${formatClock(minus(t.start, t.travelMin))}` : ''}`;
}

const minus = (clock: string, min: number) => {
  const m = Math.max(0, toMinutes(clock) - min);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
