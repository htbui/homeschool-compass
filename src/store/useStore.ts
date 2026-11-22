import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { doneFor, setDoneFor, setVersionPick, withLessons } from '@/lib/curriculum';
import { addDays as addDaysKey, fromMinutes, schoolYearLabel, todayKey, localDateKey } from '@/lib/dates';
import type { SentGift } from '@/lib/gifts';
import { uid } from '@/lib/id';
import { applyPlanUpdate } from '@/lib/planUpdate';
import { canStartEarly } from '@/lib/kidRules';
import { autoStagger, gentleBump, tasksForDate } from '@/lib/schedule';
import { minutesSpent, pauseTimer, startTimer, switchMode, type TimerMode } from '@/lib/timer';
import type {
  Child,
  CommunityEvent,
  CoOp,
  Curriculum,
  DateKey,
  Evidence,
  Expense,
  FamilyProfile,
  HelpRequest,
  HoursLog,
  ID,
  LessonMaterial,
  MoodCheckIn,
  NoiDraft,
  RhythmBlock,
  Task,
} from '@/lib/types';
import { purchaseExpenseId } from '@/lib/types';
import { planFromListing, type Listing, type PackageContent, type PlanOptions, type Purchase, type Review } from '@/lib/market';
import type { VersionPick } from '@/lib/package';
import { confirmSession, mergeOrganizerAttendance, type AttendanceRow } from '@/lib/resources/attendance';
import { liveReminders, type ResourceReminder } from '@/lib/resources/curated';
import type { PlannedProgram } from '@/lib/resources/plan';
import type { FamilyProgram, PlanProgram } from '@/lib/resources/programsView';

import { seedCommunity } from './seed';

export type AppMode = { kind: 'parent' } | { kind: 'kid'; childId: ID };

interface Data {
  family?: FamilyProfile;
  children: Child[];
  blocks: RhythmBlock[];
  tasks: Task[];
  help: HelpRequest[];
  moods: MoodCheckIn[];
  evidence: Evidence[];
  hoursLogs: HoursLog[];
  curricula: Curriculum[];
  expenses: Expense[];
  esaAnnualAward: number;
  noi: NoiDraft;
  coops: CoOp[];
  events: CommunityEvent[];
  /** Marketplace: what this family bought, listed, and reviewed. */
  purchases: Purchase[];
  myListings: Listing[];
  myReviews: Review[];
  helpfulVotes: ID[];
  /** Gifts sent without an account (kept on this device; with one, the server keeps them). */
  localGifts: SentGift[];
  /** When a parent read the meetup safety tips (shown before the first meetup). */
  meetupTipsSeenAt?: string;
  /** When the parent hid the Marketplace's "showing free & open curricula" note. */
  marketNoticeHiddenAt?: string;
  /** Creators whose storefronts this family follows (mirrors the account's when signed in). */
  followedCreators: ID[];
  /** Resources: saved entries ("curated:<id>", "program:<id>", "mine:<id>"); the account's bookmarks when signed in. */
  savedResources: string[];
  /** Resources: "Remind me" before application windows and deadlines. */
  resourceReminders: ResourceReminder[];
  /** Resources: programs the family added itself (private unless shared). */
  familyPrograms: FamilyProgram[];
  /** Resources: programs in the plan (their blocks and sessions point here). */
  planPrograms: PlanProgram[];
  mode: AppMode;
}

interface Actions {
  completeOnboarding: (p: { family: FamilyProfile; children: Child[]; blocks?: RhythmBlock[]; curricula?: Curriculum[]; tasks?: Task[] }) => void;
  updateFamily: (patch: Partial<FamilyProfile>) => void;
  upsertChild: (c: Child) => void;
  removeChild: (id: ID) => void;

  upsertBlock: (b: RhythmBlock) => void;
  removeBlock: (id: ID) => void;

