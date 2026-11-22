import { router, Stack as RouterStack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { SplitEditor } from '@/components/resources/SplitEditor';
import { StatePicker } from '@/components/StatePicker';
import { todayKey, WEEKDAY_SHORT } from '@/lib/dates';
import { uid } from '@/lib/id';
import { COST_UNIT_LABEL, emptyProgram, programProblems, type CostUnit, type ProgramDraft, type ProgramSchedule } from '@/lib/programs';
import type { FamilyProgram } from '@/lib/resources/programsView';
import type { Weekday } from '@/lib/types';
import { resourcesLive, shareFamilyProgram } from '@/services/resourcesApi';
import { useStore } from '@/store/useStore';
import { Actions, Button, Chip, DateField, Field, MoneyField, Row, Screen, Section, Segmented, space, T, TimeField, useColors } from '@/ui';

const COST_UNITS: CostUnit[] = ['free', 'per_session', 'per_week', 'per_month', 'per_term', 'total'];

/**
 * A program the family goes to (a swim class, a library club, a co-op day), added by the
 * family itself. Private to the family by default; it can be shared with families nearby
 * from its page, and a moderator checks it first.
 */
export default function FamilyProgramEditor() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const family = useStore((s) => s.family);
  const existing = useStore((s) => s.familyPrograms.find((p) => p.id === id));
  const [d, setD] = useState<ProgramDraft>(() => {
    if (existing) {
      const { id: _i, createdAt: _c, lastConfirmedAt: _l, shared: _s, ...draft } = existing;
      return draft;
    }
    return { ...emptyProgram(todayKey(), { stateCode: family?.stateCode ?? '', zip: family?.zip ?? '' }), ageMin: 0, ageMax: undefined, signupMode: 'none' };
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!isNew && !existing) return <Screen edges={[]}><T muted>That entry isn’t on this device.</T></Screen>;
  const set = (p: Partial<ProgramDraft>) => setD({ ...d, ...p });
  const sched = d.schedule;
  const setSched = (s: ProgramSchedule) => set({ schedule: s });
  const problems = programProblems(d);
  const switchKind = (k: ProgramSchedule['kind']) => {
    const start = sched.kind === 'flexible' ? '09:00' : sched.start;
    const end = sched.kind === 'flexible' ? '10:00' : sched.end;
    const notes = sched.notes ?? '';
    if (k === 'weekly') setSched({ kind: 'weekly', days: [], start, end, startsOn: todayKey(), every: 1, notes });
    else if (k === 'once') setSched({ kind: 'once', date: todayKey(), start, end, notes });
    else setSched({ kind: 'flexible', notes });
  };

  const save = async () => {
    setBusy(true);
    setError('');
    const now = new Date().toISOString();
    const entry: FamilyProgram = { ...d, signupMode: d.signupMode === 'in_app' ? 'none' : d.signupMode, id: existing?.id ?? uid('fp'), createdAt: existing?.createdAt ?? now, lastConfirmedAt: now, shared: existing?.shared };
    useStore.getState().upsertFamilyProgram(entry);
    try {
      // A shared copy follows the edits (and goes back to a moderator if what families read changed).
      if (entry.shared && resourcesLive()) useStore.getState().upsertFamilyProgram({ ...entry, shared: await shareFamilyProgram(entry) });
      router.replace({ pathname: '/programs/[id]', params: { id: entry.id } });
    } catch (e) {
      setError(`Saved on this device, but the shared copy didn’t update: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={[]}>
      <RouterStack.Screen options={{ title: isNew ? 'Add a program' : 'Edit your program' }} />
      <T muted>A class, club or co-op your family goes to. It stays private to your family unless you share it.</T>
      <Section title="The program">
        <Field label="Program name" value={d.title} onChangeText={(title) => set({ title })} placeholder="Saturday soccer" maxLength={120} />
        <Field label="Notes (optional)" value={d.description} onChangeText={(description) => set({ description })} multiline maxLength={4000} placeholder="Coach Sam; bring shin guards." />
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
        <Segmented<ProgramSchedule['kind']> value={sched.kind} onChange={switchKind} options={[{ value: 'weekly', label: 'Every week' }, { value: 'once', label: 'One date' }, { value: 'flexible', label: 'Flexible' }]} />
        {sched.kind === 'weekly' ? (
          <>
            <T v="label">Days</T>
            <Row wrap gap={6}>
              {WEEKDAY_SHORT.map((label, i) => (
                <Chip key={label} role="checkbox" label={label} selected={sched.days.includes(i as Weekday)} onPress={() => setSched({ ...sched, days: sched.days.includes(i as Weekday) ? sched.days.filter((x) => x !== i) : [...sched.days, i as Weekday].sort() })} />
              ))}
            </Row>
            <Segmented<'1' | '2'> value={String(sched.every ?? 1) === '2' ? '2' : '1'} onChange={(v) => setSched({ ...sched, every: Number(v) as 1 })} options={[{ value: '1', label: 'Every week' }, { value: '2', label: 'Every 2 weeks' }]} />
          </>
        ) : null}
        {sched.kind !== 'flexible' ? (
          <Row gap={space.md} align="flex-start" wrap>
            {sched.kind === 'once' ? (
              <View style={{ flex: 1, minWidth: 180 }}><DateField label="Date" value={sched.date} onChange={(date) => date && setSched({ ...sched, date })} /></View>
            ) : null}
            <View style={{ flex: 1, minWidth: 140 }}><TimeField label="Starts" value={sched.start} onChange={(start) => start && setSched({ ...sched, start })} /></View>
            <View style={{ flex: 1, minWidth: 140 }}><TimeField label="Ends" value={sched.end} onChange={(end) => end && setSched({ ...sched, end })} /></View>
          </Row>
        ) : (
          <Field label="When it happens" value={sched.notes} onChangeText={(notes) => setSched({ kind: 'flexible', notes })} maxLength={300} placeholder="Most Tuesday afternoons" />
        )}
        {sched.kind === 'weekly' ? (
          <Row gap={space.md} align="flex-start" wrap>
            <View style={{ flex: 1, minWidth: 180 }}><DateField label="First date" value={sched.startsOn} onChange={(startsOn) => startsOn && setSched({ ...sched, startsOn })} /></View>
            <View style={{ flex: 1, minWidth: 180 }}><DateField label="Last date (optional)" value={sched.endsOn} onChange={(endsOn) => setSched({ ...sched, endsOn })} /></View>
          </Row>
        ) : null}
      </Section>

      <Section title="Where" subtitle="A public place, or the area it serves. If you share it, only a public place’s address is shown.">
        <Segmented<ProgramDraft['locationKind']> value={d.locationKind} onChange={(locationKind) => set({ locationKind })} options={[{ value: 'public_place', label: 'A public place' }, { value: 'service_area', label: 'Comes to us' }]} />
        {d.locationKind === 'public_place' ? (
          <>
            <Field label="Place" value={d.locationName} onChangeText={(locationName) => set({ locationName })} placeholder="City Park field 3" maxLength={120} />
            <Field label="Address (optional)" value={d.locationAddress} onChangeText={(locationAddress) => set({ locationAddress })} maxLength={200} />
          </>
        ) : (
          <Field label="Area it serves" value={d.serviceArea} onChangeText={(serviceArea) => set({ serviceArea })} placeholder="North Denver" maxLength={200} />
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
      </Section>

      <Section title="Sign-up (optional)">
        <Segmented<'none' | 'external_link'> value={d.signupMode === 'external_link' ? 'external_link' : 'none'} onChange={(signupMode) => set({ signupMode })} options={[{ value: 'none', label: 'No sign-up page' }, { value: 'external_link', label: 'The organizer’s sign-up page' }]} />
        {d.signupMode === 'external_link' ? <Field label="Sign-up page" value={d.signupUrl} onChangeText={(signupUrl) => set({ signupUrl })} autoCapitalize="none" keyboardType="url" placeholder="https://example.com/signup" /> : null}
      </Section>

      <Section title="Count the hours toward" subtitle="Hours count only after you confirm each session.">
        <SplitEditor value={d.subjectSplit} onChange={(subjectSplit) => set({ subjectSplit })} />
      </Section>

      {existing?.shared ? <T v="caption" muted>This program is shared: changing its name, notes, place or link sends it back to a moderator first.</T> : null}
      {error ? <T color={c.danger}>{error}</T> : null}
      <Actions style={{ marginTop: space.lg }}>
        <Button title={isNew ? 'Save program' : 'Save'} loading={busy} disabled={problems.length > 0} reason={`Still needed: ${problems.join(', ')}`} onPress={save} />
      </Actions>
    </Screen>
  );
}
