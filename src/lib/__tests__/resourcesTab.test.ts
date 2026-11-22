// The Resources tab: curated programs & benefits (grouping, freshness, "Remind me"), Find & join
// (filters, distance, staleness, "Still happening?"), Add to plan (blocks, one-offs, travel,
// expenses), subject-split math, and attendance → hours (only confirmed sessions count; the
// organizer's confirmation wins over the family's, never counted twice).
import { describe, expect, it } from 'vitest';

import { complianceStatus } from '../compliance';
import { addDays, weekdayOf } from '../dates';
import { hoursBySource, programHoursNote, summarizeHours } from '../hours';
import { arrangeNotices, moderationNotice } from '../notifications';
import { emptyProgram, publicFromRow, scheduleLabel, type ProgramSchedule, type PublicProgram } from '../programs';
import { RESOURCES } from '../resources';
import { ATTENDANCE_PROMPT_DAYS, attendancePrompts, confirmSession, groupPrompts, mergeOrganizerAttendance, sessionKey, sessionOver, type AttendanceRow } from '../resources/attendance';
import { groupedResources, isLaunchState, liveReminders, makeReminder, mayBeOutOfDate, nextReminderDate, REMIND_LEAD_DAYS, reminderNotices, sourceHost } from '../resources/curated';
import { addToPlanProblems, firstDay, listedPrice, planProgram } from '../resources/plan';
import {
  approxZipMiles,
  asListing,
  confirmedLabel,
  daysSince,
  filterPrograms,
  fitsAge,
  isStale,
  milesBand,
  PROGRAM_STALE_DAYS,
  programDays,
  programMeetsOn,
  recentSessions,
  sessionLine,
  stillHappeningDue,
  STILL_HAPPENING_DAYS,
  type FamilyProgram,
  type PlanProgram,
} from '../resources/programsView';
import { primarySubject, setShare, shareLabel, splitMinutes, toggleSubject } from '../resources/split';
import type { ResourceEntry } from '../resources/types';
import { blockRunsOn, tasksForDate } from '../schedule';
import type { HoursLog, RhythmBlock, Task } from '../types';

const TODAY = '2026-11-21'; // a Saturday

// ───────────────────────────── Subject split math

describe('splitMinutes (same rule as public.split_minutes)', () => {
  it('splits evenly and keeps every minute', () => {
    expect(splitMinutes(90, [{ subject: 'science', percent: 50 }, { subject: 'pe', percent: 50 }])).toEqual([{ subject: 'science', minutes: 45 }, { subject: 'pe', minutes: 45 }]);
    expect(splitMinutes(100, [{ subject: 'math', percent: 34 }, { subject: 'art', percent: 33 }, { subject: 'pe', percent: 33 }])).toEqual([
      { subject: 'math', minutes: 34 }, { subject: 'art', minutes: 33 }, { subject: 'pe', minutes: 33 },
    ]);
  });

  it('gives leftover minutes to the largest remainders, ties to the earlier subject', () => {
    // 7 min at 33/33/34: floors 2/2/2, remainders 31/31/38 → the 34% share gets the minute (as on the server).
    expect(splitMinutes(7, [{ subject: 'math', percent: 33 }, { subject: 'art', percent: 33 }, { subject: 'pe', percent: 34 }]).map((s) => s.minutes)).toEqual([2, 2, 3]);
    // 5 min at 50/50: 2.5 each → the first subject gets the odd minute.
    expect(splitMinutes(5, [{ subject: 'science', percent: 50 }, { subject: 'pe', percent: 50 }]).map((s) => s.minutes)).toEqual([3, 2]);
    for (const total of [1, 13, 59, 61, 95, 121]) {
      const out = splitMinutes(total, [{ subject: 'math', percent: 60 }, { subject: 'art', percent: 25 }, { subject: 'pe', percent: 15 }]);
      expect(out.reduce((a, s) => a + s.minutes, 0)).toBe(total);
    }
  });

  it('drops subjects that round to nothing, and falls back without a split', () => {
    expect(splitMinutes(1, [{ subject: 'science', percent: 50 }, { subject: 'pe', percent: 50 }])).toEqual([{ subject: 'science', minutes: 1 }]);
    expect(splitMinutes(45, [], 'pe')).toEqual([{ subject: 'pe', minutes: 45 }]);
    expect(splitMinutes(45, undefined)).toEqual([{ subject: 'other', minutes: 45 }]);
    expect(splitMinutes(0, [{ subject: 'pe', percent: 100 }])).toEqual([]);
  });

  it('editing helpers keep the split usable', () => {
    expect(toggleSubject([], 'science')).toEqual([{ subject: 'science', percent: 100 }]);
    expect(toggleSubject([{ subject: 'science', percent: 100 }], 'pe')).toEqual([{ subject: 'science', percent: 50 }, { subject: 'pe', percent: 50 }]);
    expect(toggleSubject([{ subject: 'science', percent: 50 }, { subject: 'pe', percent: 50 }], 'science')).toEqual([{ subject: 'pe', percent: 100 }]);
    expect(setShare([{ subject: 'science', percent: 50 }], 'science', 140)).toEqual([{ subject: 'science', percent: 100 }]);
    expect(primarySubject([{ subject: 'science', percent: 40 }, { subject: 'pe', percent: 60 }])).toBe('pe');
    expect(primarySubject([], 'art')).toBe('art');
    expect(shareLabel([{ subject: 'science', percent: 50 }, { subject: 'pe', percent: 50 }])).toBe('50% Science · 50% PE');
  });
});

