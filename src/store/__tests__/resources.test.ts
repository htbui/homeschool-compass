// The Resources tab through the store: Add to plan → the kid's day shows the session →
// confirming attendance logs split hours; organizer rows; reminders; saves; taking a program
// out of the plan keeps confirmed hours. Also the workspace sync carries the new lists.
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { addDays, todayKey, weekdayOf } from '@/lib/dates';
import { summarizeHours } from '@/lib/hours';
import { emptyProgram } from '@/lib/programs';
import { planProgram } from '@/lib/resources/plan';
import type { Child, FamilyProfile, Weekday } from '@/lib/types';
import { useStore } from '@/store/useStore';

vi.mock('@react-native-async-storage/async-storage', () => {
  const mem = new Map<string, string>();
  return { default: { getItem: async (k: string) => mem.get(k) ?? null, setItem: async (k: string, v: string) => void mem.set(k, v), removeItem: async (k: string) => void mem.delete(k) } };
});
vi.mock('@supabase/supabase-js', () => ({ createClient: () => null }));

const today = todayKey();
const yesterday = addDays(today, -1);
const family: FamilyProfile = {
  familyName: 'Test Crew', parentName: 'Pat Test', parentPin: '4321', stateCode: 'CO', zip: '80202', values: [], interests: [],
  schoolYearStart: addDays(today, -60), schoolYearEnd: addDays(today, 200), schoolDays: [1, 2, 3, 4, 5], createdAt: `${addDays(today, -30)}T09:00:00.000Z`,
};
const kid = (id: string): Child => ({ id, name: id, birthdate: '2018-04-01', grade: '', avatar: '🦊', color: '#000', learningDifferences: [], passions: [], soloToleranceMin: 20, sparks: 0 });
const S = () => useStore.getState();

const weekly = (days: Weekday[], startsOn = addDays(today, -30)) => ({
  ...emptyProgram(today), id: 'srv-1', title: 'Soccer', organizerName: 'Coach', place: 'City Park', lastConfirmedAt: new Date().toISOString(),
  schedule: { kind: 'weekly' as const, days, start: '13:00', end: '14:00', startsOn, every: 1 as const },
});

beforeEach(() => {
  S().resetAll();
  S().completeOnboarding({ family, children: [kid('ada'), kid('ben')] });
});

describe('Add to plan → kid’s day → attendance → hours', () => {
  const add = (days: Weekday[] = [0, 1, 2, 3, 4, 5, 6]) => {
    let n = 0;
    const planned = planProgram({
      program: weekly(days), source: 'listing', childIds: ['ada'], travelMin: 20, icon: '⚽', today,
      split: [{ subject: 'science', percent: 50 }, { subject: 'pe', percent: 50 }],
      expense: { amount: 15, fundingSource: 'esa', esaEligible: true }, ids: { plan: 'pp1', block: 'b-pp1', task: () => `t${++n}` },
    });
    S().addProgramToPlan(planned);
    return planned;
  };

  it('adds the block, the plan link and the expense once', () => {
    const p = add();
    S().addProgramToPlan(p);
    expect(S().planPrograms.map((x) => x.id)).toEqual(['pp1']);
    expect(S().blocks.filter((b) => b.programRef === 'pp1')).toHaveLength(1);
    expect(S().expenses.filter((e) => e.id === 'x-pp-pp1')).toHaveLength(1);
    expect(S().expenses[0]).toMatchObject({ fundingSource: 'esa', approvedVendor: true, amount: 15 });
  });

  it('the kid’s day shows the session with when to leave, and no hours until someone confirms', () => {
    add();
    S().ensureTasks(today);
    const t = S().tasks.find((x) => x.programRef === 'pp1' && x.date === today)!;
    expect(t).toMatchObject({ childId: 'ada', start: '13:00', travelMin: 20, icon: '⚽', title: 'Soccer' });
    // Marking the calendar entry done (e.g. from the task sheet) never logs hours.
    S().completeTask(t.id);
    expect(summarizeHours(S().tasks, S().hoursLogs).totalMin).toBe(0);
  });

  it('sessions from before the family added it never appear; recent ones fill in for the question', () => {
    add();
    S().ensureProgramSessions(addDays(today, -7), today);
    expect(S().tasks.filter((t) => t.programRef === 'pp1').map((t) => t.date)).toEqual([today]);
    // Only program blocks are filled in for past days (the rest of the rhythm isn't).
    S().upsertBlock({ id: 'math', title: 'Math', subject: 'math', childIds: ['ada'], mode: 'solo', start: '09:00', durationMin: 30, days: [0, 1, 2, 3, 4, 5, 6], icon: '🧮', steps: [] });
    S().ensureProgramSessions(addDays(today, -3), today);
    expect(S().tasks.some((t) => t.blockId === 'math')).toBe(false);
  });

  it('confirming logs hours split by subject with the source; organizer rows take over', () => {
    add();
    S().ensureTasks(today);
    const t = S().tasks.find((x) => x.programRef === 'pp1')!;
    S().confirmAttendance(t.id, true);
    expect(S().hoursLogs.map((l) => [l.subject, l.minutes, l.source])).toEqual([['science', 30], ['pe', 30]].map(([s, m]) => [s, m, 'family_confirmed']));
    S().updatePlanProgram('pp1', { signupId: 'su1' });
    const changed = S().applyOrganizerAttendance([{ id: 'a1', programId: 'srv-1', signupId: 'su1', childRef: 'ada', sessionDate: today, present: true, minutes: 60, hours: [{ subject: 'pe', minutes: 60 }] }]);
    expect(changed).toBe(true);
    expect(S().hoursLogs.map((l) => [l.subject, l.minutes, l.source])).toEqual([['pe', 60, 'organizer_confirmed']]);
    expect(S().applyOrganizerAttendance([{ id: 'a1', programId: 'srv-1', signupId: 'su1', childRef: 'ada', sessionDate: today, present: true, minutes: 60, hours: [{ subject: 'pe', minutes: 60 }] }])).toBe(false);
  });

  it('a new split reaches sessions not confirmed yet; removing the program keeps confirmed hours', () => {
    add();
    S().ensureTasks(today);
    S().updatePlanProgram('pp1', { split: [{ subject: 'pe', percent: 100 }], travelMin: 10 });
    expect(S().blocks.find((b) => b.programRef === 'pp1')).toMatchObject({ split: [{ subject: 'pe', percent: 100 }], travelMin: 10 });
    const t = S().tasks.find((x) => x.programRef === 'pp1')!;
    expect(t.split).toEqual([{ subject: 'pe', percent: 100 }]);
    S().confirmAttendance(t.id, true);
    S().removePlanProgram('pp1');
    expect(S().planPrograms).toEqual([]);
    expect(S().blocks.some((b) => b.programRef === 'pp1')).toBe(false);
    expect(S().hoursLogs.map((l) => [l.subject, l.minutes])).toEqual([['pe', 60]]);
    expect(S().tasks.some((x) => x.id === t.id)).toBe(true);
  });

  it('a weekly block only runs on its own days', () => {
    const other = ((weekdayOf(today) + 1) % 7) as Weekday;
    add([other]);
    S().ensureTasks(today);
    expect(S().tasks.some((t) => t.programRef === 'pp1')).toBe(false);
    S().ensureTasks(addDays(today, 1));
    expect(S().tasks.filter((t) => t.programRef === 'pp1').map((t) => t.date)).toEqual([addDays(today, 1)]);
  });
});

