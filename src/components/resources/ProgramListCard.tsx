import { router } from 'expo-router';

import { OrganizerBadges } from '@/components/OrganizerBadges';
import { costLabel, programAges, programPlace, scheduleLabel, type PublicProgram } from '@/lib/programs';
import { confirmedLabel, milesBand } from '@/lib/resources/programsView';
import type { DateKey } from '@/lib/types';
import { Card, Pill, Row, T } from '@/ui';

/** A program in Find & join: what, when, where (a public place, or the area served), cost, distance, and freshness. */
export function ProgramListCard({ p, today, mine, inPlan, saved }: { p: PublicProgram; today: DateKey; mine?: { shared?: string }; inPlan?: boolean; saved?: boolean }) {
  const band = milesBand(p.miles);
  return (
    <Card onPress={() => router.push({ pathname: '/programs/[id]', params: { id: p.id } })} label={p.title}>
      <Row wrap gap={6} style={{ justifyContent: 'space-between' }}>
        <T v="heading" style={{ flex: 1, minWidth: 180 }}>{p.title}</T>
        <Row wrap gap={6}>
          {inPlan ? <Pill text="✓ In your plan" tone="success" /> : null}
          {saved ? <Pill text="★ Saved" tone="accent" /> : null}
          {band ? <Pill text={band} /> : null}
        </Row>
      </Row>
      {mine ? (
        <T v="caption" muted>Your family’s entry · {mine.shared ?? '🔒 Private: only your family sees it'}</T>
      ) : (
        <T v="caption" muted>by {p.organizerName}</T>
      )}
      {p.listerKind === 'organizer' ? <OrganizerBadges badges={p.organizerBadges} /> : null}
      <T v="caption">{programAges(p.ageMin, p.ageMax)} · {scheduleLabel(p.schedule)}</T>
      <T v="caption" muted>{programPlace(p)} · {costLabel(p)}</T>
      <T v="caption" muted>{confirmedLabel(p.lastConfirmedAt, today)}</T>
    </Card>
  );
}
