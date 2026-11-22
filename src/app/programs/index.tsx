import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { AccountNote } from '@/components/AccountNote';
import { OrganizerBadges } from '@/components/OrganizerBadges';
import { getStateLaw } from '@/lib/states';
import { costLabel, programAges, programPlace, scheduleLabel, type PublicProgram } from '@/lib/programs';
import { cloudEnabled } from '@/services/cloud';
import { browsePrograms } from '@/services/organizerApi';
import { useStore } from '@/store/useStore';
import { Card, Chip, Empty, Row, Screen, space, Stack, T, useColors } from '@/ui';

/**
 * Programs near you: classes, clubs and camps listed by verified organizers. A simple browse
 * until the Resources tab arrives (it will reuse browse_programs()).
 */
export default function Programs() {
  const c = useColors();
  const home = useStore((s) => s.family?.stateCode);
  const [state, setState] = useState<string | undefined>(home || undefined);
  const [list, setList] = useState<PublicProgram[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!cloudEnabled) return;
    let alive = true;
    browsePrograms(state)
      .then((l) => alive && setList(l))
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [state]);

  if (!cloudEnabled) {
    return (
      <Screen edges={[]}>
        <Empty icon="📣" title="Programs near you" body="Classes, clubs and camps from local organizers." action={<AccountNote v="body" signIn="" deviceOnly="Programs come from organizers on Freerange, so they show only in the version with accounts." />} />
      </Screen>
    );
  }
  const law = state ? getStateLaw(state) : undefined;
  return (
    <Screen edges={[]}>
      <T muted>Classes, clubs and camps from local organizers. Each badge says exactly what Freerange checked.</T>
      {home ? (
        <Row wrap gap={6} style={{ marginTop: space.sm }}>
          <Chip role="radio" label={getStateLaw(home)?.name ?? home} selected={state === home} onPress={() => { setList(null); setState(home); }} />
          <Chip role="radio" label="Everywhere" selected={!state} onPress={() => { setList(null); setState(undefined); }} />
        </Row>
      ) : null}
      {error ? <T color={c.danger}>{error}</T> : null}
      {list === null ? (
        <T muted style={{ marginTop: space.md }}>Loading…</T>
      ) : list.length === 0 ? (
        <Empty icon="🗓️" title={law ? `No programs in ${law.name} yet` : 'No programs yet'} body="Run a class or club? Add the organizer role in Settings → Your roles and list it." />
      ) : (
        <Stack style={{ marginTop: space.md }}>
          {list.map((p) => (
            <Card key={p.id} onPress={() => router.push({ pathname: '/programs/[id]', params: { id: p.id } })} label={p.title}>
              <T v="heading">{p.title}</T>
              <T v="caption" muted>by {p.organizerName}</T>
              <OrganizerBadges badges={p.organizerBadges} />
              <T v="caption">{programAges(p.ageMin, p.ageMax)} · {scheduleLabel(p.schedule)}</T>
              <T v="caption" muted>{programPlace(p)} · {costLabel(p)}</T>
            </Card>
          ))}
        </Stack>
      )}
    </Screen>
  );
}
