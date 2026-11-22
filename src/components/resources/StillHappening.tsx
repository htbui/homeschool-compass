import { useState } from 'react';

import { todayKey } from '@/lib/dates';
import { confirmedLabel, type PlanProgram } from '@/lib/resources/programsView';
import { confirmStillHappening, resourcesLive } from '@/services/resourcesApi';
import { useStore } from '@/store/useStore';
import { Button, Card, Row, T, useColors } from '@/ui';

/** Ask a family that uses a program whether it's still happening, then refresh it, or offer to take it out of the plan. */
export async function answerStillHappening(plan: PlanProgram, still: boolean) {
  const s = useStore.getState();
  const now = new Date().toISOString();
  if (plan.source === 'mine') {
    const entry = s.familyPrograms.find((p) => p.id === plan.programId);
    if (entry && still) s.upsertFamilyProgram({ ...entry, lastConfirmedAt: now });
    if (entry?.shared?.id && resourcesLive()) await confirmStillHappening(entry.shared.id, still).catch(() => {});
  } else if (resourcesLive()) await confirmStillHappening(plan.programId, still);
  s.updatePlanProgram(plan.id, still ? { lastConfirmedAt: now, stillAskedAt: now } : { stillAskedAt: now });
}

export function StillHappening({ plan }: { plan: PlanProgram }) {
  const c = useColors();
  const [no, setNo] = useState(false);
  const [error, setError] = useState('');
  const answer = (still: boolean) =>
    answerStillHappening(plan, still)
      .then(() => setNo(!still))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  if (no) {
    return (
      <Card tint={c.accentSoft} label={`${plan.title} isn’t happening`}>
        <T>Thanks. We’ll let {plan.source === 'mine' ? 'you know if anything changes' : 'the organizer and our reviewers know'}. Take “{plan.title}” out of your plan?</T>
        <Row wrap gap={6}>
          <Button size="sm" kind="danger" title="Remove from my plan" onPress={() => useStore.getState().removePlanProgram(plan.id)} />
          <Button size="sm" kind="ghost" title="Keep it for now" onPress={() => setNo(false)} />
        </Row>
      </Card>
    );
  }
  return (
    <Card tint={c.primarySoft} label={`Still happening: ${plan.title}`}>
      <T v="heading">{plan.icon} Is “{plan.title}” still happening?</T>
      <T v="caption" muted>{confirmedLabel(plan.lastConfirmedAt, todayKey())}. Your answer keeps it fresh for other families too.</T>
      {error ? <T v="caption" color={c.danger}>{error}</T> : null}
      <Row wrap gap={6}>
        <Button size="sm" title="Yes, still happening" onPress={() => answer(true)} />
        <Button size="sm" kind="secondary" title="No, it stopped" onPress={() => answer(false)} />
        <Button size="sm" kind="ghost" title="Ask me later" onPress={() => useStore.getState().updatePlanProgram(plan.id, { stillAskedAt: new Date().toISOString() })} />
      </Row>
    </Card>
  );
}
