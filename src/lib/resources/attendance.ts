import { addDays, toMinutes } from '../dates';
import type { DateKey, HoursLog, ID, Subject, Task } from '../types';

import { splitMinutes } from './split';

/**
 * Attendance → hours. A program session in the calendar never logs hours by itself: the
 * hours count only once someone confirms the kid went, either the family (honor system:
 * a parent on Today, or the kid in kid mode) or the organizer (marking a roster in
 * Freerange). Each confirmed session becomes hours logs split across the program's
 * subjects, tagged with who confirmed it. An organizer's confirmation replaces the
 * family's for the same session, so it never counts twice.
 */

/** Sessions are asked about for this many days after they happen. */
export const ATTENDANCE_PROMPT_DAYS = 14;

/** "<programRef>|<date>|<childId>": one kid at one session. */
export const sessionKey = (programRef: ID, date: DateKey, childId: ID) => `${programRef}|${date}|${childId}`;

/** Has this session ended (today after its end time, or an earlier day)? */
export function sessionOver(t: Pick<Task, 'date' | 'start' | 'durationMin'>, today: DateKey, nowMin: number): boolean {
  return t.date < today || (t.date === today && nowMin >= toMinutes(t.start) + t.durationMin);
}

/** Program sessions that are over and nobody has confirmed yet (most recent first). */
export function attendancePrompts(tasks: Task[], today: DateKey, nowMin: number, childId?: ID): Task[] {
  const oldest = addDays(today, -ATTENDANCE_PROMPT_DAYS);
  return tasks
    .filter((t) => t.programRef && !t.attendance && t.status !== 'skipped' && t.date >= oldest && (!childId || t.childId === childId) && sessionOver(t, today, nowMin))
    .sort((a, b) => b.date.localeCompare(a.date) || toMinutes(b.start) - toMinutes(a.start));
}

/** Prompts grouped per session (one question for all the kids who went together). */
export function groupPrompts(tasks: Task[]): { key: string; programRef: ID; date: DateKey; title: string; icon: string; tasks: Task[] }[] {
  const out = new Map<string, { key: string; programRef: ID; date: DateKey; title: string; icon: string; tasks: Task[] }>();
  for (const t of tasks) {
    const k = `${t.programRef}|${t.date}|${t.start}`;
    const g = out.get(k) ?? { key: k, programRef: t.programRef!, date: t.date, title: t.title, icon: t.icon, tasks: [] };
    g.tasks.push(t);
    out.set(k, g);
  }
  return [...out.values()];
}

const logId = (prefix: string, id: string, subject: Subject) => `l-${prefix}-${id}-${subject}`;

/**
 * The family confirms (or says the kid missed) one program session. Went: the task is done
 * and its minutes are logged per subject (source 'family_confirmed'). Missed: the task is
 * skipped and nothing counts. Sessions the organizer already confirmed are left as they are.
 */
export function confirmSession(tasks: Task[], logs: HoursLog[], taskId: ID, attended: boolean, at = new Date().toISOString()): { tasks: Task[]; logs: HoursLog[] } {
  const t = tasks.find((x) => x.id === taskId);
  if (!t?.programRef) return { tasks, logs };
  const key = sessionKey(t.programRef, t.date, t.childId);
  if (t.attendance?.source === 'organizer_confirmed' || logs.some((l) => l.sessionKey === key && l.source === 'organizer_confirmed')) return { tasks, logs };
  const rest = logs.filter((l) => !(l.sessionKey === key && l.source === 'family_confirmed'));
  const added: HoursLog[] = attended
    ? splitMinutes(t.durationMin, t.split, t.subject).map((s) => ({
        id: logId('fam', t.id, s.subject),
        childId: t.childId,
        date: t.date,
        subject: s.subject,
        minutes: s.minutes,
        note: `${t.title} (family confirmed)`,
        source: 'family_confirmed',
        programRef: t.programRef,
        sessionKey: key,
      }))
    : [];
  return {
    tasks: tasks.map((x) =>
      x.id === taskId ? { ...x, status: attended ? 'done' : 'skipped', completedAt: attended ? at : undefined, attendance: { attended, source: 'family_confirmed', at } } : x,
    ),
    logs: [...added, ...rest],
  };
}

/** One organizer-marked attendance row, as the family reads it (program_attendance). */
export interface AttendanceRow {
  id: string;
  programId: string;
  signupId: string;
  childRef: ID;
  sessionDate: DateKey;
  present: boolean;
  minutes: number;
  hours: { subject: Subject; minutes: number }[];
  title?: string;
}

/**
 * Bring organizer-confirmed attendance into the family's records. `programRefFor` finds the
 * plan entry for a sign-up (so the kid's session in the calendar shows as confirmed); rows
 * for a sign-up that isn't in the plan still count, under "listing:<program id>".
 * Idempotent: running it again with the same rows changes nothing.
 */
export function mergeOrganizerAttendance(
  rows: AttendanceRow[],
  tasks: Task[],
  logs: HoursLog[],
  programRefFor: (row: AttendanceRow) => ID | undefined,
  childIds: ID[],
): { tasks: Task[]; logs: HoursLog[]; changed: boolean } {
  let nextLogs = logs;
  let nextTasks = tasks;
  for (const row of rows) {
    if (!childIds.includes(row.childRef)) continue;
    const ref = programRefFor(row) ?? `listing:${row.programId}`;
    const key = sessionKey(ref, row.sessionDate, row.childRef);
    const mine = (l: HoursLog) => l.sessionKey === key || l.id.startsWith(`l-org-${row.id}-`);
    const want: HoursLog[] = row.present
      ? row.hours.filter((h) => h.minutes > 0).map((h) => ({
          id: logId('org', row.id, h.subject),
          childId: row.childRef,
          date: row.sessionDate,
          subject: h.subject,
          minutes: h.minutes,
          note: `${row.title ?? 'Program'} (organizer confirmed)`,
          source: 'organizer_confirmed' as const,
          programRef: ref,
          sessionKey: key,
        }))
      : [];
    const have = nextLogs.filter(mine);
    if (JSON.stringify(have) !== JSON.stringify(want)) nextLogs = [...want, ...nextLogs.filter((l) => !mine(l))];
    nextTasks = nextTasks.map((t) => {
      if (t.programRef !== ref || t.date !== row.sessionDate || t.childId !== row.childRef) return t;
      const status = row.present ? 'done' : 'skipped';
      if (t.status === status && t.attendance?.source === 'organizer_confirmed' && t.attendance.attended === row.present) return t;
      return { ...t, status, attendance: { attended: row.present, source: 'organizer_confirmed', at: t.attendance?.at ?? new Date().toISOString() } };
    });
  }
  return { tasks: nextTasks, logs: nextLogs, changed: nextLogs !== logs || nextTasks.some((t, i) => t !== tasks[i]) };
}
