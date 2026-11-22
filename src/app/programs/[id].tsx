import * as WebBrowser from 'expo-web-browser';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { OrganizerBadges } from '@/components/OrganizerBadges';
import { formatDate, localDateKey } from '@/lib/dates';
import { placeLine } from '@/lib/organizer';
import { costLabel, programAges, programPlace, scheduleLabel, splitLabel, type PublicProgram } from '@/lib/programs';
import { organizerPage, publicProgram, type OrganizerPage } from '@/services/organizerApi';
import { Button, Card, Empty, Screen, Section, space, Stack, T, useColors } from '@/ui';

/** One program as families see it, with its organizer's public page and badges. */
export default function ProgramDetail() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [p, setP] = useState<PublicProgram | null | undefined>();
  const [org, setOrg] = useState<OrganizerPage>();
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    publicProgram(id)
      .then(async (prog) => {
        if (!alive) return;
        setP(prog ?? null);
        if (prog) setOrg(await organizerPage(prog.organizerId));
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [id]);

  if (error) return <Screen edges={[]}><T color={c.danger}>{error}</T></Screen>;
  if (p === undefined) return <Screen edges={[]}><T muted>Loading…</T></Screen>;
  if (p === null) return <Screen edges={[]}><Empty icon="🗓️" title="This program isn’t listed" body="It may have been paused or removed by its organizer." /></Screen>;

  const openSignup = () => {
    if (Platform.OS === 'web') window.open(p.signupUrl, '_blank', 'noopener');
    else WebBrowser.openBrowserAsync(p.signupUrl);
  };
  return (
    <Screen edges={[]}>
      <T v="display">{p.title}</T>
      <T muted>by {p.organizerName}</T>
      <OrganizerBadges badges={p.organizerBadges} />
      <Card style={{ marginTop: space.md }}>
        <Stack gap={space.xs}>
          <T>🧒 {programAges(p.ageMin, p.ageMax)}</T>
          <T>🗓️ {scheduleLabel(p.schedule)}</T>
          {p.schedule.kind !== 'flexible' && p.schedule.notes ? <T v="caption" muted>{p.schedule.notes}</T> : null}
          <T>📍 {programPlace(p)}</T>
          <T>💵 {costLabel(p)}</T>
          {p.subjectSplit.length ? <T>📚 Suggested hours: {splitLabel(p.subjectSplit)}</T> : null}
        </Stack>
      </Card>
      {p.description ? <T style={{ marginTop: space.md }}>{p.description}</T> : null}
      <Section title="Sign up">
        {p.signupMode === 'external_link' && p.signupUrl ? (
          <>
            <Button title="Sign up on the organizer’s site ↗" onPress={openSignup} />
            <T v="caption" muted>Opens {p.signupUrl.replace(/^https?:\/\//, '').split('/')[0]}. Sign-ups and payments there are between you and the organizer.</T>
          </>
        ) : (
          <T muted>Sign-ups in Freerange open soon.</T>
        )}
      </Section>
      {org ? (
        <Section title={`About ${org.displayName}`}>
          {org.bio ? <T>{org.bio}</T> : null}
          <T v="caption" muted>{placeLine(org.place)}</T>
          {org.website ? <T v="caption" muted>{org.website}</T> : null}
        </Section>
      ) : null}
      <T v="caption" muted style={{ marginTop: space.lg }}>Organizer last confirmed these details {formatDate(localDateKey(p.lastConfirmedAt), { month: 'short', day: 'numeric', year: 'numeric' })}. Always meet in public, and stay with your kids until you know the program.</T>
    </Screen>
  );
}