  ensureTasks: (date: DateKey) => void;
  /** Program sessions (only) for recent days, so the parent can confirm ones nobody opened the app for. */
  ensureProgramSessions: (from: DateKey, to: DateKey) => void;
  addTask: (t: Omit<Task, 'id' | 'status' | 'steps'> & { steps?: string[] }) => void;
  updateTask: (id: ID, patch: Partial<Task>) => void;
  removeTask: (id: ID) => void;
  toggleStep: (taskId: ID, stepId: ID) => void;
  startTask: (id: ID) => void;
  completeTask: (id: ID, p?: { minutesSpent?: number; selfAssessment?: 1 | 2 | 3; reflection?: string }) => void;
  reopenTask: (id: ID) => void;
  /** A kid working ahead: move an upcoming task to today so its time counts today. */
  startEarly: (id: ID) => void;
  /** The mission's focus timer (kept on the task, so it runs while the kid is elsewhere). */
  startTaskTimer: (id: ID) => void;
  pauseTaskTimer: (id: ID) => void;
  setTimerMode: (id: ID, mode: TimerMode) => void;
  staggerDay: (date: DateKey) => number;
  bumpDay: (date: DateKey, target: DateKey, opts?: { fromTime?: string; childId?: ID }) => number;

  requestHelp: (childId: ID, taskId?: ID, note?: string) => void;
  resolveHelp: (id: ID) => void;
  /** "I figured it out": the kid takes back their open help request. */
  withdrawHelp: (childId: ID) => void;
  setMood: (m: MoodCheckIn) => void;

  addEvidence: (e: Omit<Evidence, 'id'>) => void;
  removeEvidence: (id: ID) => void;
  addHoursLog: (l: Omit<HoursLog, 'id'>) => void;
  removeHoursLog: (id: ID) => void;

  upsertCurriculum: (c: Curriculum) => void;
  addMaterial: (curriculumId: ID, m: LessonMaterial) => void;
  updateMaterial: (curriculumId: ID, id: ID, patch: Partial<LessonMaterial>) => void;
  removeMaterial: (curriculumId: ID, id: ID) => void;
  removeCurriculum: (id: ID) => void;
  /** Nudge one student's lesson count (or every student's, without a childId). */
  adjustLessons: (id: ID, delta: number, childId?: ID) => void;
  /** Move a lesson-by-lesson plan to a newer version, keeping each kid's place. */
  updatePlan: (id: ID, content: PackageContent) => void;
  /** Hide a newer version until the next one (key: release number or Studio save time). */
  skipPlanUpdate: (id: ID, key: string) => void;
  /** Which level/theme of a lesson-by-lesson plan one student uses. */
  setVersion: (id: ID, childId: ID, pick: VersionPick) => void;

  upsertExpense: (e: Expense) => void;
  removeExpense: (id: ID) => void;
  setEsaAward: (n: number) => void;

  updateNoi: (patch: Partial<NoiDraft>) => void;

  toggleCoop: (id: ID) => void;
  addCoop: (c: Omit<CoOp, 'id' | 'joined' | 'members'>) => void;
  toggleEvent: (id: ID, field: 'going' | 'carpool') => void;
  addEvent: (e: Omit<CommunityEvent, 'id' | 'rsvps' | 'going' | 'carpool'>) => void;
  markMeetupTipsSeen: () => void;
  hideMarketNotice: () => void;

  recordPurchase: (p: Purchase) => void;
  /** `content` is the full lesson plan for Studio packages; `extra` adds to the curriculum (e.g. its co-op class). */
  addListingToPlan: (listing: Listing, opts: PlanOptions, purchaseId?: ID, content?: PackageContent, extra?: Partial<Curriculum>) => { curriculum: Curriculum; blocks: RhythmBlock[] };
  upsertLocalGift: (g: SentGift) => void;
  upsertMyListing: (l: Listing) => void;
  removeMyListing: (id: ID) => void;
  upsertMyReview: (r: Review) => void;
  removeMyReview: (id: ID) => void;
  toggleHelpful: (reviewId: ID) => void;
  setFollowing: (creatorId: ID, on: boolean) => void;