// ───────────────────────────── Programs & benefits

const entry = (p: Partial<ResourceEntry> = {}): ResourceEntry => ({
  id: 'xx-test', title: 'Test grant', kind: 'funding', summary: '', whoQualifies: '', homeschoolFit: 'eligible', amount: '$1', deadlines: [],
  nextStep: { action: 'Apply', url: 'https://example.gov/apply' }, sources: ['https://www.example.gov/a'], lastChecked: '2026-11-20', checkedBy: 'test', reviewInterval: 'P6M', confidence: 'high', ...p,
});

describe('programs & benefits by state', () => {
  it('launch states get their own list grouped by kind, plus federal', () => {
    for (const st of ['CO', 'TX', 'FL', 'AZ']) {
      expect(isLaunchState(st)).toBe(true);
      const ids = groupedResources(st).flatMap((g) => g.entries.map((e) => e.id));
      expect(ids.some((id) => id.startsWith(`${st.toLowerCase()}-`))).toBe(true);
      expect(ids.some((id) => id.startsWith('us-'))).toBe(true);
      expect(new Set(ids).size).toBe(RESOURCES[st as 'CO'].length + RESOURCES.US.length);
    }
  });

  it('other states show federal entries only (the law summary and "coming" note come from the screen)', () => {
    expect(isLaunchState('NC')).toBe(false);
    const ids = groupedResources('NC').flatMap((g) => g.entries.map((e) => e.id));
    expect(ids.length).toBe(RESOURCES.US.length);
    expect(ids.every((id) => id.startsWith('us-'))).toBe(true);
    expect(groupedResources(undefined).flatMap((g) => g.entries).length).toBe(RESOURCES.US.length);
  });

  it('groups come in a fixed order with nothing empty', () => {
    const kinds = groupedResources('CO').map((g) => g.kind);
    expect(kinds[0]).toBe('funding');
    expect(groupedResources('CO').every((g) => g.entries.length > 0)).toBe(true);
  });

  it('entries past their review interval are flagged "may be out of date"', () => {
    expect(mayBeOutOfDate(entry({ lastChecked: '2026-11-20', reviewInterval: 'P6M' }), TODAY)).toBe(false);
    expect(mayBeOutOfDate(entry({ lastChecked: '2026-05-20', reviewInterval: 'P6M' }), TODAY)).toBe(true);
    expect(mayBeOutOfDate(entry({ lastChecked: '2026-05-22', reviewInterval: 'P6M' }), TODAY)).toBe(false);
    // A bad interval can't be trusted either.
    expect(mayBeOutOfDate(entry({ reviewInterval: 'soon' }), TODAY)).toBe(true);
    // Today's bundled data is all fresh.
    expect(Object.values(RESOURCES).flat().filter((e) => mayBeOutOfDate(e, '2026-11-21'))).toEqual([]);
  });

  it('source links show their site', () => {
    expect(sourceHost('https://www.irs.gov/taxtopics/tc313')).toBe('irs.gov');
  });
});

