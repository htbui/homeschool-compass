/**
 * Throttling wrong PINs (kid and parent). After FREE_TRIES wrong codes in a row
 * the pad rests for a while, and every rest after that is twice as long (up to
 * MAX_REST_MS). A right code clears it all. Pure functions; the per-device state
 * lives in `usePinLock`, so a reload doesn't reset the count.
 */
export interface PinLock {
  /** Wrong codes since the last rest (or the last right code). */
  fails: number;
  /** How many rests in a row so far (makes the next one longer). */
  rests: number;
  /** Epoch ms when the current rest ends. */
  lockedUntil?: number;
}

export const FREE_TRIES = 5;
export const FIRST_REST_MS = 30_000;
export const MAX_REST_MS = 15 * 60_000;
export const NO_LOCK: PinLock = { fails: 0, rests: 0 };

/** How long the nth rest lasts: 30 s, 1 min, 2 min, 4 min … up to 15 min. */
export const restMs = (n: number) => Math.min(MAX_REST_MS, FIRST_REST_MS * 2 ** Math.max(0, n - 1));

/** Milliseconds left in the current rest (0 when the pad can be used). */
export const lockRemaining = (s: PinLock | undefined, now: number) => Math.max(0, Math.min(s?.lockedUntil ?? 0, now + MAX_REST_MS) - now);

/** A wrong code. Ignored while resting (the pad is disabled, but a stale tap mustn't make the rest longer). */
export function pinFailed(s: PinLock = NO_LOCK, now: number): PinLock {
  if (lockRemaining(s, now) > 0) return s;
  const fails = s.fails + 1;
  if (fails < FREE_TRIES) return { fails, rests: s.rests };
  const rests = s.rests + 1;
  return { fails: 0, rests, lockedUntil: now + restMs(rests) };
}

/** Tries left before the next rest. */
export const triesLeft = (s: PinLock | undefined) => FREE_TRIES - (s?.fails ?? 0);

/** "0:30", "2:00", "14:59", rounded up so it never shows 0:00 while still locked. */
export function countdown(ms: number): string {
  const secs = Math.ceil(ms / 1000);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

/** What the pad says while resting. Kids get a friendly break, grown-ups the plain facts. */
export function lockMessage(ms: number, kid: boolean): string {
  return kid ? `Too many tries! Take a little break. You can try again in ${countdown(ms)}.` : `Too many wrong PINs. Try again in ${countdown(ms)}.`;
}
