import { SUBJECTS } from '../subjects';
import type { Subject, SubjectShare } from '../types';

/**
 * Splitting a program's hours across subjects (e.g. nature club = 50% science, 50% PE).
 * The same math runs on the server for organizer-confirmed attendance
 * (public.split_minutes() in supabase/migrations/20261122000100_resources.sql).
 */

/**
 * Whole minutes per subject that add up to `total`: floor each share, then give the
 * leftover minutes to the largest remainders (ties go to the earlier subject). Subjects
 * that round to 0 minutes are left out. No split: everything under the fallback subject.
 */
export function splitMinutes(total: number, split: SubjectShare[] | undefined, fallback: Subject = 'other'): { subject: Subject; minutes: number }[] {
  const t = Math.max(0, Math.round(total));
  if (!t) return [];
  if (!split?.length) return [{ subject: fallback, minutes: t }];
  const shares = split.map((s, i) => ({ subject: s.subject, i, fl: Math.floor((t * s.percent) / 100), frac: (t * s.percent) % 100 }));
  let left = t - shares.reduce((a, s) => a + s.fl, 0);
  const byRemainder = [...shares].sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const s of byRemainder) {
    if (left <= 0) break;
    s.fl += 1;
    left -= 1;
  }
  return shares.filter((s) => s.fl > 0).map((s) => ({ subject: s.subject, minutes: s.fl }));
}

/** The subject with the biggest share (first on a tie), for the block's label and icon. */
export function primarySubject(split: SubjectShare[] | undefined, fallback: Subject = 'other'): Subject {
  if (!split?.length) return fallback;
  return split.reduce((best, s) => (s.percent > best.percent ? s : best), split[0]).subject;
}

/** A split with one subject's percent changed; the rest is left for the parent to balance. */
export function setShare(split: SubjectShare[], subject: Subject, percent: number): SubjectShare[] {
  const p = Math.max(0, Math.min(100, Math.round(percent)));
  return split.map((s) => (s.subject === subject ? { ...s, percent: p } : s));
}

/** Add or remove a subject, re-spreading 100% evenly (34/33/33) so the split stays valid. */
export function toggleSubject(split: SubjectShare[], subject: Subject): SubjectShare[] {
  const has = split.some((s) => s.subject === subject);
  const subjects = has ? split.filter((s) => s.subject !== subject).map((s) => s.subject) : [...split.map((s) => s.subject), subject];
  const list = [...new Set(subjects)].slice(0, 6);
  if (!list.length) return [];
  const base = Math.floor(100 / list.length);
  const extra = 100 - base * list.length;
  return list.map((s, i) => ({ subject: s, percent: base + (i < extra ? 1 : 0) }));
}

/** "50% Science · 50% PE" (the organizer's suggestion or the family's own). */
export function shareLabel(split: SubjectShare[]): string {
  return split.map((s) => `${s.percent}% ${SUBJECTS[s.subject]?.label ?? s.subject}`).join(' · ');
}