describe('Remind me', () => {
  const grant = entry({ deadlines: [{ label: 'Applications', opens: '2027-02-01', closes: '2027-04-30' }, { label: 'Old', date: '2026-01-01' }] });

  it('picks the next upcoming date: a window opening before its close', () => {
    expect(nextReminderDate(grant, TODAY)).toEqual({ on: '2027-02-01', label: 'Applications', what: 'opens' });
    expect(nextReminderDate(grant, '2027-03-01')).toEqual({ on: '2027-04-30', label: 'Applications', what: 'closes' });
    expect(nextReminderDate(grant, '2027-05-01')).toBeUndefined();
    expect(nextReminderDate(entry({ deadlines: [{ label: 'Every year', recurring: 'annual' }] }), TODAY)).toBeUndefined();
  });

  it(`reminds ${REMIND_LEAD_DAYS} days ahead, or right away when it's sooner`, () => {
    const r = makeReminder(grant, TODAY, 'rm1', '2026-11-21T10:00:00Z')!;
    expect(r).toMatchObject({ resourceId: 'xx-test', on: '2027-02-01', remindOn: addDays('2027-02-01', -REMIND_LEAD_DAYS), what: 'opens' });
    const soon = makeReminder(entry({ deadlines: [{ label: 'Free day', date: '2026-11-27' }] }), TODAY, 'rm2')!;
    expect(soon.remindOn).toBe(TODAY);
    expect(makeReminder(entry(), TODAY, 'rm3')).toBeUndefined();
  });

  it('shows an in-app notification from the reminder day through the date, then drops off', () => {
    const r = makeReminder(grant, TODAY, 'rm1')!;
    expect(reminderNotices([r], TODAY)).toEqual([]);
    const [n] = reminderNotices([r], r.remindOn);
    expect(n).toMatchObject({ kind: 'reminder', link: { to: 'resources', resourceId: 'xx-test' } });
    expect(n.title).toMatch(/Test grant: opens on Feb 1/);
    expect(reminderNotices([r], '2027-02-01')[0].title).toMatch(/opens today/);
    expect(reminderNotices([r], '2027-02-02')).toEqual([]);
    expect(liveReminders([r], '2027-02-02')).toEqual([]);
    // Unread first like every other notification.
    expect(arrangeNotices(reminderNotices([r], r.remindOn), {}).unread).toBe(1);
  });
});

// ───────────────────────────── Find & join

const listing = (p: Partial<PublicProgram> = {}): PublicProgram => ({
  ...emptyProgram('2026-11-01'),
  id: 'p1', title: 'Soccer', listerKind: 'organizer', lastConfirmedAt: '2026-11-20T10:00:00Z', organizerId: 'o1', organizerName: 'Coach', organizerKind: 'person', organizerBadges: [],
  ageMin: 5, ageMax: 9, schedule: { kind: 'weekly', days: [3], start: '13:00', end: '14:00', startsOn: '2026-11-01', every: 1 }, ...p,
});