  /** Save or unsave a resource (returns whether it's saved now). */
  toggleSaved: (ref: string) => boolean;
  setSaved: (refs: string[]) => void;
  setReminder: (r: ResourceReminder) => void;
  removeReminder: (resourceId: string) => void;
  upsertFamilyProgram: (p: FamilyProgram) => void;
  removeFamilyProgram: (id: ID) => void;
  /** Add a program to the plan: its block or one-off sessions, the link, and the expense. */
  addProgramToPlan: (p: PlannedProgram) => void;
  /** Change the kids' split or travel time; upcoming sessions follow. */
  updatePlanProgram: (id: ID, patch: Partial<Pick<PlanProgram, 'split' | 'travelMin' | 'lastConfirmedAt' | 'stillAskedAt' | 'signupId'>>) => void;
  /** Take a program out of the plan (confirmed hours stay in the records). */
  removePlanProgram: (id: ID) => void;
  /** The family says a kid went to (or missed) a program session. */
  confirmAttendance: (taskId: ID, attended: boolean) => void;
  /** Organizer-confirmed attendance from the server becomes hours (idempotent). */
  applyOrganizerAttendance: (rows: AttendanceRow[]) => boolean;

  setMode: (m: AppMode) => void;
  importData: (json: string) => void;
  exportData: () => string;
  resetAll: () => void;
}

export type Store = Data & Actions & { hydrated: boolean };

const emptyNoi = (): NoiDraft => ({
  schoolYear: schoolYearLabel(),
  parentName: '',
  address: '',
  district: '',
  superintendent: '',
  signature: '',
  checklist: {},
});

const initialData = (): Data => ({
  family: undefined,
  children: [],
  blocks: [],
  tasks: [],
  help: [],
  moods: [],
  evidence: [],
  hoursLogs: [],
  curricula: [],
  expenses: [],
  esaAnnualAward: 0,
  noi: emptyNoi(),
  ...seedCommunity(),
  purchases: [],
  myListings: [],
  myReviews: [],
  helpfulVotes: [],
  localGifts: [],
  followedCreators: [],
  savedResources: [],
  resourceReminders: [],
  familyPrograms: [],
  planPrograms: [],
  mode: { kind: 'parent' },
});

const LIST_KEYS = ['children', 'blocks', 'tasks', 'help', 'moods', 'evidence', 'hoursLogs', 'curricula', 'expenses', 'coops', 'events', 'purchases', 'myListings', 'myReviews', 'helpfulVotes', 'localGifts', 'followedCreators', 'savedResources', 'resourceReminders', 'familyPrograms', 'planPrograms'] as const;

/** A backup's data: lists where the app expects lists, objects where it expects objects (a bad file would break every screen). */
function isBackupData(d: unknown): d is Partial<Data> {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
  const r = d as Record<string, unknown>;
  const isObj = (v: unknown) => v === undefined || (typeof v === 'object' && v !== null && !Array.isArray(v));
  return LIST_KEYS.every((k) => r[k] === undefined || Array.isArray(r[k])) && isObj(r.family) && isObj(r.noi);
}

/** Sparks awarded per completed task, more for a full self-assessment. */
const SPARKS_PER_TASK = 10;

