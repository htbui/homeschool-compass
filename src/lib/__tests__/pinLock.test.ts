import { describe, expect, it, vi } from 'vitest';

import { countdown, FIRST_REST_MS, FREE_TRIES, lockMessage, lockRemaining, MAX_REST_MS, NO_LOCK, pinFailed, restMs, triesLeft, type PinLock } from '../pinLock';
import { PARENT_LOCK, usePinLock } from '../../store/usePinLock';

vi.mock('@react-native-async-storage/async-storage', () => {
  const mem = new Map<string, string>();
  return { default: { getItem: async (k: string) => mem.get(k) ?? null, setItem: async (k: string, v: string) => void mem.set(k, v), removeItem: async (k: string) => void mem.delete(k) } };
});

const failTimes = (n: number, s: PinLock = NO_LOCK, now = 0) => {
  for (let i = 0; i < n; i++) s = pinFailed(s, now);
  return s;
};

describe('PIN throttling', () => {
  it('allows a few wrong tries, then rests the pad', () => {
    const four = failTimes(FREE_TRIES - 1);
    expect(lockRemaining(four, 0)).toBe(0);
    expect(triesLeft(four)).toBe(1);
    const five = pinFailed(four, 1000);
    expect(lockRemaining(five, 1000)).toBe(FIRST_REST_MS);
    expect(triesLeft(five)).toBe(FREE_TRIES);
  });

  it('each later rest is twice as long, up to the cap', () => {
    expect([1, 2, 3, 4, 5, 6, 10].map(restMs)).toEqual([30_000, 60_000, 120_000, 240_000, 480_000, MAX_REST_MS, MAX_REST_MS]);
    let s = failTimes(FREE_TRIES, NO_LOCK, 0);
    const end1 = s.lockedUntil!;
    s = failTimes(FREE_TRIES, s, end1);
    expect(lockRemaining(s, end1)).toBe(60_000);
  });

  it('ignores taps while resting (they never make the rest longer)', () => {
    const resting = failTimes(FREE_TRIES, NO_LOCK, 0);
    expect(failTimes(20, resting, 10_000)).toBe(resting);
  });

  it('a clock moved far ahead never locks for longer than the cap', () => {
    expect(lockRemaining({ fails: 0, rests: 1, lockedUntil: 10 ** 13 }, 0)).toBe(MAX_REST_MS);
  });

  it('shows a countdown kids can read', () => {
    expect(countdown(30_000)).toBe('0:30');
    expect(countdown(29_001)).toBe('0:30');
    expect(countdown(1)).toBe('0:01');
    expect(countdown(125_000)).toBe('2:05');
    expect(lockMessage(30_000, true)).toBe('Too many tries! Take a little break. You can try again in 0:30.');
    expect(lockMessage(60_000, false)).toBe('Too many wrong PINs. Try again in 1:00.');
  });
});

describe('usePinLock (per device)', () => {
  it('counts per person, clears on a right code, and a grown-up can unlock a kid', () => {
    const { fail, succeed, reset } = usePinLock.getState();
    for (let i = 0; i < FREE_TRIES; i++) fail('ada', 1000);
    fail(PARENT_LOCK, 1000);
    expect(lockRemaining(usePinLock.getState().locks.ada, 1000)).toBe(FIRST_REST_MS);
    expect(usePinLock.getState().isLocked('ada', 1000 + FIRST_REST_MS - 1)).toBe(true);
    expect(usePinLock.getState().isLocked('ada', 1000 + FIRST_REST_MS)).toBe(false);
    expect(usePinLock.getState().isLocked(PARENT_LOCK, 1000)).toBe(false);
    expect(usePinLock.getState().locks[PARENT_LOCK].fails).toBe(1);
    expect(usePinLock.getState().locks.ben).toBeUndefined();
    reset('ada');
    expect(usePinLock.getState().locks.ada).toBeUndefined();
    succeed(PARENT_LOCK);
    expect(usePinLock.getState().locks).toEqual({});
  });
});