describe('Find & join filters', () => {
  const list = [
    listing({ id: 'near', miles: 2, subjectSplit: [{ subject: 'pe', percent: 100 }] }),
    listing({ id: 'far', miles: 40, costUnit: 'per_session', costCents: 1500, schedule: { kind: 'weekly', days: [1, 5], start: '09:00', end: '10:00', startsOn: '2026-11-01' } }),
    listing({ id: 'unknown', ageMin: 12, ageMax: undefined, schedule: { kind: 'once', date: '2026-11-28', start: '10:00', end: '12:00' }, subjectSplit: [{ subject: 'science', percent: 50 }, { subject: 'pe', percent: 50 }] }),
    listing({ id: 'flex', miles: 10, schedule: { kind: 'flexible', notes: 'By appointment' }, lastConfirmedAt: '2026-11-21T10:00:00Z' }),
  ];
  const ids = (f: Parameters<typeof filterPrograms>[1]) => filterPrograms(list, f).map((p) => p.id);

  it('sorts nearest first, unknown distance last', () => {
    expect(ids({})).toEqual(['near', 'flex', 'far', 'unknown']);
  });
  it('by distance (unknown distances drop out once a radius is set)', () => {
    expect(ids({ maxMiles: 10 })).toEqual(['near', 'flex']);
    expect(ids({ maxMiles: 50 })).toEqual(['near', 'flex', 'far']);
  });
  it('by the kids’ ages (any kid fits)', () => {
    expect(ids({ ages: [13] })).toEqual(['unknown']);
    expect(ids({ ages: [4] })).toEqual([]);
    expect(ids({ ages: [4, 6] })).toEqual(['near', 'flex', 'far']);
    expect(fitsAge({ ageMin: 12 }, 40)).toBe(true);
  });
  it('by subject, free only, and day of the week', () => {
    expect(ids({ subject: 'pe' })).toEqual(['near', 'unknown']);
    expect(ids({ freeOnly: true })).toEqual(['near', 'flex', 'unknown']);
    expect(ids({ day: 3 })).toEqual(['near']);
    expect(ids({ day: 5 })).toEqual(['far']);
    expect(ids({ day: weekdayOf('2026-11-28') })).toEqual(['unknown']);
    expect(programDays({ kind: 'flexible', notes: 'x' })).toEqual([]);
  });

  it('ZIP distance on the device mirrors the server fallback', () => {
    expect(approxZipMiles('80202', '80202')).toBe(0);
    expect(approxZipMiles('80202', '80209')).toBe(20);
    expect(approxZipMiles('80202', '73301')).toBeUndefined();
    expect(approxZipMiles('', '80202')).toBeUndefined();
    expect(milesBand(0)).toBe('within 2 mi');
    expect(milesBand(20)).toBe('within 25 mi');
    expect(milesBand(undefined)).toBeUndefined();
  });

  it('reads the server row, including family entries without a family name', () => {
    const p = publicFromRow({ ...listing(), id: 'x', lister_kind: 'family', organizer_id: null, organizer_name: 'A Freerange family', organizer_kind: 'family', miles: '3.5', schedule: listing().schedule, subject_split: [], cost_unit: 'free', signup_mode: 'none', last_confirmed_at: '2026-11-20T00:00:00Z' });
    expect(p).toMatchObject({ listerKind: 'family', organizerId: '', organizerKind: 'family', miles: 3.5, signupMode: 'none' });
    expect(publicFromRow({ id: 'y', schedule: listing().schedule, stale: true, miles: null }).stale).toBe(true);
  });

  it('a family’s own entry browses like a listing', () => {
    const own: FamilyProgram = { ...emptyProgram(TODAY), id: 'fp1', title: 'Swim', createdAt: '2026-11-01T00:00:00Z', lastConfirmedAt: '2026-11-01T00:00:00Z' };
    expect(asListing(own)).toMatchObject({ id: 'fp1', listerKind: 'family', organizerName: 'Your family', mine: true });
  });
});

describe('freshness', () => {
  it(`listings with no confirmation for ${PROGRAM_STALE_DAYS} days are stale`, () => {
    expect(isStale(`${addDays(TODAY, -PROGRAM_STALE_DAYS)}T12:00:00`, TODAY)).toBe(false);
    expect(isStale(`${addDays(TODAY, -PROGRAM_STALE_DAYS - 1)}T12:00:00`, TODAY)).toBe(true);
    expect(isStale('', TODAY)).toBe(false);
    expect(daysSince('2026-11-20T23:30:00', TODAY)).toBe(1);
  });

  it('"Still happening?" asks about plan programs not confirmed lately, then waits before asking again', () => {
    const p = (lastConfirmedAt: string, stillAskedAt?: string) => ({ id: lastConfirmedAt, lastConfirmedAt, stillAskedAt }) as PlanProgram;
    const old = `${addDays(TODAY, -STILL_HAPPENING_DAYS)}T09:00:00`;
    expect(stillHappeningDue([p(old), p(`${addDays(TODAY, -3)}T09:00:00`)], TODAY).map((x) => x.id)).toEqual([old]);
    expect(stillHappeningDue([p(old, `${addDays(TODAY, -2)}T09:00:00`)], TODAY)).toEqual([]);
    expect(stillHappeningDue([p(old, `${addDays(TODAY, -40)}T09:00:00`)], TODAY)).toHaveLength(1);
  });

  it('says when it was last confirmed', () => {
    expect(confirmedLabel(`${TODAY}T08:00:00`, TODAY)).toBe('Last confirmed today');
    expect(confirmedLabel(`${addDays(TODAY, -5)}T08:00:00`, TODAY)).toBe('Last confirmed 5 days ago');
    expect(confirmedLabel('2026-01-02T12:00:00', TODAY)).toBe('Last confirmed Jan 2, 2026');
  });
});

// ───────────────────────────── Schedules

