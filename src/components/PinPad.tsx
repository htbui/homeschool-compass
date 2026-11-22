import { useEffect, useState } from 'react';
import { Animated, Platform, Pressable, Text, View } from 'react-native';

import { lockMessage, lockRemaining, triesLeft } from '@/lib/pinLock';
import { speak } from '@/services/speech';
import { usePinLock } from '@/store/usePinLock';
import { Row, space, T, useColors } from '@/ui';

/**
 * Big-button PIN entry that works for small fingers and on web. A wrong code shakes the dots
 * and says "Try again" in space kept for it, so the keys never move under a finger.
 * Too many wrong codes in a row rest the pad with a countdown (see `pinLock`); `lockKey`
 * is whose code it is (a child id, or `PARENT_LOCK`), and `kid` picks the kid-friendly words.
 */
export function PinPad({ prompt, expected, onSuccess, readAloud, lockKey, kid }: { prompt: string; expected: string; onSuccess: () => void; readAloud?: boolean; lockKey: string; kid?: boolean }) {
  const c = useColors();
  const [entry, setEntry] = useState('');
  const [error, setError] = useState(false);
  const [shake] = useState(() => new Animated.Value(0));
  const lock = usePinLock((s) => s.locks[lockKey]);
  const [now, setNow] = useState(() => Date.now());
  const resting = lockRemaining(lock, now);
  useEffect(() => {
    if (!lock?.lockedUntil) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [lock?.lockedUntil]);
  useEffect(() => {
    if (resting && readAloud) speak(kid ? 'Too many tries! Take a little break.' : 'Too many tries.');
    // Only when a rest starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lock?.lockedUntil]);

  const wobble = () => {
    shake.setValue(0);
    const step = (toValue: number) => Animated.timing(shake, { toValue, duration: 50, useNativeDriver: Platform.OS !== 'web' });
    Animated.sequence([step(10), step(-10), step(8), step(-8), step(0)]).start();
  };

  const press = (d: string) => {
    if (usePinLock.getState().isLocked(lockKey)) return;
    if (d === '⌫') return setEntry(entry.slice(0, -1));
    const next = (entry + d).slice(0, 4);
    setEntry(next);
    setError(false);
    if (next.length === 4) {
      if (next === expected) {
        setEntry('');
        usePinLock.getState().succeed(lockKey);
        onSuccess();
      } else {
        usePinLock.getState().fail(lockKey);
        setError(true);
        wobble();
        if (readAloud) speak('Try again');
        setTimeout(() => setEntry(''), 400);
      }
    }
  };

  return (
    <View style={{ alignItems: 'center', gap: space.lg }}>
      <T v="heading">{prompt}</T>
      <Animated.View style={{ transform: [{ translateX: shake }] }}>
        <Row gap={space.md}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: i < entry.length ? (error ? c.danger : c.primary) : c.surfaceAlt, borderWidth: 1, borderColor: c.border }} />
          ))}
        </Row>
      </Animated.View>
      {/* Always there (empty until needed) so the keypad doesn't jump when it shows. */}
      <View style={{ minHeight: 44, maxWidth: 280, justifyContent: 'center' }} accessibilityLiveRegion="polite">
        <T color={c.danger} style={{ textAlign: 'center' }}>
          {resting ? lockMessage(resting, !!kid) : error ? (triesLeft(lock) <= 2 ? `Try again (${triesLeft(lock)} ${triesLeft(lock) === 1 ? 'try' : 'tries'} left before a break)` : 'Try again') : ' '}
        </T>
      </View>
      <View style={{ width: 260, flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center' }}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((d, i) =>
          d === '' ? (
            <View key={i} style={{ width: 72, height: 72 }} />
          ) : (
            <Pressable
              key={i}
              onPress={() => press(d)}
              disabled={!!resting}
              accessibilityRole="button"
              accessibilityLabel={d === '⌫' ? 'Delete' : d}
              accessibilityState={{ disabled: !!resting }}
              style={({ pressed }) => ({ width: 72, height: 72, borderRadius: 36, backgroundColor: pressed ? c.primarySoft : c.surface, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center', opacity: resting ? 0.4 : 1 })}>
              <Text style={{ fontSize: 26, fontWeight: '700', color: c.text }}>{d}</Text>
            </Pressable>
          ),
        )}
      </View>
    </View>
  );
}