describe('saves, reminders and the family’s own entries', () => {
  it('toggles saves', () => {
    expect(S().toggleSaved('curated:co-esa')).toBe(true);
    expect(S().savedResources).toEqual(['curated:co-esa']);
    expect(S().toggleSaved('curated:co-esa')).toBe(false);
    S().setSaved(['program:1', 'program:1', 'mine:2']);
    expect(S().savedResources).toEqual(['program:1', 'mine:2']);
  });

  it('one reminder per entry; past ones are dropped when a new one is set', () => {
    const r = { id: 'r1', resourceId: 'x', title: 'X', label: 'Apply', on: addDays(today, 30), remindOn: addDays(today, 16), what: 'date' as const, createdAt: '' };
    S().setReminder(r);
    S().setReminder({ ...r, id: 'r2' });
    expect(S().resourceReminders.map((x) => x.id)).toEqual(['r2']);
    useStore.setState({ resourceReminders: [...S().resourceReminders, { ...r, id: 'old', resourceId: 'y', on: yesterday }] });
    S().setReminder({ ...r, id: 'r3', resourceId: 'z' });
    expect(S().resourceReminders.map((x) => x.id)).toEqual(['r2', 'r3']);
    S().removeReminder('x');
    expect(S().resourceReminders.map((x) => x.id)).toEqual(['r3']);
  });

  it('own entries are kept and removed with their saves', () => {
    S().upsertFamilyProgram({ ...emptyProgram(today), id: 'fp1', title: 'Swim', createdAt: '', lastConfirmedAt: '' });
    S().toggleSaved('mine:fp1');
    S().removeFamilyProgram('fp1');
    expect(S().familyPrograms).toEqual([]);
    expect(S().savedResources).toEqual([]);
  });

  it('backups keep the Resources lists', () => {
    S().toggleSaved('curated:a');
    S().upsertFamilyProgram({ ...emptyProgram(today), id: 'fp1', title: 'Swim', createdAt: '', lastConfirmedAt: '' });
    const json = S().exportData();
    S().resetAll();
    S().importData(json);
    expect(S().familyPrograms.map((p) => p.id)).toEqual(['fp1']);
    expect(S().savedResources).toEqual(['curated:a']);
    expect(() => S().importData(JSON.stringify({ app: 'freerange', data: { planPrograms: 'nope' } }))).toThrow();
  });
});
