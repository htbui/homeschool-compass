import { Text, View } from 'react-native';

import { todayKey } from '@/lib/dates';
import { sessionOver } from '@/lib/resources/attendance';
import { sessionLine } from '@/lib/resources/programsView';
import type { Task } from '@/lib/types';
import { useStore } from '@/store/useStore';
import { Button, Row, space, T, useColors } from '@/ui';

/**
 * A program in a kid's day ("⚽ Soccer at 1:00 PM · leave 12:40 PM"). Once it's over the kid
 * is asked "Did you go to soccer today?" (the honor system): yes counts the time, no skips it.
 */
export function KidSession({ task: t, nowMin, nonReader }: { task: Task; nowMin: number; nonReader?: boolean }) {
  const c = useColors();
  const today = todayKey();
  const over = sessionOver(t, today, nowMin);
  const a = t.attendance;
  const name = t.title.toLowerCase();
  return (
    <View
      accessibilityLabel={`${sessionLine(t)}${a ? (a.attended ? ', you went' : ', missed') : ''}`}
      style={{ gap: space.sm, padding: nonReader ? space.lg : space.md, minHeight: nonReader ? 88 : 64, borderRadius: 18, borderWidth: 1, borderColor: c.border, backgroundColor: a?.attended ? c.successSoft : c.surface }}>
      <Row gap={space.md}>
        <Text style={{ fontSize: nonReader ? 48 : 30 }}>{a?.attended ? '✅' : t.icon}</Text>
        <View style={{ flex: 1, gap: 2 }}>
          <T v={nonReader ? 'title' : 'heading'}>{sessionLine(t).replace(`${t.icon} `, '')}</T>
          <T v="caption" muted>{a ? (a.attended ? 'You went! 🎉' : 'Missed this one') : over ? '' : 'Out and about'}</T>
        </View>
      </Row>
      {over && !a && t.date <= today ? (
        <View style={{ gap: space.xs }}>
          <T v="label">Did you go to {name} {t.date === today ? 'today' : 'that day'}?</T>
          <Row wrap>
            <Button title="Yes, I went! 🙌" onPress={() => useStore.getState().confirmAttendance(t.id, true)} accessibilityLabel={`Yes, I went to ${t.title}`} />
            <Button kind="secondary" title="No" onPress={() => useStore.getState().confirmAttendance(t.id, false)} accessibilityLabel={`No, I didn’t go to ${t.title}`} />
          </Row>
        </View>
      ) : null}
    </View>
  );
}
