import AZ from './data/AZ.json';
import CO from './data/CO.json';
import FL from './data/FL.json';
import TX from './data/TX.json';
import federal from './data/federal.json';
import type { ResourceDeadline, ResourceEntry, ResourceJurisdiction } from './types';

export type * from './types';

/**
 * Curated programs & benefits (Resources tab). Hand-collected from primary
 * sources; see each entry's `sources`, `lastChecked` and `confidence`.
 * Federal entries apply everywhere; launch states have their own lists.
 */
export const RESOURCES: Record<ResourceJurisdiction, ResourceEntry[]> = {
  US: federal as ResourceEntry[],
  CO: CO as ResourceEntry[],
  TX: TX as ResourceEntry[],
  FL: FL as ResourceEntry[],
  AZ: AZ as ResourceEntry[],
};

/** States with a curated list (the rest show federal entries only, for now). */
export const CURATED_STATES = ['CO', 'TX', 'FL', 'AZ'] as const;

export function hasCuratedResources(stateCode?: string): boolean {
  return !!stateCode && (CURATED_STATES as readonly string[]).includes(stateCode.toUpperCase());
}

/** Federal entries plus the state's own, state first. */
export function resourcesFor(stateCode?: string): ResourceEntry[] {
  const code = stateCode?.toUpperCase();
  const state = code && hasCuratedResources(code) ? RESOURCES[code as ResourceJurisdiction] : [];
  return [...state, ...RESOURCES.US];
}

export function getResource(id: string): ResourceEntry | undefined {
  for (const list of Object.values(RESOURCES)) {
    const hit = list.find((e) => e.id === id);
    if (hit) return hit;
  }
  return undefined;
}

/** Add an ISO 8601 duration (years, months, weeks, days only) to a YYYY-MM-DD date. */
export function addDuration(date: string, duration: string): string | undefined {
  const m = duration.match(/^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?$/);
  const d = parseDate(date);
  if (!m || duration === 'P' || !d) return undefined;
  const [, y = '0', mo = '0', w = '0', dd = '0'] = m;
  d.setUTCFullYear(d.getUTCFullYear() + Number(y), d.getUTCMonth() + Number(mo), d.getUTCDate() + Number(w) * 7 + Number(dd));
  return d.toISOString().slice(0, 10);
}

/** A strict YYYY-MM-DD → Date (UTC), or undefined for anything else (including 2026-02-30). */
export function parseDate(s: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return undefined;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? d : undefined;
}

/** When an entry is due for its next review. */
export function reviewDue(e: ResourceEntry): string | undefined {
  return addDuration(e.lastChecked, e.reviewInterval);
}

/** Entries whose review date has passed — for the review queue. */
export function dueForReview(entries: ResourceEntry[], today: string): ResourceEntry[] {
  return entries.filter((e) => {
    const due = reviewDue(e);
    return !due || due <= today;
  });
}

/** The date a deadline is "about": a fixed date, or the window's close (else its opening). */
export function deadlineDate(d: ResourceDeadline): string | undefined {
  return d.date ?? d.closes ?? d.opens;
}

/** Deadlines on or after today, soonest first — what "Remind me" can schedule. */
export function upcomingDeadlines(entries: ResourceEntry[], today: string): { entry: ResourceEntry; deadline: ResourceDeadline; on: string }[] {
  const out: { entry: ResourceEntry; deadline: ResourceDeadline; on: string }[] = [];
  for (const entry of entries)
    for (const deadline of entry.deadlines) {
      const dates = [deadline.opens, deadline.date, deadline.closes].filter((x): x is string => !!x && x >= today);
      if (dates.length) out.push({ entry, deadline, on: dates[0] });
    }
  return out.sort((a, b) => a.on.localeCompare(b.on));
}
