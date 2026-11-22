import { isCore, SUBJECTS } from './subjects';
import type { DateKey, HoursLog, ID, Subject, Task } from './types';

export interface HoursSummary {
  coreMin: number;
  nonCoreMin: number;
  totalMin: number;
  bySubject: Partial<Record<Subject, number>>;
  /** Distinct dates with any completed work or logged time. */
  daysAttended: number;
  attendedDates: DateKey[];
}

/**
 * Attendance & Subject Hours Counter. Completed tasks log their timer minutes
 * (or planned duration) automatically; manual logs cover off-app learning, and
 * program sessions count through the logs their confirmed attendance adds
 * (family- or organizer-confirmed), never from the calendar.
 */
export function summarizeHours(
  tasks: Task[],
  logs: HoursLog[],
  opts: { childId?: ID; from?: DateKey; to?: DateKey } = {},
): HoursSummary {
  const inRange = (d: DateKey) => (!opts.from || d >= opts.from) && (!opts.to || d <= opts.to);
  const forChild = (id: ID) => !opts.childId || id === opts.childId;

  const bySubject: Partial<Record<Subject, number>> = {};
  const dates = new Set<DateKey>();
  let coreMin = 0;
  let nonCoreMin = 0;

  const add = (subject: Subject, min: number, date: DateKey) => {
    if (min <= 0) return;
    bySubject[subject] = (bySubject[subject] ?? 0) + min;
    if (isCore(subject)) coreMin += min;
    else nonCoreMin += min;
    dates.add(date);
  };

  for (const t of tasks) {
    // Program sessions never count as tasks: only confirmed attendance (logged below) does.
    if (t.status !== 'done' || t.hoursExcluded || t.programRef || !forChild(t.childId) || !inRange(t.date)) continue;
    add(t.subject, t.minutesSpent && t.minutesSpent > 0 ? t.minutesSpent : t.durationMin, t.date);
  }
  for (const l of logs) {
    if (!forChild(l.childId) || !inRange(l.date)) continue;
    add(l.subject, l.minutes, l.date);
  }

  const attendedDates = [...dates].sort();
  return { coreMin, nonCoreMin, totalMin: coreMin + nonCoreMin, bySubject, daysAttended: attendedDates.length, attendedDates };
}

export const toHours = (min: number) => Math.round((min / 60) * 10) / 10;

/** "🏃 PE 5 h (non-core)": spelled out, no abbreviations. */
export function subjectHoursLabel(subject: Subject, minutes: number): string {
  const s = SUBJECTS[subject];
  return `${s.icon} ${s.label} ${toHours(minutes)} h${s.core ? '' : ' (non-core)'}`;
}

/** "22.5 of 688 hrs" (or "22.5 hrs" when the state sets no goal). */
export const hoursOfGoal = (minutes: number, goal?: number) => `${toHours(minutes)}${goal ? ` of ${goal}` : ''} hrs`;

export type HoursSource = 'manual' | 'family_confirmed' | 'organizer_confirmed';

/** Logged minutes by who said so (in range, optionally for one child). */
export function hoursBySource(logs: HoursLog[], opts: { childId?: ID; from?: DateKey; to?: DateKey } = {}): Record<HoursSource, number> {
  const out: Record<HoursSource, number> = { manual: 0, family_confirmed: 0, organizer_confirmed: 0 };
  for (const l of logs) {
    if (opts.childId && l.childId !== opts.childId) continue;
    if ((opts.from && l.date < opts.from) || (opts.to && l.date > opts.to)) continue;
    out[l.source ?? 'manual'] += Math.max(0, l.minutes);
  }
  return out;
}

export const SOURCE_LABEL: Record<HoursSource, string> = {
  manual: 'logged by you',
  family_confirmed: 'family confirmed',
  organizer_confirmed: 'organizer confirmed',
};

/** "Programs: 3 h organizer confirmed, 1.5 h family confirmed" (empty when no program hours). */
export function programHoursNote(by: Record<HoursSource, number>): string {
  const parts = (['organizer_confirmed', 'family_confirmed'] as const).filter((k) => by[k] > 0).map((k) => `${toHours(by[k])} h ${SOURCE_LABEL[k]}`);
  return parts.length ? `Programs: ${parts.join(', ')}` : '';
}