describe('program schedules in the rhythm', () => {
  const b = (p: Partial<RhythmBlock> = {}): RhythmBlock => ({ id: 'b1', title: 'Soccer', subject: 'pe', childIds: ['k1'], mode: 'solo', start: '13:00', durationMin: 60, days: [3], icon: '⚽', steps: [], ...p });

  it('respect first and last days', () => {
    expect(blockRunsOn(b(), '2026-11-25')).toBe(true);
    expect(blockRunsOn(b({ startsOn: '2026-11-26' }), '2026-11-25')).toBe(false);
    expect(blockRunsOn(b({ endsOn: '2026-11-24' }), '2026-11-25')).toBe(false);
    expect(blockRunsOn(b(), '2026-11-24')).toBe(false);
  });

  it('meet every N weeks, counted from the week of the first day (like the server)', () => {
    const every2 = b({ startsOn: '2026-11-02', everyWeeks: 2 }); // Monday of the week of Nov 1
    expect(blockRunsOn(every2, '2026-11-04')).toBe(true);
    expect(blockRunsOn(every2, '2026-11-11')).toBe(false);
    expect(blockRunsOn(every2, '2026-11-18')).toBe(true);
    const sched: ProgramSchedule = { kind: 'weekly', days: [3], start: '09:00', end: '10:00', startsOn: '2026-11-02', every: 2 };
    expect(programMeetsOn(sched, '2026-11-04')).toBe(true);
    expect(programMeetsOn(sched, '2026-11-11')).toBe(false);
    expect(recentSessions(sched, TODAY, 3)).toEqual(['2026-11-18', '2026-11-04']);
    expect(recentSessions({ kind: 'once', date: '2026-11-20', start: '10:00', end: '11:00' }, TODAY)).toEqual(['2026-11-20']);
  });

  it('a program that meets daily reads "Every day"', () => {
    expect(scheduleLabel({ kind: 'weekly', days: [0, 1, 2, 3, 4, 5, 6], start: '06:00', end: '07:00', startsOn: '2026-11-07' })).toBe('Every day, 6:00 AM–7:00 AM · from Nov 7, 2026');
  });

  it('their sessions carry the program, travel time and split', () => {
    const [t] = tasksForDate([b({ programRef: 'pp1', travelMin: 20, split: [{ subject: 'pe', percent: 100 }] })], '2026-11-25', []);
    expect(t).toMatchObject({ programRef: 'pp1', travelMin: 20, split: [{ subject: 'pe', percent: 100 }], start: '13:00' });
    expect(sessionLine(t)).toBe('⚽ Soccer at 1:00 PM · leave 12:40 PM');
    const [plain] = tasksForDate([b()], '2026-11-25', []);
    expect(plain.programRef).toBeUndefined();
  });
});

// ───────────────────────────── Add to plan

