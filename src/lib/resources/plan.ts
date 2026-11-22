import { addDays, diffDays, fromMinutes, toMinutes, weekdayOf } from '../dates';
import { costLabel, type ProgramDraft, type ProgramSchedule } from '../programs';
import { SUBJECTS } from '../subjects';
import type { ClockTime, DateKey, Expense, FundingSource, ID, RhythmBlock, Task, Weekday } from '../types';

import type { PlanProgram } from './programsView';
import { primarySubject } from './split';

/**
 * "Add to plan": a program becomes a recurring rhythm block on its days and times (or a
 * one-off session), for the kids the family picks, with travel time and the family's own
 * subject split, and (optionally) its cost in Expenses. Its sessions show in the kids' days
 * but only count toward hours once attendance is confirmed (see attendance.ts).
 */

export interface AddToPlan {
  /** The program, as listed (or the family's own entry). */
  program: Pick<ProgramDraft, 'title' | 'schedule' | 'costCents' | 'costUnit' | 'costNotes'> & { id: string; organizerName?: string; place: string; lastConfirmedAt: string };
  source: PlanProgram['source'];
  childIds: ID[];
  /** Flexible programs ("by appointment"): the family picks the days and time. */
  when?: { days: Weekday[]; start: ClockTime; durationMin: number };
  travelMin: number;
  split: PlanProgram['split'];
  icon: string;
  /** Add the listed price to Expenses, paid with these funds. */
  expense?: { amount: number; fundingSource: FundingSource; esaEligible: boolean };
  signupId?: string;
  today: DateKey;
  ids: { plan: ID; block: ID; task: () => ID };
  now?: string;
}

export interface PlannedProgram {
  plan: PlanProgram;
  block?: RhythmBlock;
  /** One-off sessions (a program that meets once). */
  tasks: Task[];
  expense?: Expense;
}

const minutesBetween = (a: ClockTime, b: ClockTime) => Math.max(5, toMinutes(b) - toMinutes(a));
const weekOf = (d: DateKey) => addDays(d, -weekdayOf(d));

/**
 * The block's first day: the program's first day, or today if it already started (sessions
 * before the family added it never show up or ask for attendance). For every-N-weeks
 * programs the day stays on the program's cycle (weeks counted from its first week).
 */
export function firstDay(startsOn: DateKey, today: DateKey, every: number): DateKey {
  if (startsOn > today) return startsOn;
  if (every <= 1) return today;
  const off = Math.round(diffDays(weekOf(startsOn), weekOf(today)) / 7) % every;
  return off === 0 ? today : addDays(weekOf(today), (every - off) * 7);
}

/** What problems stop "Add to plan", worded for "Still needed:". */
export function addToPlanProblems(a: Pick<AddToPlan, 'childIds' | 'when' | 'split'> & { schedule: ProgramSchedule }): string[] {
  const total = a.split.reduce((n, s) => n + s.percent, 0);
  return [
    !a.childIds.length && 'at least one kid',
    a.schedule.kind === 'flexible' && !a.when?.days.length && 'the days you’ll go',
    a.schedule.kind === 'flexible' && !a.when?.start && 'a start time',
    a.split.length > 0 && total !== 100 && `subject percents that add up to 100 (now ${total})`,
  ].filter((x): x is string => !!x);
}

export function planProgram(a: AddToPlan): PlannedProgram {
  const s = a.program.schedule;
  const subject = primarySubject(a.split, 'other');
  const mode = a.childIds.length > 1 ? 'group' : 'solo';
  const now = a.now ?? new Date().toISOString();
  const plan: PlanProgram = {
    id: a.ids.plan,
    source: a.source,
    programId: a.program.id,
    title: a.program.title,
    icon: a.icon,
    childIds: a.childIds,
    schedule: s,
    place: a.program.place,
    organizerName: a.program.organizerName,
    split: a.split,
    travelMin: a.travelMin,
    signupId: a.signupId,
    addedAt: now,
    lastConfirmedAt: a.program.lastConfirmedAt,
  };
  const common = { title: a.program.title, subject, mode, icon: a.icon, programRef: plan.id, travelMin: a.travelMin || undefined, split: a.split.length ? a.split : undefined } as const;
  let block: RhythmBlock | undefined;
  const tasks: Task[] = [];
  if (s.kind === 'once') {
    const groupKey = a.childIds.length > 1 ? `${plan.id}|${s.date}` : undefined;
    for (const childId of a.childIds)
      tasks.push({ ...common, id: a.ids.task(), groupKey, childId, date: s.date, start: s.start, durationMin: minutesBetween(s.start, s.end), steps: [], status: 'todo' });
  } else {
    const weekly = s.kind === 'weekly';
    block = {
      ...common,
      id: a.ids.block,
      childIds: a.childIds,
      start: weekly ? s.start : a.when!.start,
      durationMin: weekly ? minutesBetween(s.start, s.end) : a.when!.durationMin,
      days: weekly ? [...s.days].sort() : [...a.when!.days].sort(),
      steps: [],
      startsOn: weekly ? firstDay(s.startsOn, a.today, s.every ?? 1) : a.today,
      endsOn: weekly ? s.endsOn : undefined,
      everyWeeks: weekly && s.every && s.every > 1 ? s.every : undefined,
    };
    plan.blockId = block.id;
  }
  const expense: Expense | undefined =
    a.expense && a.expense.amount > 0
      ? {
          id: `x-pp-${plan.id}`,
          programRef: plan.id,
          date: a.today,
          vendor: a.program.organizerName || a.program.title,
          description: `${a.program.title} (${costLabel(a.program)})`,
          amount: Math.round(a.expense.amount * 100) / 100,
          category: 'classes',
          fundingSource: a.expense.fundingSource,
          approvedVendor: a.expense.esaEligible,
          childId: a.childIds.length === 1 ? a.childIds[0] : undefined,
        }
      : undefined;
  return { plan, block, tasks, expense };
}

/** The icon a program starts with: its main subject's. */
export const defaultIcon = (split: PlanProgram['split']) => SUBJECTS[primarySubject(split, 'other')].icon;

/** Icons to pick from for a program block. */
export const PROGRAM_ICONS = ['⚽', '🏀', '🏊', '🤸', '🎨', '🎵', '🎭', '🔬', '🌲', '🐴', '🧩', '📚', '♟️', '⭐'];

/** The listed price as a dollar amount for Expenses (0 when free). */
export const listedPrice = (p: Pick<ProgramDraft, 'costCents' | 'costUnit'>) => (p.costUnit === 'free' ? 0 : p.costCents / 100);

/** "1:00 PM" start for a flexible program the family hasn't picked a time for. */
export const DEFAULT_FLEX = { start: '13:00', durationMin: 60 };

export const endClock = (start: ClockTime, durationMin: number) => fromMinutes(toMinutes(start) + durationMin);
