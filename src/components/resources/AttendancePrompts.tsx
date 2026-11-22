import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { formatClock, relativeDayLabel, todayKey } from '@/lib/dates';
import { attendancePrompts, groupPrompts } from '@/lib/resources/attendance';
import { useStore } from '@/store/useStore';
import { Button, Card, Row, space, T, useColors } from '@/ui';

/**
 * Today: "Did Ben go to Soccer today?" after each program session. Yes logs its hours split
 * by subject (family confirmed); No skips it. Nothing counts until someone answers.
 */
export function AttendancePrompts() {
  const c = useColors();
  const tasks = useStore((s) => s.tasks);
  const kids = useStore((s) => s.children);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  const today = todayKey();
  const groups = groupPrompts(attendancePrompts(tasks, today, now.getHours() * 60 + now.getMinutes()));
  if (!groups.length) return null;
  const { confirmAttendance } = useStore.getState();
  return (
    <View style={{ gap: space.sm, marginTop: space.md }}>
      {groups.slice(0, 4).map((g) => {
        const names = g.tasks.map((t) => kids.find((k) => k.id === t.childId)?.name ?? 'your kid');
        const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} & ${names.at(-1)}` : names[0];
        const when = relativeDayLabel(g.date, today);
        const dayWord = when === 'Today' ? 'today' : when === 'Yesterday' ? 'yesterday' : `on ${when}`;
        return (
          <Card key={g.key} tint={c.primarySoft} label={`Attendance: ${g.title}`}>
            <T v="heading">{g.icon} Did {who} go to {g.title} {dayWord}?</T>
            <T v="caption" muted>{formatClock(g.tasks[0].start)} · {g.tasks[0].durationMin} min. Yes counts the time toward their hours (noted as family confirmed).</T>
            <Row wrap gap={6}>
              <Button size="sm" title={names.length > 1 ? 'Yes, they went' : 'Yes, went'} onPress={() => g.tasks.forEach((t) => confirmAttendance(t.id, true))} />
              <Button size="sm" kind="secondary" title="No, missed it" onPress={() => g.tasks.forEach((t) => confirmAttendance(t.id, false))} />
              {names.length > 1
                ? g.tasks.map((t) => (
                    <Button key={t.id} size="sm" kind="ghost" title={`Only ${kids.find((k) => k.id === t.childId)?.name ?? 'one'}`} onPress={() => g.tasks.forEach((x) => confirmAttendance(x.id, x.id === t.id))} />
                  ))
                : null}
            </Row>
          </Card>
        );
      })}
    </View>
  );
}