describe('Add to plan', () => {
  const ids = () => {
    let n = 0;
    return { plan: 'pp1', block: 'b1', task: () => `t${++n}` };
  };
  const base = { source: 'listing' as const, travelMin: 20, icon: '⚽', today: TODAY, ids: ids(), now: '2026-11-21T10:00:00Z' };
  const program = (schedule: ProgramSchedule, p: Partial<PublicProgram> = {}) => ({ ...listing({ schedule, ...p }), place: 'City Park', organizerName: 'Coach' });

  it('a weekly program becomes a rhythm block on its days and times, from today', () => {
    const out = planProgram({ ...base, program: program({ kind: 'weekly', days: [5, 3], start: '13:00', end: '14:30', startsOn: '2026-09-01', endsOn: '2027-05-01' }), childIds: ['k1', 'k2'], split: [{ subject: 'science', percent: 50 }, { subject: 'pe', percent: 50 }] });
    expect(out.block).toMatchObject({ id: 'b1', days: [3, 5], start: '13:00', durationMin: 90, startsOn: TODAY, endsOn: '2027-05-01', mode: 'group', programRef: 'pp1', travelMin: 20, subject: 'science', icon: '⚽' });
    expect(out.tasks).toEqual([]);
    expect(out.plan).toMatchObject({ id: 'pp1', programId: 'p1', blockId: 'b1', childIds: ['k1', 'k2'], travelMin: 20, organizerName: 'Coach', place: 'City Park' });
    expect(out.expense).toBeUndefined();
  });

  it('a program that hasn’t started yet starts on its own first day; every-2-weeks stays on its cycle', () => {
    expect(planProgram({ ...base, program: program({ kind: 'weekly', days: [3], start: '13:00', end: '14:00', startsOn: '2026-12-02' }), childIds: ['k1'], split: [] }).block?.startsOn).toBe('2026-12-02');
    // Started the week of Nov 1, every 2 weeks: this week (Nov 15–21) is on the cycle, next isn't.
    expect(firstDay('2026-11-02', TODAY, 2)).toBe(TODAY);
    expect(firstDay('2026-11-09', TODAY, 2)).toBe('2026-11-22');
    expect(firstDay('2026-11-09', TODAY, 1)).toBe(TODAY);
  });

  it('a one-date program becomes one-off sessions for each kid', () => {
    const out = planProgram({ ...base, program: program({ kind: 'once', date: '2026-11-28', start: '10:00', end: '12:00' }), childIds: ['k1', 'k2'], split: [{ subject: 'history', percent: 100 }] });
    expect(out.block).toBeUndefined();
    expect(out.tasks.map((t) => [t.id, t.childId, t.date, t.start, t.durationMin, t.programRef, t.groupKey])).toEqual([
      ['t1', 'k1', '2026-11-28', '10:00', 120, 'pp1', 'pp1|2026-11-28'],
      ['t2', 'k2', '2026-11-28', '10:00', 120, 'pp1', 'pp1|2026-11-28'],
    ]);
  });

  it('a flexible program uses the days and time the family picks', () => {
    const flex = program({ kind: 'flexible', notes: 'By appointment' });
    expect(addToPlanProblems({ childIds: ['k1'], schedule: flex.schedule, split: [] })).toEqual(['the days you’ll go', 'a start time']);
    const out = planProgram({ ...base, program: flex, childIds: ['k1'], when: { days: [2], start: '15:00', durationMin: 45 }, split: [] });
    expect(out.block).toMatchObject({ days: [2], start: '15:00', durationMin: 45, startsOn: TODAY, mode: 'solo', subject: 'other' });
    expect(addToPlanProblems({ childIds: [], schedule: flex.schedule, split: [{ subject: 'pe', percent: 40 }], when: { days: [2], start: '15:00', durationMin: 45 } })).toEqual(['at least one kid', 'subject percents that add up to 100 (now 40)']);
  });

  it('the cost goes to Expenses, flagged ESA-eligible when paid with ESA funds', () => {
    const paid = program({ kind: 'weekly', days: [3], start: '13:00', end: '14:00', startsOn: TODAY }, { costUnit: 'per_month', costCents: 4500 });
    expect(listedPrice(paid)).toBe(45);
    const out = planProgram({ ...base, program: paid, childIds: ['k1'], split: [], expense: { amount: 45, fundingSource: 'esa', esaEligible: true } });
    expect(out.expense).toMatchObject({ id: 'x-pp-pp1', programRef: 'pp1', amount: 45, category: 'classes', fundingSource: 'esa', approvedVendor: true, childId: 'k1', vendor: 'Coach' });
    expect(out.expense?.description).toBe('Soccer ($45 per month)');
    expect(planProgram({ ...base, program: paid, childIds: ['k1'], split: [], expense: { amount: 0, fundingSource: 'out_of_pocket', esaEligible: false } }).expense).toBeUndefined();
  });
});

// ───────────────────────────── Attendance → hours

const session = (p: Partial<Task> = {}): Task => ({
  id: 's1', blockId: 'b1', childId: 'k1', date: '2026-11-18', title: 'Nature club', subject: 'science', mode: 'solo', start: '09:30', durationMin: 90, icon: '🌲', steps: [], status: 'todo',
  programRef: 'pp1', split: [{ subject: 'science', percent: 50 }, { subject: 'pe', percent: 50 }], ...p,
});
const NOW = 10 * 60; // 10:00 AM