export const useStore = create<Store>()(
  persist(
    (set, get) => ({
      ...initialData(),
      hydrated: false,

      completeOnboarding: ({ family, children, blocks = [], curricula = [], tasks = [] }) =>
        set({ family, children, blocks, curricula, tasks, noi: { ...emptyNoi(), parentName: family.parentName, signature: '' }, mode: { kind: 'parent' } }),
      updateFamily: (patch) => set((s) => ({ family: s.family ? { ...s.family, ...patch } : s.family })),
      upsertChild: (c) => set((s) => ({ children: s.children.some((x) => x.id === c.id) ? s.children.map((x) => (x.id === c.id ? c : x)) : [...s.children, c] })),
      removeChild: (id) =>
        set((s) => ({
          children: s.children.filter((c) => c.id !== id),
          tasks: s.tasks.filter((t) => t.childId !== id),
          blocks: s.blocks.map((b) => ({ ...b, childIds: b.childIds.filter((c) => c !== id) })).filter((b) => b.childIds.length > 0),
          // Their open help request and check-ins go too, or the parent's queue shows a nameless kid forever.
          help: s.help.filter((h) => h.childId !== id),
          moods: s.moods.filter((m) => m.childId !== id),
          curricula: s.curricula.map((c) => {
            if (!c.childIds.includes(id) && !(c.progress && id in c.progress)) return c;
            const { [id]: _gone, ...progress } = c.progress ?? {};
            return { ...c, childIds: c.childIds.filter((k) => k !== id), progress };
          }),
          // Hours logs and portfolio samples are records the state may ask for, so they stay.
        })),

      upsertBlock: (b) =>
        set((s) => {
          const exists = s.blocks.some((x) => x.id === b.id);
          // Re-plan today+future untouched tasks from this block so edits take effect.
          const today = todayKey();
          const tasks = exists ? s.tasks.filter((t) => !(t.blockId === b.id && t.date >= today && t.status === 'todo' && !t.bumpedFrom)) : s.tasks;
          return { blocks: exists ? s.blocks.map((x) => (x.id === b.id ? b : x)) : [...s.blocks, b], tasks };
        }),
      removeBlock: (id) =>
        set((s) => ({
          blocks: s.blocks.filter((b) => b.id !== id),
          tasks: s.tasks.filter((t) => !(t.blockId === id && t.date >= todayKey() && t.status === 'todo')),
        })),

      ensureTasks: (date) => {
        const s = get();
        const fresh = tasksForDate(s.blocks, date, s.tasks.filter((t) => t.date === date || t.bumpedFrom === date));
        const all = fresh.length ? [...s.tasks, ...fresh] : s.tasks;
        // Lesson-by-lesson curricula: show the lesson that's actually next.
        const next = withLessons(all, s.curricula, date);
        if (next !== s.tasks) set({ tasks: next });
      },
      ensureProgramSessions: (from, to) => {
        const s = get();
        const programBlocks = s.blocks.filter((b) => b.programRef);
        if (!programBlocks.length) return;
        const fresh: Task[] = [];
        for (let d = from; d <= to; d = addDaysKey(d, 1)) fresh.push(...tasksForDate(programBlocks, d, s.tasks.filter((t) => t.date === d || t.bumpedFrom === d)));
        if (fresh.length) set({ tasks: [...s.tasks, ...fresh] });
      },
      addTask: ({ steps = [], ...t }) =>
        set((s) => ({ tasks: [...s.tasks, { ...t, id: uid('t'), status: 'todo', steps: steps.map((label) => ({ id: uid('s'), label, done: false })) }] })),
      updateTask: (id, patch) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) })),
      removeTask: (id) => set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) })),
      toggleStep: (taskId, stepId) =>
        set((s) => ({
          tasks: s.tasks.map((t) =>
            t.id === taskId ? { ...t, status: t.status === 'todo' ? 'in_progress' : t.status, steps: t.steps.map((st) => (st.id === stepId ? { ...st, done: !st.done } : st)) } : t,
          ),
        })),
      startTask: (id) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id && t.status === 'todo' ? { ...t, status: 'in_progress' } : t)) })),
      completeTask: (id, p = {}) =>
        set((s) => {
          const task = s.tasks.find((t) => t.id === id);
          if (!task || task.status === 'done') return {};
          const bonus = p.reflection ? 5 : 0;
          // The timer's real time goes in the hours records (not the planned length).
          const spent = p.minutesSpent ?? minutesSpent(task.timer);
          const timer = task.timer ? pauseTimer(task.timer) : undefined;
          const cur = task.curriculumId ? s.curricula.find((c) => c.id === task.curriculumId) : undefined;
          return {
            tasks: s.tasks.map((t) =>
              t.id === id ? { ...t, ...p, minutesSpent: spent, timer, status: 'done', completedAt: new Date().toISOString(), steps: t.steps.map((st) => ({ ...st, done: true })), lessonNo: cur ? Math.min(cur.totalLessons, doneFor(cur, t.childId) + 1) : undefined } : t,
            ),
            children: s.children.map((c) => (c.id === task.childId ? { ...c, sparks: c.sparks + SPARKS_PER_TASK + bonus } : c)),
            curricula: cur ? s.curricula.map((c) => (c.id === cur.id ? setDoneFor(c, task.childId, doneFor(c, task.childId) + 1) : c)) : s.curricula,
            help: s.help.map((h) => (h.taskId === id && !h.resolvedAt ? { ...h, resolvedAt: new Date().toISOString() } : h)),
          };
        }),
      reopenTask: (id) =>
        set((s) => {
          const task = s.tasks.find((t) => t.id === id);
          if (!task || task.status !== 'done') return {};
          return {
            tasks: s.tasks.map((t) => (t.id === id ? { ...t, status: 'in_progress', completedAt: undefined, lessonNo: undefined } : t)),
            children: s.children.map((c) => (c.id === task.childId ? { ...c, sparks: Math.max(0, c.sparks - SPARKS_PER_TASK) } : c)),
            curricula: task.curriculumId ? s.curricula.map((c) => (c.id === task.curriculumId ? setDoneFor(c, task.childId, doneFor(c, task.childId) - 1) : c)) : s.curricula,
          };
        }),
      startEarly: (id) =>
        set((s) => {
          const today = todayKey();
          const task = s.tasks.find((t) => t.id === id);
          // Only solo missions, and only when the parent allows it (1-on-1s and family time stay put).
          if (!task || !canStartEarly(task, today, s.family)) return {};
          const now = new Date();
          const start = fromMinutes(Math.ceil((now.getHours() * 60 + now.getMinutes()) / 5) * 5);
          return {
            tasks: s.tasks.map((t) =>
              t.id === id
                ? {
                    ...t,
                    date: today,
                    start,
                    status: 'in_progress',
                    startedEarlyAt: now.toISOString(),
                    // Remember the planned day so the rhythm doesn't recreate it there.
                    bumpedFrom: t.bumpedFrom ?? t.date,
                    // Done solo ahead of the family, so it's no longer part of the group session.
                    groupKey: t.groupKey ? `${t.groupKey}>early` : undefined,
                  }
                : t,
            ),
          };
        }),
      startTaskTimer: (id) =>
        set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, status: t.status === 'todo' ? 'in_progress' : t.status, timer: startTimer(t.timer) } : t)) })),
      pauseTaskTimer: (id) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id && t.timer ? { ...t, timer: pauseTimer(t.timer) } : t)) })),
      setTimerMode: (id, mode) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, timer: switchMode(mode) } : t)) })),
      staggerDay: (date) => {
        const s = get();
        const day = s.tasks.filter((t) => t.date === date);
        const { tasks, moves } = autoStagger(day);
        const byId = new Map(tasks.map((t) => [t.id, t]));
        set({ tasks: s.tasks.map((t) => byId.get(t.id) ?? t) });
        return moves.length;
      },
      bumpDay: (date, target, opts) => {
        // Make sure the target day's rhythm exists first so bumped work lands after it.
        get().ensureTasks(target);
        const { tasks, moved } = gentleBump(get().tasks, date, target, opts);
        set({ tasks });
        return moved;
      },

      requestHelp: (childId, taskId, note) =>
        set((s) =>
          s.help.some((h) => h.childId === childId && !h.resolvedAt)
            ? {}
            : { help: [...s.help, { id: uid('h'), childId, taskId, note, createdAt: new Date().toISOString() }] },
        ),
      resolveHelp: (id) => set((s) => ({ help: s.help.map((h) => (h.id === id ? { ...h, resolvedAt: new Date().toISOString() } : h)) })),
      withdrawHelp: (childId) =>
        set((s) => ({ help: s.help.map((h) => (h.childId === childId && !h.resolvedAt ? { ...h, resolvedAt: new Date().toISOString(), withdrawn: true } : h)) })),
      setMood: (m) => set((s) => ({ moods: [...s.moods.filter((x) => !(x.childId === m.childId && x.date === m.date)), m] })),

      addEvidence: (e) => set((s) => ({ evidence: [{ ...e, id: uid('ev') }, ...s.evidence] })),
      removeEvidence: (id) => set((s) => ({ evidence: s.evidence.filter((e) => e.id !== id) })),
      addHoursLog: (l) => set((s) => ({ hoursLogs: [{ ...l, id: uid('l') }, ...s.hoursLogs] })),
      removeHoursLog: (id) => set((s) => ({ hoursLogs: s.hoursLogs.filter((l) => l.id !== id) })),

      upsertCurriculum: (c) => set((s) => ({ curricula: s.curricula.some((x) => x.id === c.id) ? s.curricula.map((x) => (x.id === c.id ? c : x)) : [...s.curricula, c] })),
      addMaterial: (cid, m) => set((s) => ({ curricula: s.curricula.map((c) => (c.id === cid ? { ...c, materials: [...(c.materials ?? []), m] } : c)) })),
      updateMaterial: (cid, id, patch) =>
        set((s) => ({ curricula: s.curricula.map((c) => (c.id === cid ? { ...c, materials: c.materials?.map((m) => (m.id === id ? { ...m, ...patch } : m)) } : c)) })),
      removeMaterial: (cid, id) => set((s) => ({ curricula: s.curricula.map((c) => (c.id === cid ? { ...c, materials: c.materials?.filter((m) => m.id !== id) } : c)) })),
      removeCurriculum: (id) => set((s) => ({ curricula: s.curricula.filter((c) => c.id !== id) })),
      updatePlan: (id, content) =>
        set((s) => {
          const cur = s.curricula.find((c) => c.id === id);
          if (!cur || !content.units.length) return {};
          const { curriculum, tasks } = applyPlanUpdate(cur, s.tasks, content);
          return { curricula: s.curricula.map((c) => (c.id === id ? curriculum : c)), tasks: withLessons(tasks, s.curricula.map((c) => (c.id === id ? curriculum : c)), todayKey()) };
        }),
      setVersion: (id, childId, pick) =>
        set((s) => {
          const cur = s.curricula.find((c) => c.id === id);
          if (!cur) return {};
          const { curriculum, tasks } = setVersionPick(cur, s.tasks, childId, pick);
          const curricula = s.curricula.map((c) => (c.id === id ? curriculum : c));
          return { curricula, tasks: withLessons(tasks, curricula, todayKey()) };
        }),
      skipPlanUpdate: (id, key) => set((s) => ({ curricula: s.curricula.map((c) => (c.id === id ? { ...c, skippedUpdate: key } : c)) })),
      adjustLessons: (id, delta, childId) =>
        set((s) => ({
          curricula: s.curricula.map((c) => (c.id === id ? (childId ? [childId] : c.childIds).reduce((k, kid) => setDoneFor(k, kid, doneFor(k, kid) + delta), c) : c)),
        })),

      upsertExpense: (e) => set((s) => ({ expenses: s.expenses.some((x) => x.id === e.id) ? s.expenses.map((x) => (x.id === e.id ? e : x)) : [e, ...s.expenses] })),
      removeExpense: (id) => set((s) => ({ expenses: s.expenses.filter((e) => e.id !== id) })),
      setEsaAward: (n) => set({ esaAnnualAward: n }),

      updateNoi: (patch) => set((s) => ({ noi: { ...s.noi, ...patch } })),

      toggleCoop: (id) => set((s) => ({ coops: s.coops.map((c) => (c.id === id ? { ...c, joined: !c.joined } : c)) })),
      addCoop: (c) => set((s) => ({ coops: [{ ...c, id: uid('co'), joined: true, members: [s.family?.parentName ?? 'You'] }, ...s.coops] })),
      toggleEvent: (id, field) =>
        set((s) => ({
          events: s.events.map((e) => {
            if (e.id !== id) return e;
            const next = { ...e, [field]: !e[field] };
            if (field === 'going') next.rsvps = Math.max(0, e.rsvps + (next.going ? 1 : -1));
            if (field === 'going' && !next.going) next.carpool = false;
            return next;
          }),
        })),
      addEvent: (e) => set((s) => ({ events: [...s.events, { ...e, id: uid('e'), rsvps: 1, going: true, carpool: false }] })),
      markMeetupTipsSeen: () => set({ meetupTipsSeenAt: new Date().toISOString() }),
      hideMarketNotice: () => set({ marketNoticeHiddenAt: new Date().toISOString() }),

      recordPurchase: (p) =>
        set((s) => {
          // Paid purchases land in the expense tracker for ESA / tax records.
          // Keyed on the purchase, so recording it again (here or on another device) never adds a second one.
          const id = purchaseExpenseId(p.id);
          const have = s.expenses.some((x) => x.id === id || x.purchaseId === p.id);
          const expense: Expense | undefined =
            p.price > 0 && !have
              ? { id, purchaseId: p.id, date: localDateKey(p.purchasedAt), vendor: p.seller, description: p.title, amount: p.price, category: 'curriculum', fundingSource: p.fundingSource, approvedVendor: p.esaEligible }
              : undefined;
          return { purchases: [p, ...s.purchases.filter((x) => x.id !== p.id)], expenses: expense ? [expense, ...s.expenses] : s.expenses };
        }),
      addListingToPlan: (listing, opts, purchaseId, content, extra) => {
        const planned = planFromListing(listing, opts, content);
        const curriculum = extra ? { ...planned.curriculum, ...extra } : planned.curriculum;
        const blocks = planned.blocks;
        set((s) => ({
          curricula: [...s.curricula, curriculum],
          blocks: [...s.blocks, ...blocks],
          purchases: s.purchases.map((p) => (p.id === purchaseId || (!purchaseId && p.listingId === listing.id) ? { ...p, curriculumId: curriculum.id } : p)),
        }));
        return { curriculum, blocks };
      },
      upsertLocalGift: (g) => set((s) => ({ localGifts: [g, ...s.localGifts.filter((x) => x.id !== g.id)] })),
      upsertMyListing: (l) => set((s) => ({ myListings: [{ ...l, mine: true }, ...s.myListings.filter((x) => x.id !== l.id)] })),
      removeMyListing: (id) => set((s) => ({ myListings: s.myListings.filter((x) => x.id !== id) })),
      upsertMyReview: (r) => set((s) => ({ myReviews: [{ ...r, mine: true }, ...s.myReviews.filter((x) => x.id !== r.id && x.listingId !== r.listingId)] })),
      removeMyReview: (id) => set((s) => ({ myReviews: s.myReviews.filter((x) => x.id !== id) })),
      toggleHelpful: (reviewId) => set((s) => ({ helpfulVotes: s.helpfulVotes.includes(reviewId) ? s.helpfulVotes.filter((x) => x !== reviewId) : [...s.helpfulVotes, reviewId] })),
      setFollowing: (creatorId, on) => set((s) => ({ followedCreators: [...(s.followedCreators ?? []).filter((x) => x !== creatorId), ...(on ? [creatorId] : [])] })),

      toggleSaved: (ref) => {
        const on = !get().savedResources.includes(ref);
        set((s) => ({ savedResources: on ? [...s.savedResources, ref] : s.savedResources.filter((x) => x !== ref) }));
        return on;
      },
      setSaved: (refs) => set({ savedResources: [...new Set(refs)] }),
      setReminder: (r) => set((s) => ({ resourceReminders: [...liveReminders(s.resourceReminders, todayKey()).filter((x) => x.resourceId !== r.resourceId), r] })),
      removeReminder: (resourceId) => set((s) => ({ resourceReminders: s.resourceReminders.filter((x) => x.resourceId !== resourceId) })),
      upsertFamilyProgram: (p) => set((s) => ({ familyPrograms: [p, ...s.familyPrograms.filter((x) => x.id !== p.id)] })),
      removeFamilyProgram: (id) => set((s) => ({ familyPrograms: s.familyPrograms.filter((x) => x.id !== id), savedResources: s.savedResources.filter((r) => r !== `mine:${id}`) })),
      addProgramToPlan: ({ plan, block, tasks, expense }) =>
        set((s) => ({
          planPrograms: [...s.planPrograms.filter((p) => p.id !== plan.id), plan],
          blocks: block ? [...s.blocks.filter((b) => b.id !== block.id), block] : s.blocks,
          tasks: tasks.length ? [...s.tasks.filter((t) => !tasks.some((x) => x.id === t.id)), ...tasks] : s.tasks,
          expenses: expense && !s.expenses.some((e) => e.id === expense.id) ? [expense, ...s.expenses] : s.expenses,
        })),
      updatePlanProgram: (id, patch) =>
        set((s) => {
          const plan = s.planPrograms.find((p) => p.id === id);
          if (!plan) return {};
          const next = { ...plan, ...patch };
          const today = todayKey();
          const follows = 'split' in patch || 'travelMin' in patch;
          const fields = { split: next.split.length ? next.split : undefined, travelMin: next.travelMin || undefined };
          return {
            planPrograms: s.planPrograms.map((p) => (p.id === id ? next : p)),
            blocks: follows ? s.blocks.map((b) => (b.programRef === id ? { ...b, ...fields } : b)) : s.blocks,
            // Sessions not confirmed yet pick up the new split (confirmed ones keep the hours they logged).
            tasks: follows ? s.tasks.map((t) => (t.programRef === id && !t.attendance && t.date >= addDaysKey(today, -14) ? { ...t, ...fields } : t)) : s.tasks,
          };
        }),
      removePlanProgram: (id) =>
        set((s) => ({
          planPrograms: s.planPrograms.filter((p) => p.id !== id),
          blocks: s.blocks.filter((b) => b.programRef !== id),
          tasks: s.tasks.filter((t) => !(t.programRef === id && !t.attendance && t.date >= todayKey())),
        })),
      confirmAttendance: (taskId, attended) =>
        set((s) => {
          const { tasks, logs } = confirmSession(s.tasks, s.hoursLogs, taskId, attended);
          return tasks === s.tasks ? {} : { tasks, hoursLogs: logs };
        }),
      applyOrganizerAttendance: (rows) => {
        const s = get();
        const bySignup = new Map(s.planPrograms.filter((p) => p.signupId).map((p) => [p.signupId!, p.id]));
        const byProgram = new Map(s.planPrograms.filter((p) => p.source === 'listing').map((p) => [p.programId, p.id]));
        const r = mergeOrganizerAttendance(rows, s.tasks, s.hoursLogs, (row) => bySignup.get(row.signupId) ?? byProgram.get(row.programId), s.children.map((c) => c.id));
        if (r.changed) set({ tasks: r.tasks, hoursLogs: r.logs });
        return r.changed;
      },

      setMode: (mode) => set({ mode }),
      exportData: () => {
        const { hydrated: _h, ...rest } = get();
        const data = Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v !== 'function'));
        return JSON.stringify({ app: 'freerange', version: 1, exportedAt: new Date().toISOString(), data }, null, 2);
      },
      importData: (json) => {
        let parsed: { app?: unknown; data?: Record<string, unknown> } | undefined;
        try {
          parsed = JSON.parse(json);
        } catch {
          parsed = undefined;
        }
        const data = parsed?.app === 'freerange' ? parsed.data : undefined;
        if (!isBackupData(data)) throw new Error('Not a Freerange backup file');
        set({ ...initialData(), ...data, mode: { kind: 'parent' } });
      },
      resetAll: () => set({ ...initialData() }),
    }),
    {
      name: 'freerange-v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ hydrated: _h, ...rest }) => rest,
      onRehydrateStorage: () => () => useStore.setState({ hydrated: true }),
    },
  ),
);

/** Open help requests, oldest first. */
export const selectOpenHelp = (s: Store) => s.help.filter((h) => !h.resolvedAt).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
