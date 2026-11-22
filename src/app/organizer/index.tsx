import { router, Stack as RouterStack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { OrganizerBadges } from '@/components/OrganizerBadges';
import { RoleSwitcher } from '@/components/RoleSwitcher';
import { formatDate, localDateKey } from '@/lib/dates';
import { placeLine } from '@/lib/organizer';
import { costLabel, programActions, programAges, scheduleLabel, STATUS_LABEL, submitMessage, type Program } from '@/lib/programs';
import { confirmProgram, myPrograms, organizerStatus, pauseProgram, submitProgram, type OrganizerStatus } from '@/services/organizerApi';
import { useRoles } from '@/store/useRoles';
import { Button, Card, Empty, Pill, Row, Screen, Section, space, Stack, T, useColors } from '@/ui';

/** The organizer's home: their programs and what's needed to list them. */
export default function OrganizerHome() {
  const c = useColors();
  const profile = useRoles((s) => s.organizer);
  const [programs, setPrograms] = useState<Program[] | null>(null);
  const [status, setStatus] = useState<OrganizerStatus>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(() => {
    let alive = true;
    Promise.all([myPrograms(), organizerStatus()])
      .then(([p, s]) => {
        if (!alive) return;
        setPrograms(p);
        setStatus(s);
        setError('');
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, []);
  useFocusEffect(load);

  const act = async (p: Program, what: 'submit' | 'resume' | 'pause' | 'withdraw' | 'confirm') => {
    setBusy(`${what}:${p.id}`);
    setError('');
    setNotice('');
    try {
      if (what === 'submit' || what === 'resume') setNotice(`“${p.title}”: ${submitMessage(await submitProgram(p.id))}`);
      else if (what === 'confirm') {
        await confirmProgram(p.id);
        setNotice(`Thanks: “${p.title}” is marked as still happening.`);
      } else await pauseProgram(p.id);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy('');
    }
  };

  if (!profile) return null;
  return (
    <Screen edges={[]}>
      <RouterStack.Screen options={{ headerRight: () => <RoleSwitcher /> }} />
      <Row wrap style={{ justifyContent: 'space-between' }}>
        <Stack gap={2} style={{ flex: 1, minWidth: 220 }}>
          <T v="display">📣 {profile.displayName}</T>
          <T muted>{placeLine(profile)}</T>
        </Stack>
        <Row gap={6} wrap>
          <Button size="sm" icon="＋" title="New program" onPress={() => router.push({ pathname: '/organizer/program/[id]', params: { id: 'new' } })} />
          <Button size="sm" kind="secondary" title="Edit profile" onPress={() => router.push('/organizer/setup')} />
        </Row>
      </Row>
      {status ? (
        <Card tint={status.basicsComplete ? c.successSoft : c.accentSoft} style={{ marginTop: space.md }}>
          <T v="heading">{status.basicsComplete ? 'Organizer basics complete' : 'Finish the organizer basics to list programs'}</T>
          <OrganizerBadges badges={status.badges} />
          {!status.basicsComplete ? (
            <T v="caption">{!status.emailConfirmed ? 'Confirm your email (check your inbox for the link).' : 'Agree to the current code of conduct and child-safety policy in your profile.'}</T>
          ) : (
            <T v="caption" muted>{status.trusted ? 'Your new programs list right away.' : 'Your first two programs are checked by a Freerange moderator before they’re listed.'}</T>
          )}
          <Row wrap>
            <Button size="sm" kind="ghost" title="Add safety badges ›" onPress={() => router.navigate('/organizer/verification')} />
          </Row>
        </Card>
      ) : null}
      {notice ? <T color={c.successInk} accessibilityLiveRegion="polite" style={{ marginTop: space.sm }}>{notice}</T> : null}
      {error ? <T color={c.danger} style={{ marginTop: space.sm }}>{error}</T> : null}

      <Section title="Your programs">
        {programs === null ? (
          <T muted>Loading…</T>
        ) : programs.length === 0 ? (
          <Empty icon="🗓️" title="No programs yet" body="Add your first class, club or camp: when it meets, where, for which ages, and how families sign up." action={<Button icon="＋" title="New program" onPress={() => router.push({ pathname: '/organizer/program/[id]', params: { id: 'new' } })} />} />
        ) : (
          <Stack>
            {programs.map((p) => {
              const actions = programActions(p.status);
              const b = (what: string) => busy === `${what}:${p.id}`;
              return (
                <Card key={p.id}>
                  <Row wrap style={{ justifyContent: 'space-between' }}>
                    <T v="heading" style={{ flex: 1 }}>{p.title}</T>
                    <Pill text={STATUS_LABEL[p.status]} tone={p.status === 'published' ? 'success' : p.status === 'declined' || p.status === 'removed' ? 'danger' : 'neutral'} />
                  </Row>
                  <T v="caption" muted>{programAges(p.ageMin, p.ageMax)} · {scheduleLabel(p.schedule)} · {costLabel(p)}</T>
                  {p.reviewNote && (p.status === 'declined' || p.status === 'removed') ? <T v="caption" color={c.dangerInk}>Moderator’s note: {p.reviewNote}</T> : null}
                  <T v="caption" muted>Last confirmed {formatDate(localDateKey(p.lastConfirmedAt), { month: 'short', day: 'numeric' })}</T>
                  <Row wrap style={{ justifyContent: 'flex-end' }}>
                    {actions.includes('edit') ? <Button size="sm" kind="ghost" title="Edit" onPress={() => router.push({ pathname: '/organizer/program/[id]', params: { id: p.id } })} /> : null}
                    {p.status === 'published' ? <Button size="sm" kind="ghost" title="Still happening" loading={b('confirm')} onPress={() => act(p, 'confirm')} /> : null}
                    {actions.includes('pause') ? <Button size="sm" kind="secondary" title="Pause" loading={b('pause')} onPress={() => act(p, 'pause')} /> : null}
                    {actions.includes('withdraw') ? <Button size="sm" kind="secondary" title="Withdraw from review" loading={b('withdraw')} onPress={() => act(p, 'withdraw')} /> : null}
                    {actions.includes('resume') ? <Button size="sm" title="List again" loading={b('resume')} onPress={() => act(p, 'resume')} /> : null}
                    {actions.includes('submit') ? (
                      <Button size="sm" title={p.status === 'declined' ? 'Send again' : 'List it'} disabled={!status?.basicsComplete} reason="Finish the organizer basics first" loading={b('submit')} onPress={() => act(p, 'submit')} />
                    ) : null}
                  </Row>
                </Card>
              );
            })}
          </Stack>
        )}
      </Section>
    </Screen>
  );
}
