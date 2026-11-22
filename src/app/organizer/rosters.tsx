import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { formatDate, todayKey } from '@/lib/dates';
import type { ProgramSchedule } from '@/lib/programs';
import { programMeetsOn, recentSessions } from '@/lib/resources/programsView';
import { inAppPrograms, markAttendance, programRoster, sessionAttendance, type RosterKid } from '@/services/resourcesApi';
import { Button, Card, Chip, DateField, Empty, Field, Row, Screen, Section, space, Stack, T, useColors } from '@/ui';

type InApp = { id: string; title: string; schedule: ProgramSchedule };

/**
 * Rosters and attendance for programs families sign up for inside Freerange: who's coming
 * (kids' first names and ages, never an address), and one tap per kid to mark who came.
 * Marking attendance logs the session's hours in each family's records, split by the
 * family's subject split and noted as organizer confirmed.
 */
export default function Rosters() {
  const c = useColors();
  const [programs, setPrograms] = useState<InApp[] | null>(null);
  const [pick, setPick] = useState<string>();
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      inAppPrograms()
        .then((l) => {
          if (!alive) return;
          setPrograms(l as InApp[]);
          setPick((p) => p ?? l[0]?.id);
        })
        .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
      return () => {
        alive = false;
      };
    }, []),
  );

  const program = programs?.find((p) => p.id === pick);
  return (
    <Screen edges={[]}>
      <T v="display">Rosters & attendance</T>
      <T muted>Families who sign up inside Freerange show here. Mark who came after each session: their hours land in their records, noted as organizer confirmed.</T>
      {error ? <T color={c.danger}>{error}</T> : null}
      {programs === null ? (
        <T muted style={{ marginTop: space.md }}>Loading…</T>
      ) : programs.length === 0 ? (
        <Empty icon="🗒️" title="No in-app sign-ups yet" body="Set a program’s sign-up to “Sign up in Freerange” (Programs → Edit) and families can sign up, and pay if it costs money, right here." />
      ) : (
        <>
          <Row wrap gap={6} style={{ marginTop: space.md }}>
            {programs.map((p) => (
              <Chip key={p.id} role="radio" label={p.title} selected={p.id === pick} onPress={() => setPick(p.id)} />
            ))}
          </Row>
          {program ? <Roster key={program.id} program={program} /> : null}
        </>
      )}
    </Screen>
  );
}

function Roster({ program }: { program: InApp }) {
  const c = useColors();
  const today = todayKey();
  const sessions = recentSessions(program.schedule, today);
  const [date, setDate] = useState<string | undefined>(sessions[0]);
  const [kids, setKids] = useState<RosterKid[] | null>(null);
  const [marks, setMarks] = useState<Record<string, boolean>>({});
  const [minutes, setMinutes] = useState('60');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    programRoster(program.id)
      .then((k) => alive && setKids(k))
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [program.id]);
  useEffect(() => {
    if (!date) return;
    let alive = true;
    sessionAttendance(program.id, date)
      .then((m) => alive && setMarks(m))
      .catch(() => alive && setMarks({}));
    return () => {
      alive = false;
    };
  }, [program.id, date]);

  const key = (k: RosterKid) => `${k.signupId}|${k.childRef}`;
  const meets = !!date && programMeetsOn(program.schedule, date);
  const save = async () => {
    if (!date || !kids) return;
    setBusy(true);
    setError('');
    setMsg('');
    try {
      const n = await markAttendance(program.id, date, kids.map((k) => ({ signupId: k.signupId, childRef: k.childRef, present: !!marks[key(k)] })), program.schedule.kind === 'flexible' ? Number(minutes) || undefined : undefined);
      const came = kids.filter((k) => marks[key(k)]).length;
      setMsg(`Saved ${formatDate(date, { weekday: 'short', month: 'short', day: 'numeric' })}: ${came} of ${n} came. Their families’ hours are updated.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title={program.title} subtitle={kids ? `${kids.length} kid${kids.length === 1 ? '' : 's'} signed up` : undefined}>
      {kids === null ? (
        <T muted>Loading…</T>
      ) : kids.length === 0 ? (
        <Card><T muted>No one has signed up yet. Families see a “Sign up in Freerange” button on the program’s page.</T></Card>
      ) : (
        <Stack gap={space.md}>
          <T v="label">Session</T>
          <Row wrap gap={6}>
            {sessions.map((d) => (
              <Chip key={d} role="radio" label={d === today ? `Today · ${formatDate(d, { month: 'short', day: 'numeric' })}` : formatDate(d)} selected={d === date} onPress={() => { setMsg(''); setDate(d); }} />
            ))}
          </Row>
          <View style={{ maxWidth: 260 }}>
            <DateField key={date ?? ''} label="Another date" value={date} onChange={setDate} validate={(d) => (d > today ? 'Mark attendance after the session' : !programMeetsOn(program.schedule, d) ? 'The program doesn’t meet that day' : undefined)} />
          </View>
          {program.schedule.kind === 'flexible' ? <View style={{ width: 160 }}><Field label="Minutes" keyboardType="number-pad" value={minutes} onChangeText={setMinutes} maxLength={4} /></View> : null}
          <Card>
            <T v="label">Who came {date ? `on ${formatDate(date, { weekday: 'long', month: 'short', day: 'numeric' })}` : ''}</T>
            {kids.map((k) => (
              <Row key={key(k)} style={{ justifyContent: 'space-between' }} wrap>
                <T style={{ flex: 1, minWidth: 160 }}>
                  {k.childName}
                  {k.childAge !== undefined ? <T v="caption" muted>{` · age ${k.childAge}`}</T> : null}
                  <T v="caption" muted>{` · ${k.familyLabel}`}</T>
                </T>
                <Chip role="checkbox" label={marks[key(k)] ? '✓ Came' : 'Not marked'} selected={!!marks[key(k)]} onPress={() => setMarks({ ...marks, [key(k)]: !marks[key(k)] })} />
              </Row>
            ))}
            <Row wrap gap={6}>
              <Button size="sm" kind="ghost" title="Everyone came" onPress={() => setMarks(Object.fromEntries(kids.map((k) => [key(k), true])))} />
            </Row>
          </Card>
          {msg ? <T color={c.successInk} accessibilityLiveRegion="polite">{msg}</T> : null}
          {error ? <T color={c.danger}>{error}</T> : null}
          <Button title="Save attendance" loading={busy} disabled={!date || !meets} reason="Pick a day the program met" onPress={save} />
        </Stack>
      )}
    </Section>
  );
}