describe('attendance prompts', () => {
  it('ask about program sessions that are over and nobody confirmed', () => {
    const tasks = [
      session({ id: 'past' }),
      session({ id: 'today-over', date: TODAY, start: '08:00', durationMin: 60 }),
      session({ id: 'today-later', date: TODAY, start: '13:00' }),
      session({ id: 'done', attendance: { attended: true, source: 'family_confirmed', at: 'x' } }),
      session({ id: 'too-old', date: addDays(TODAY, -ATTENDANCE_PROMPT_DAYS - 1) }),
      session({ id: 'not-a-program', programRef: undefined }),
      session({ id: 'skipped', status: 'skipped' }),
    ];
    expect(attendancePrompts(tasks, TODAY, NOW).map((t) => t.id)).toEqual(['today-over', 'past']);
    expect(attendancePrompts(tasks, TODAY, NOW, 'k2')).toEqual([]);
    expect(sessionOver(session({ date: TODAY, start: '09:00', durationMin: 60 }), TODAY, 10 * 60)).toBe(true);
    expect(sessionOver(session({ date: TODAY, start: '09:00', durationMin: 61 }), TODAY, 10 * 60)).toBe(false);
  });

  it('kids who went together get one question', () => {
    const g = groupPrompts([session({ id: 'a' }), session({ id: 'b', childId: 'k2' }), session({ id: 'c', date: '2026-11-11' })]);
    expect(g.map((x) => x.tasks.map((t) => t.id))).toEqual([['a', 'b'], ['c']]);
  });
});

describe('hours from confirmed attendance only', () => {
  it('a calendar session alone never logs hours, even if marked done', () => {
    const s = summarizeHours([session({ status: 'done' }), session({ id: 'x', status: 'todo' })], []);
    expect(s.totalMin).toBe(0);
    expect(s.daysAttended).toBe(0);
  });

  it('the family confirming logs the time split by subject, noted family_confirmed', () => {
    const { tasks, logs } = confirmSession([session()], [], 's1', true, '2026-11-18T12:00:00Z');
    expect(tasks[0]).toMatchObject({ status: 'done', attendance: { attended: true, source: 'family_confirmed' } });
    expect(logs).toEqual([
      { id: 'l-fam-s1-science', childId: 'k1', date: '2026-11-18', subject: 'science', minutes: 45, note: 'Nature club (family confirmed)', source: 'family_confirmed', programRef: 'pp1', sessionKey: sessionKey('pp1', '2026-11-18', 'k1') },
      { id: 'l-fam-s1-pe', childId: 'k1', date: '2026-11-18', subject: 'pe', minutes: 45, note: 'Nature club (family confirmed)', source: 'family_confirmed', programRef: 'pp1', sessionKey: sessionKey('pp1', '2026-11-18', 'k1') },
    ]);
    const s = summarizeHours(tasks, logs);
    expect(s.totalMin).toBe(90);
    expect(s.bySubject).toEqual({ science: 45, pe: 45 });
    expect(hoursBySource(logs)).toEqual({ manual: 0, family_confirmed: 90, organizer_confirmed: 0 });
    expect(programHoursNote(hoursBySource(logs))).toBe('Programs: 1.5 h family confirmed');
  });

  it('confirming again is harmless; saying "missed it" takes the hours back out', () => {
    const once = confirmSession([session()], [], 's1', true);
    const twice = confirmSession(once.tasks, once.logs, 's1', true);
    expect(twice.logs).toHaveLength(2);
    const missed = confirmSession(twice.tasks, twice.logs, 's1', false);
    expect(missed.logs).toEqual([]);
    expect(missed.tasks[0]).toMatchObject({ status: 'skipped', attendance: { attended: false } });
    // Not a program session: nothing happens.
    const plain = session({ programRef: undefined });
    expect(confirmSession([plain], [], 's1', true).logs).toEqual([]);
  });

  it('without a split, the time counts toward the session’s own subject', () => {
    expect(confirmSession([session({ split: undefined, subject: 'pe' })], [], 's1', true).logs.map((l) => [l.subject, l.minutes])).toEqual([['pe', 90]]);
  });

  const row = (p: Partial<AttendanceRow> = {}): AttendanceRow => ({
    id: 'a1', programId: 'srv1', signupId: 'su1', childRef: 'k1', sessionDate: '2026-11-18', present: true, minutes: 90, title: 'Nature club',
    hours: [{ subject: 'science', minutes: 45 }, { subject: 'pe', minutes: 45 }], ...p,
  });
  const refFor = () => 'pp1';

  it('organizer-confirmed attendance becomes hours (noted organizer_confirmed) and replaces the family’s for the same session', () => {
    const fam = confirmSession([session()], [{ id: 'manual', childId: 'k1', date: '2026-11-01', subject: 'art', minutes: 30 }], 's1', true);
    const merged = mergeOrganizerAttendance([row()], fam.tasks, fam.logs, refFor, ['k1']);
    expect(merged.changed).toBe(true);
    expect(merged.logs.filter((l) => l.source === 'family_confirmed')).toEqual([]);
    expect(merged.logs.filter((l) => l.source === 'organizer_confirmed').map((l) => [l.id, l.subject, l.minutes])).toEqual([['l-org-a1-science', 'science', 45], ['l-org-a1-pe', 'pe', 45]]);
    expect(merged.logs.find((l) => l.id === 'manual')).toBeTruthy();
    expect(merged.tasks[0].attendance).toMatchObject({ attended: true, source: 'organizer_confirmed' });
    expect(summarizeHours(merged.tasks, merged.logs).totalMin).toBe(120);
    expect(hoursBySource(merged.logs)).toEqual({ manual: 30, family_confirmed: 0, organizer_confirmed: 90 });
    // Running it again changes nothing.
    expect(mergeOrganizerAttendance([row()], merged.tasks, merged.logs, refFor, ['k1']).changed).toBe(false);
    // And the family can't add its own on top any more.
    expect(confirmSession(merged.tasks, merged.logs, 's1', true).logs).toBe(merged.logs);
  });

  it('the organizer marking a kid absent removes those hours', () => {
    const present = mergeOrganizerAttendance([row()], [session()], [], refFor, ['k1']);
    const absent = mergeOrganizerAttendance([row({ present: false, minutes: 0, hours: [] })], present.tasks, present.logs, refFor, ['k1']);
    expect(absent.logs).toEqual([]);
    expect(absent.tasks[0]).toMatchObject({ status: 'skipped', attendance: { attended: false, source: 'organizer_confirmed' } });
  });

  it('rows for a sign-up not in the plan still count; other families’ kids never do', () => {
    const out = mergeOrganizerAttendance([row(), row({ id: 'a2', childRef: 'someone-else' })], [], [], () => undefined, ['k1']);
    expect(out.logs.map((l) => [l.programRef, l.childId])).toEqual([['listing:srv1', 'k1'], ['listing:srv1', 'k1']]);
  });
});

