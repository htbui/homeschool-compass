import { useState } from 'react';
import { View } from 'react-native';

import { ageOn, formatClock, todayKey, WEEKDAY_SHORT } from '@/lib/dates';
import { uid } from '@/lib/id';
import { costLabel, money, scheduleLabel, splitProblem, type ProgramDraft } from '@/lib/programs';
import { addToPlanProblems, DEFAULT_FLEX, defaultIcon, listedPrice, planProgram, PROGRAM_ICONS } from '@/lib/resources/plan';
import { fitsAge, type PlanProgram } from '@/lib/resources/programsView';
import { getStateLaw } from '@/lib/states';
import type { FundingSource, SubjectShare, Weekday } from '@/lib/types';
import { useStore } from '@/store/useStore';
import { Button, Chip, Field, Row, Sheet, space, T, TimeField, useColors } from '@/ui';

import { SplitEditor } from './SplitEditor';

const TRAVEL = [0, 10, 15, 20, 30, 45];

export interface PlanTarget extends Pick<ProgramDraft, 'title' | 'schedule' | 'costCents' | 'costUnit' | 'costNotes' | 'ageMin' | 'ageMax' | 'subjectSplit'> {
  id: string;
  source: PlanProgram['source'];
  organizerName?: string;
  place: string;
  lastConfirmedAt: string;
  /** Signed up inside Freerange: these kids, and the cost is already in Expenses. */
  signup?: { id: string; childIds: string[]; paid: boolean };
}

/**
 * "Add to plan": pick kids, travel time, the subject split (starts from the organizer's
 * suggestion), and whether the cost goes in Expenses (ESA funds where the state has an ESA).
 * Weekly programs become a rhythm block on their days; one-date programs a one-off session.
 */
export function AddToPlanSheet({ target, onClose, onAdded }: { target?: PlanTarget; onClose: () => void; onAdded: (plan: PlanProgram, split: SubjectShare[]) => void }) {
  return (
    <Sheet visible={!!target} onClose={onClose} title={target ? `Add “${target.title}” to your plan` : ''}>
      {target ? <Form key={target.id} target={target} onAdded={onAdded} /> : null}
    </Sheet>
  );
}

