import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { lockRemaining, NO_LOCK, pinFailed, type PinLock } from '@/lib/pinLock';

/** Key for the parent PIN; kids use their child id. */
export const PARENT_LOCK = 'parent';

interface PinLockState {
  locks: Record<string, PinLock>;
  fail: (key: string, now?: number) => void;
  succeed: (key: string) => void;
  /** A grown-up lifts a kid's rest early (Settings). */
  reset: (key: string) => void;
  isLocked: (key: string, now?: number) => boolean;
}

const clear = (locks: Record<string, PinLock>, key: string) => {
  if (!(key in locks)) return { locks };
  const next = { ...locks };
  delete next[key];
  return { locks: next };
};

/** Wrong-PIN counts and rests, per device (never synced), so reloading doesn't reset them. */
export const usePinLock = create<PinLockState>()(
  persist(
    (set, get) => ({
      locks: {},
      isLocked: (key, now = Date.now()) => lockRemaining(get().locks[key], now) > 0,
      fail: (key, now = Date.now()) => set((s) => ({ locks: { ...s.locks, [key]: pinFailed(s.locks[key] ?? NO_LOCK, now) } })),
      succeed: (key) => set((s) => clear(s.locks, key)),
      reset: (key) => set((s) => clear(s.locks, key)),
    }),
    { name: 'freerange-pinlock', storage: createJSONStorage(() => AsyncStorage), partialize: ({ locks }) => ({ locks }) },
  ),
);