describe('records and the radar note where program hours came from', () => {
  const fam = { familyName: 'F', parentName: 'P', parentPin: '1234', stateCode: 'MO', zip: '63101', values: [], interests: [], schoolYearStart: '2026-08-01', schoolYearEnd: '2027-06-01', schoolDays: [1, 2, 3, 4, 5] as (0 | 1 | 2 | 3 | 4 | 5 | 6)[], createdAt: '2026-08-01T00:00:00Z' };
  const logs: HoursLog[] = [
    { id: '1', childId: 'k1', date: '2026-11-18', subject: 'pe', minutes: 60, source: 'organizer_confirmed' },
    { id: '2', childId: 'k1', date: '2026-11-11', subject: 'science', minutes: 30, source: 'family_confirmed' },
    { id: '3', childId: 'k1', date: '2026-11-10', subject: 'math', minutes: 60 },
  ];
  it('in the hours item of the compliance radar', () => {
    const r = complianceStatus({ family: fam, tasks: [], logs, children: [{ id: 'k1', name: 'K', birthdate: '2016-01-01', grade: '', avatar: '', color: '', learningDifferences: [], passions: [], soloToleranceMin: 10, sparks: 0 }], evidence: [], noi: { schoolYear: '', parentName: '', address: '', district: '', superintendent: '', signature: '', checklist: {} }, curricula: [], blocks: [] }, TODAY);
    const hours = r.items.find((i) => i.label.startsWith('Hours:'))!;
    expect(hours.detail).toMatch(/Programs: 1 h organizer confirmed, 0.5 h family confirmed/);
    expect(r.perChild[0].summary.totalMin).toBe(150);
  });
  it('no program hours, no note', () => {
    expect(programHoursNote(hoursBySource([logs[2]]))).toBe('');
  });
});

describe('notifications for shared programs', () => {
  it('a moderator hiding a family’s shared program tells the family', () => {
    const n = moderationNotice({ id: 'm1', targetKind: 'program', targetId: 'p', action: 'auto_hidden', title: 'Swim club', at: '2026-11-20T00:00:00Z' });
    expect(n.title).toMatch(/^The program you shared, “Swim club” is hidden for review/);
    expect(n.link).toEqual({ to: 'resources' });
  });
});
