import { router, Stack as RouterStack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { goBackOr } from '@/components/HeaderBack';
import { StatePicker } from '@/components/StatePicker';
import { todayKey, WEEKDAY_SHORT } from '@/lib/dates';
import { COST_UNIT_LABEL, emptyProgram, evenSplit, programProblems, SIGNUP_LABEL, STATUS_LABEL, type CostUnit, type ProgramDraft, type ProgramSchedule, type ProgramStatus, type SignupMode } from '@/lib/programs';
import { SUBJECT_LIST, SUBJECTS } from '@/lib/subjects';
import type { Subject, Weekday } from '@/lib/types';
import { deleteProgram, myProgram, saveProgram } from '@/services/organizerApi';
import { useRoles } from '@/store/useRoles';
import { Actions, Button, Card, Chip, ConfirmButton, DateField, Field, MoneyField, Pill, Row, Screen, Section, Segmented, space, T, TimeField, useColors } from '@/ui';

const COST_UNITS: CostUnit[] = ['free', 'per_session', 'per_week', 'per_month', 'per_term', 'total'];
const SPLIT_SUBJECTS = SUBJECT_LIST.filter((s) => s !== 'free_play' && s !== 'other');

/** Create or edit a program page: what, when (weekly recurrence included), where, cost, sign-up, and a suggested subject split. */
export default function ProgramEditor() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const profile = useRoles((s) => s.organizer);
  const [d, setD] = useState<ProgramDraft | null>(() =>
    isNew
      ? emptyProgram(todayKey(), profile ? { locationKind: profile.placeKind, locationName: profile.placeName, locationAddress: profile.placeAddress, serviceArea: profile.serviceArea, city: profile.city, stateCode: profile.stateCode, zip: profile.zip } : undefined)
      : null,
  );
  const [status, setStatus] = useState<ProgramStatus>('draft');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isNew) return;
    let alive = true;
    myProgram(id)
      .then((p) => {
        if (!alive) return;
        if (!p) return setError('That program isn’t available.');
        const { id: _i, status: st, reviewNote: _r, approvedAt: _a, lastConfirmedAt: _l, updatedAt: _u, ...draft } = p;
        setD(draft);
        setStatus(st);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [id, isNew]);

  if (!d) return <Screen edges={[]}>{error ? <T color={c.danger}>{error}</T> : <T muted>Loading…</T>}</Screen>;

  const set = (p: Partial<ProgramDraft>) => setD({ ...d, ...p });
  const sched = d.schedule;
  const setSched = (s: ProgramSchedule) => set({ schedule: s });
  const problems = programProblems(d);
  const chosen = d.subjectSplit.map((s) => s.subject);
  const toggleSubject = (s: Subject) => set({ subjectSplit: evenSplit(chosen.includes(s) ? chosen.filter((x) => x !== s) : [...chosen, s]) });

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const saved = await saveProgram(isNew ? undefined : id, d);
      if (isNew) router.replace({ pathname: '/organizer/program/[id]', params: { id: saved.id } });
      else goBackOr(`/organizer/program/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const scheduleKind = sched.kind;
  const switchKind = (k: ProgramSchedule['kind']) => {
    const start = sched.kind === 'flexible' ? '09:00' : sched.start;
    const end = sched.kind === 'flexible' ? '10:00' : sched.end;
    const notes = sched.notes ?? '';
    if (k === 'weekly') setSched({ kind: 'weekly', days: [], start, end, startsOn: todayKey(), every: 1, notes });
    else if (k === 'once') setSched({ kind: 'once', date: todayKey(), start, end, notes });
    else setSched({ kind: 'flexible', notes });
  };

  return (
    <Screen edges={[]}>
      <RouterStack.Screen options={{ title: isNew ? 'New program' : 'Edit program' }} />
      {!isNew ? (
        <Row wrap gap={6}>
          <Pill text={STATUS_LABEL[status]} />
          {status === 'published' ? <T v="caption" muted>Changes to the name, description, place or sign-up link of a listed program may go back to a moderator first.</T> : null}
        </Row>
      ) : null}

      <Section title="The program">
        <Field label="Program name" value={d.title} onChangeText={(title) => set({ title })} placeholder="Wednesday nature club" maxLength={120} />
        <Field label="Description" value={d.description} onChangeText={(description) => set({ description })} multiline maxLength={4000} placeholder="What kids do, who leads it, what to bring." />
        <Row gap={space.md} align="flex-start" wrap>
          <View style={{ flex: 1, minWidth: 140 }}>
            <Field label="Youngest age" keyboardType="number-pad" maxLength={2} value={String(d.ageMin)} onChangeText={(t) => set({ ageMin: Number(t.replace(/\D/g, '') || 0) })} />
          </View>
          <View style={{ flex: 1, minWidth: 140 }}>
            <Field label="Oldest age (optional)" keyboardType="number-pad" maxLength={2} value={d.ageMax === undefined ? '' : String(d.ageMax)} onChangeText={(t) => set({ ageMax: t.replace(/\D/g, '') ? Number(t.replace(/\D/g, '')) : undefined })} />
          </View>
        </Row>
      </Section>

      <Section title="When">
        <Segmented<ProgramSchedule['kind']> value={scheduleKind} onChange={switchKind} options={[{ value: 'weekly', label: 'Every week' }, { value: 'once', label: 'One date' }, { value: 'flexible', label: 'Flexible' }]} />
        {sched.kind === 'weekly' ? (
          <>
            <T v="label">Days</T>
            <Row wrap gap={6}>
              {WEEKDAY_SHORT.map((label, i) => (
                <Chip key={label} role="checkbox" label={label} selected={sched.days.includes(i as Weekday)} onPress={() => setSched({ ...sched, days: sched.days.includes(i as Weekday) ? sched.days.filter((x) => x !== i) : [...sched.days, i as Weekday].sort() })} />
              ))}
            </Row>
            <T v="label">Repeats</T>
            <Segmented<'1' | '2' | '3' | '4'> value={String(sched.every ?? 1) as '1'} onChange={(v) => setSched({ ...sched, every: Number(v) as 1 })} options={[{ value: '1', label: 'Every week' }, { value: '2', label: 'Every 2 weeks' }, { value: '3', label: 'Every 3 weeks' }, { value: '4', label: 'Every 4 weeks' }]} />
          </>
        ) : null}
        {sched.kind !== 'flexible' ? (
          <Row gap={space.md} align="flex-start" wrap>
            {sched.kind === 'once' ? (
              <View style={{ flex: 1, minWidth: 180 }}>
                <DateField label="Date" value={sched.date} onChange={(date) => date && setSched({ ...sched, date })} />
              </View>
            ) : null}
            <View style={{ flex: 1, minWidth: 140 }}>
              <TimeField label="Starts" value={sched.start} onChange={(start) => start && setSched({ ...sched, start })} />
            </View>
            <View style={{ flex: 1, minWidth: 140 }}>
              <TimeField label="Ends" value={sched.end} onChange={(end) => end && setSched({ ...sched, end })} />
            </View>
          </Row>
        ) : null}
        {sched.kind === 'weekly' ? (
          <Row gap={space.md} align="flex-start" wrap>
            <View style={{ flex: 1, minWidth: 180 }}>
              <DateField label="First date" value={sched.startsOn} onChange={(startsOn) => startsOn && setSched({ ...sched, startsOn })} />
            </View>
            <View style={{ flex: 1, minWidth: 180 }}>
              <DateField label="Last date (optional)" value={sched.endsOn} onChange={(endsOn) => setSched({ ...sched, endsOn })} />
            </View>
          </Row>
        ) : null}
        <Field label={sched.kind === 'flexible' ? 'When it happens' : 'Schedule notes (optional)'} value={sched.notes ?? ''} onChangeText={(notes) => setSched({ ...sched, notes } as ProgramSchedule)} maxLength={300} placeholder={sched.kind === 'flexible' ? 'By appointment, weekday afternoons' : 'No meeting over winter break'} />
      </Section>

      <Section title="Where" subtitle="A public place, or the area you travel to. Never a private home address.">
        <Segmented<ProgramDraft['locationKind']> value={d.locationKind} onChange={(locationKind) => set({ locationKind })} options={[{ value: 'public_place', label: 'A public place' }, { value: 'service_area', label: 'I come to families' }]} />
        {d.locationKind === 'public_place' ? (
          <>
            <Field label="Place" value={d.locationName} onChangeText={(locationName) => set({ locationName })} placeholder="Washington Park pavilion" maxLength={120} />
            <Field label="Address or directions (optional)" value={d.locationAddress} onChangeText={(locationAddress) => set({ locationAddress })} maxLength={200} />
          </>
        ) : (
          <Field label="Area you serve" value={d.serviceArea} onChangeText={(serviceArea) => set({ serviceArea })} placeholder="Denver metro" maxLength={200} />
        )}
        <Field label="City" value={d.city} onChangeText={(city) => set({ city })} maxLength={80} />
        <View style={{ gap: 6 }}>
          <T v="label">State</T>
          <StatePicker value={d.stateCode} onChange={(stateCode) => set({ stateCode })} />
        </View>
        <Field label="ZIP code (optional)" value={d.zip} onChangeText={(zip) => set({ zip: zip.replace(/\D/g, '').slice(0, 5) })} keyboardType="number-pad" maxLength={5} />
      </Section>

      <Section title="Cost">
        <Row wrap gap={6}>
          {COST_UNITS.map((u) => (
            <Chip key={u} role="radio" label={u === 'free' ? 'Free' : `Paid ${COST_UNIT_LABEL[u]}`} selected={d.costUnit === u} onPress={() => set({ costUnit: u, costCents: u === 'free' ? 0 : d.costCents })} />
          ))}
        </Row>
        {d.costUnit !== 'free' ? <MoneyField label="Price" value={d.costCents ? d.costCents / 100 : undefined} onChange={(v) => set({ costCents: v === undefined ? 0 : Math.round(v * 100) })} /> : null}
        <Field label="Cost notes (optional)" value={d.costNotes} onChangeText={(costNotes) => set({ costNotes })} maxLength={300} placeholder="Sibling discount; scholarships available" />
      </Section>

      <Section title="How families sign up">
        <Segmented<SignupMode> value={d.signupMode} onChange={(signupMode) => set({ signupMode })} options={[{ value: 'external_link', label: SIGNUP_LABEL.external_link }, { value: 'in_app', label: SIGNUP_LABEL.in_app }]} />
        {d.signupMode === 'external_link' ? (
          <Field label="Sign-up page" value={d.signupUrl} onChangeText={(signupUrl) => set({ signupUrl })} autoCapitalize="none" keyboardType="url" placeholder="https://example.com/signup" />
        ) : (
          <Card tint={c.surfaceAlt}>
            <T v="caption">Families sign up (and pay the price above per kid, if it costs money) inside Freerange. You see who’s coming under Rosters, with kids’ first names and ages, and mark attendance there: their hours land in each family’s records.</T>
          </Card>
        )}
      </Section>

      <Section title="Suggested subject hours (optional)" subtitle="Families can count time here toward subjects in their records. Pick up to 6; they split evenly, and you can change the percents.">
        <Row wrap gap={6}>
          {SPLIT_SUBJECTS.map((s) => (
            <Chip key={s} role="checkbox" label={`${SUBJECTS[s].icon} ${SUBJECTS[s].label}`} selected={chosen.includes(s)} onPress={() => toggleSubject(s)} />
          ))}
        </Row>
        {d.subjectSplit.length ? (
          <Row wrap gap={space.md}>
            {d.subjectSplit.map((s, i) => (
              <View key={s.subject} style={{ width: 140 }}>
                <Field
                  label={`${SUBJECTS[s.subject].label} %`}
                  keyboardType="number-pad"
                  maxLength={3}
                  value={String(s.percent)}
                  onChangeText={(t) => set({ subjectSplit: d.subjectSplit.map((x, j) => (j === i ? { ...x, percent: Number(t.replace(/\D/g, '') || 0) } : x)) })}
                />
              </View>
            ))}
          </Row>
        ) : null}
      </Section>

      {error ? <T color={c.danger}>{error}</T> : null}
      <Actions style={{ marginTop: space.lg }} align="space-between">
        {!isNew ? (
          <ConfirmButton title="Delete program" question={`Delete “${d.title}”?`} confirm="Delete" body="It comes off the public list right away. This can’t be undone." onConfirm={async () => { await deleteProgram(id).catch((e) => setError(e instanceof Error ? e.message : String(e))); router.replace('/organizer'); }} />
        ) : <View />}
        <Button title={isNew ? 'Save draft' : 'Save'} loading={busy} disabled={problems.length > 0} reason={`Still needed: ${problems.join(', ')}`} onPress={save} />
      </Actions>
      {isNew ? <T v="caption" muted style={{ marginTop: space.sm }}>Saving keeps it as a draft. List it from your Programs page when it’s ready.</T> : null}
    </Screen>
  );
}
