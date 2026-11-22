import { addDays, formatDate, relativeDayLabel } from '../dates';
import type { Notice } from '../notifications';
import type { DateKey, ID } from '../types';

import { hasCuratedResources, resourcesFor, reviewDue, upcomingDeadlines } from './index';
import type { Confidence, HomeschoolFit, ResourceEntry, ResourceKind } from './types';

/**
 * Programs & benefits: the curated list grouped for the Resources tab, freshness notes,
 * and "Remind me" before application windows and deadlines (in-app notifications, kept in
 * the family workspace so every device shows them, and working without an account).
 */

export const KIND_ORDER: ResourceKind[] = ['funding', 'tax', 'access', 'dual_enrollment', 'special_ed', 'pass', 'program', 'testing', 'legal', 'other'];

export const KIND_LABEL: Record<ResourceKind, { title: string; icon: string }> = {
  funding: { title: 'Funding, ESAs & scholarships', icon: '💰' },
  tax: { title: 'Tax benefits', icon: '🧾' },
  access: { title: 'Public-school classes & activities', icon: '🏫' },
  dual_enrollment: { title: 'Dual enrollment & college credit', icon: '🎓' },
  special_ed: { title: 'Special education', icon: '🧩' },
  pass: { title: 'Passes & free admission', icon: '🎟️' },
  program: { title: 'Free programs', icon: '🌱' },
  testing: { title: 'Testing & evaluation', icon: '📝' },
  legal: { title: 'Homeschool law', icon: '⚖️' },
  other: { title: 'More', icon: '📌' },
};

export const FIT_LABEL: Record<HomeschoolFit, { text: string; tone: 'success' | 'accent' | 'danger' | 'neutral' }> = {
  eligible: { text: '✓ Homeschoolers qualify', tone: 'success' },
  varies: { text: '≈ Depends on the district or program', tone: 'neutral' },
  changes_status: { text: '⚠️ Using it changes your homeschool status', tone: 'accent' },
  not_eligible: { text: '✗ Not open to homeschoolers', tone: 'danger' },
};

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  high: 'High confidence: checked against the primary source',
  medium: 'Medium confidence: some details from secondary sources',
  low: 'Low confidence: couldn’t confirm everything, see the notes',
};

/** Federal entries plus the state's, grouped by kind in a fixed order (empty groups left out). */
export function groupedResources(stateCode?: string): { kind: ResourceKind; title: string; icon: string; entries: ResourceEntry[] }[] {
  const all = resourcesFor(stateCode);
  return KIND_ORDER.map((kind) => ({ kind, ...KIND_LABEL[kind], entries: all.filter((e) => e.kind === kind) })).filter((g) => g.entries.length);
}

/** A launch state with the full list, or another state (federal + the law summary for now). */
export const isLaunchState = hasCuratedResources;

/** Past its review interval: shown with a "may be out of date" note until someone re-checks it. */
export function mayBeOutOfDate(e: ResourceEntry, today: DateKey): boolean {
  const due = reviewDue(e);
  return !due || due <= today;
}

/** "Last checked Nov 20, 2026". */
export const checkedLabel = (e: ResourceEntry) => `Last checked ${formatDate(e.lastChecked, { month: 'short', day: 'numeric', year: 'numeric' })}`;

/** The source's site, for a short link label ("irs.gov"). */
export const sourceHost = (url: string) => url.replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '');

// ───────────────────────────── Remind me

/** Reminders show up this many days before the date (or right away when it's sooner). */
export const REMIND_LEAD_DAYS = 14;

export interface ResourceReminder {
  id: ID;
  resourceId: string;
  title: string;
  /** What's happening on `on` ("Applications open", the deadline's label). */
  label: string;
  /** The date it's about. */
  on: DateKey;
  /** The day the notification appears. */
  remindOn: DateKey;
  /** 'opens' when it's a window opening, 'closes' / 'date' for a deadline. */
  what: 'opens' | 'closes' | 'date';
  createdAt: string;
}

/** The next date "Remind me" would use for an entry: its soonest upcoming opening, deadline, or close. */
export function nextReminderDate(e: ResourceEntry, today: DateKey): { on: DateKey; label: string; what: ResourceReminder['what'] } | undefined {
  const next = upcomingDeadlines([e], today)[0];
  if (!next) return undefined;
  const d = next.deadline;
  const what: ResourceReminder['what'] = d.opens === next.on ? 'opens' : d.closes === next.on ? 'closes' : 'date';
  return { on: next.on, label: d.label, what };
}

/** A reminder for an entry's next date, or undefined when nothing's coming up. */
export function makeReminder(e: ResourceEntry, today: DateKey, id: ID, now = new Date().toISOString(), lead = REMIND_LEAD_DAYS): ResourceReminder | undefined {
  const next = nextReminderDate(e, today);
  if (!next) return undefined;
  const early = addDays(next.on, -lead);
  return { id, resourceId: e.id, title: e.title, label: next.label, on: next.on, what: next.what, remindOn: early > today ? early : today, createdAt: now };
}

const WHAT: Record<ResourceReminder['what'], string> = { opens: 'opens', closes: 'closes', date: 'is due' };

/** In-app notifications for reminders whose day has come, through the date itself. */
export function reminderNotices(reminders: ResourceReminder[], today: DateKey): Notice[] {
  return reminders
    .filter((r) => r.remindOn <= today && r.on >= today)
    .map((r) => ({
      id: `remind:${r.id}:${r.on}`,
      kind: 'reminder' as const,
      icon: '⏰',
      title: `${r.title}: ${r.what === 'opens' ? 'opens' : r.what === 'closes' ? 'closes' : 'due'} ${relativeDayLabel(r.on, today) === 'Today' ? 'today' : relativeDayLabel(r.on, today) === 'Tomorrow' ? 'tomorrow' : `on ${formatDate(r.on, { month: 'short', day: 'numeric' })}`}`,
      body: `${r.label} (${WHAT[r.what]} ${formatDate(r.on, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}).`,
      at: r.remindOn,
      link: { to: 'resources' as const, resourceId: r.resourceId },
    }));
}

/** Reminders whose date has passed are dropped. */
export const liveReminders = (reminders: ResourceReminder[], today: DateKey) => reminders.filter((r) => r.on >= today);