function Form({ target: t, onAdded }: { target: PlanTarget; onAdded: (plan: PlanProgram, split: SubjectShare[]) => void }) {
  const c = useColors();
  const kids = useStore((s) => s.children);
  const family = useStore((s) => s.family);
  const today = todayKey();
  const fitting = kids.filter((k) => fitsAge(t, ageOn(k.birthdate, today))).map((k) => k.id);
  const [childIds, setChildIds] = useState<string[]>(t.signup?.childIds.length ? t.signup.childIds : fitting.length ? fitting : kids.map((k) => k.id));
  const [split, setSplit] = useState<SubjectShare[]>(t.subjectSplit);
  const [travel, setTravel] = useState(0);
  const [icon, setIcon] = useState(defaultIcon(t.subjectSplit));
  const [days, setDays] = useState<Weekday[]>([]);
  const [start, setStart] = useState<string | undefined>(DEFAULT_FLEX.start);
  const [minutes, setMinutes] = useState(String(DEFAULT_FLEX.durationMin));
  const price = listedPrice(t);
  const law = family ? getStateLaw(family.stateCode) : undefined;
  const hasEsa = !!law?.funding.some((f) => f.kind === 'esa');
  const [addCost, setAddCost] = useState(price > 0 && !t.signup?.paid);
  const [funding, setFunding] = useState<FundingSource>('out_of_pocket');
  const flexible = t.schedule.kind === 'flexible';
  const when = flexible ? { days, start: start ?? '', durationMin: Number(minutes.replace(/\D/g, '')) || 0 } : undefined;
  const problems = [
    ...addToPlanProblems({ childIds, when, split, schedule: t.schedule }).filter((p) => !p.startsWith('subject')),
    flexible && !(when!.durationMin > 0) && 'how long it lasts',
    splitProblem(split),
  ].filter((x): x is string => !!x);

  const add = () => {
    const planned = planProgram({
      program: { ...t, organizerName: t.organizerName, place: t.place, lastConfirmedAt: t.lastConfirmedAt },
      source: t.source,
      childIds: kids.filter((k) => childIds.includes(k.id)).map((k) => k.id),
      when: when ? { ...when, start: when.start } : undefined,
      travelMin: travel,
      split,
      icon,
      expense: addCost && price > 0 ? { amount: price, fundingSource: funding, esaEligible: funding === 'esa' } : undefined,
      signupId: t.signup?.id,
      today,
      ids: { plan: uid('pp'), block: uid('b'), task: () => uid('t') },
    });
    useStore.getState().addProgramToPlan(planned);
    onAdded(planned.plan, split);
  };

  return (
    <View style={{ gap: space.md }}>
      <T muted>🗓️ {scheduleLabel(t.schedule)}</T>
      <T v="label">Who’s going</T>
      <Row wrap gap={6}>
        {kids.map((k) => (
          <Chip key={k.id} role="checkbox" label={`${k.avatar} ${k.name}`} selected={childIds.includes(k.id)} onPress={() => setChildIds(childIds.includes(k.id) ? childIds.filter((x) => x !== k.id) : [...childIds, k.id])} />
        ))}
      </Row>
      {flexible ? (
        <>
          <T v="label">When you’ll go</T>
          <Row wrap gap={6}>
            {WEEKDAY_SHORT.map((label, i) => (
              <Chip key={label} role="checkbox" label={label} selected={days.includes(i as Weekday)} onPress={() => setDays(days.includes(i as Weekday) ? days.filter((d) => d !== i) : [...days, i as Weekday])} />
            ))}
          </Row>
          <Row gap={space.md} align="flex-start" wrap>
            <View style={{ flex: 1, minWidth: 140 }}><TimeField label="Starts" value={start} onChange={setStart} /></View>
            <View style={{ width: 130 }}><Field label="Minutes" keyboardType="number-pad" value={minutes} onChangeText={setMinutes} maxLength={3} /></View>
          </Row>
        </>
      ) : null}
      <T v="label">Travel time</T>
      <Row wrap gap={6}>
        {TRAVEL.map((m) => (
          <Chip key={m} role="radio" label={m ? `${m} min` : 'None'} selected={travel === m} onPress={() => setTravel(m)} />
        ))}
      </Row>
      {travel && t.schedule.kind !== 'flexible' ? <T v="caption" muted>The kids’ day says when to leave: {formatClock(leaveAt(t.schedule.start, travel))}.</T> : null}
      <T v="label">Icon</T>
      <Row wrap gap={6}>
        {PROGRAM_ICONS.map((i) => (
          <Chip key={i} role="radio" label={i} selected={icon === i} onPress={() => setIcon(i)} />
        ))}
      </Row>
      <T v="label">Count the hours toward</T>
      <T v="caption" muted>Hours count only after you (or the organizer) confirm the kids went.</T>
      <SplitEditor value={split} onChange={setSplit} suggested={t.subjectSplit} />
      {price > 0 && !t.signup?.paid ? (
        <>
          <Chip role="checkbox" label={`💵 Add ${money(t.costCents)} (${costLabel(t)}) to Expenses`} selected={addCost} onPress={() => setAddCost(!addCost)} />
          {addCost && hasEsa ? (
            <Row wrap gap={6}>
              <Chip role="radio" label="Out of pocket" selected={funding === 'out_of_pocket'} onPress={() => setFunding('out_of_pocket')} />
              <Chip role="radio" label={`ESA funds (${law?.funding.find((f) => f.kind === 'esa')?.name ?? 'ESA'})`} selected={funding === 'esa'} onPress={() => setFunding('esa')} />
            </Row>
          ) : null}
          {addCost && funding === 'esa' ? <T v="caption" muted>Marked ESA-eligible. Check your ESA’s rules: some only pay approved vendors.</T> : null}
        </>
      ) : null}
      {problems.length ? <T v="caption" color={c.textMuted}>Still needed: {problems.join(', ')}</T> : null}
      <Button title="Add to plan" disabled={problems.length > 0} reason={`Still needed: ${problems.join(', ')}`} onPress={add} />
    </View>
  );
}

const leaveAt = (start: string, travel: number) => {
  const [h, m] = start.split(':').map(Number);
  const t = Math.max(0, h * 60 + m - travel);
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};
