import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { needsAccount } from '@/components/AccountNote';
import { CommunitySwitcher } from '@/components/CommunitySwitcher';
import { LiveCommunity } from '@/components/community/LiveCommunity';
import { useMeetupTips } from '@/components/community/SafetyTips';
import { VerifiedBadge } from '@/components/community/VerifiedBadge';
import { NotificationBell } from '@/components/NotificationBell';
import { agesLabel, eventWhen, knownPlace, matchFamilies, SAMPLE_FAMILIES } from '@/lib/community';
import { addDays, formatUsDate, todayKey } from '@/lib/dates';
import { parseCount } from '@/lib/parse';
import { PHILOSOPHY_INFO } from '@/lib/quiz';
import type { Philosophy } from '@/lib/types';
import { cloudEnabled } from '@/services/cloud';
import { useAccount } from '@/store/useAccount';
import { useStore } from '@/store/useStore';
import { Button, Card, Chip, DateField, Field, MoneyField, Pill, Row, Screen, Section, Segmented, Sheet, space, Stack, T, TimeField, useColors } from '@/ui';

type Tab = 'families' | 'coops' | 'events' | 'swap';
const RADII = [2, 5, 10, 25, 50];
const AGE_BANDS = [
  { label: 'Any age', min: undefined, max: undefined },
  { label: '4–7', min: 4, max: 7 },
  { label: '8–11', min: 8, max: 11 },
  { label: '12+', min: 12, max: 18 },
];

export default function CommunityHub() {
  const live = useAccount((s) => cloudEnabled && !!s.userId && !!s.familyId && !s.conflict);
  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="display">Community</T>
        <NotificationBell />
      </Row>
      <T muted>Local families, co-ops, and field trips. Exact addresses are never shared — only distance bands.</T>
      <View style={{ marginTop: space.md }}>
        <CommunitySwitcher value="people" />
      </View>
      {/* Organizers' programs live in Resources → Find & join. */}
      <Card onPress={() => router.navigate({ pathname: '/resources', params: { part: 'find' } })} label="Programs near you" style={{ marginTop: space.md }}>
        <T v="heading">📣 Programs near you ›</T>
        <T v="caption" muted>Classes, clubs and camps from local organizers, with what Freerange checked about each. In Resources, with benefits for your state.</T>
      </Card>
      {live ? <LiveCommunity /> : <PreviewCommunity />}
    </Screen>
  );
}

/** Sample network shown until the family signs in to the Freerange service. */
function PreviewCommunity() {
  const c = useColors();
  const [tab, setTab] = useState<Tab>('families');
  const family = useStore((s) => s.family)!;
  const coops = useStore((s) => s.coops);
  const events = useStore((s) => s.events);
  const { toggleCoop, addCoop, toggleEvent, addEvent } = useStore.getState();

  const [radius, setRadius] = useState(10);
  const [ageBand, setAgeBand] = useState(0);
  const [philosophy, setPhilosophy] = useState<Philosophy | undefined>();
  const [connected, setConnected] = useState<Set<string>>(new Set());
  const matches = useMemo(
    () => matchFamilies(SAMPLE_FAMILIES, { maxMiles: radius, ageMin: AGE_BANDS[ageBand].min, ageMax: AGE_BANDS[ageBand].max, philosophy }, family.interests),
    [radius, ageBand, philosophy, family.interests],
  );

  const [newCoop, setNewCoop] = useState(false);
  const [newEvent, setNewEvent] = useState(false);
  const tips = useMeetupTips();

  return (
    <>
      <Card tint={c.accentSoft} style={{ marginTop: space.md }}>
        <T v="caption">
          🧪 Preview: you&apos;re seeing a sample network, saved only on this device.{' '}
          {cloudEnabled ? 'Sign in to meet real families, co-ops, and field trips near you.' : 'The live community turns on when this app is connected to the Freerange service.'}
        </T>
        {cloudEnabled ? (
          <Row>
            <Button size="sm" title="Sign in or create an account" onPress={() => router.push('/account')} />
          </Row>
        ) : null}
      </Card>
      <View style={{ marginTop: space.lg }}>
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'families', label: '👪 Families' },
            { value: 'coops', label: '🏫 Co-ops' },
            { value: 'events', label: '🚌 Field trips' },
            { value: 'swap', label: '📦 Swap' },
          ]}
        />
      </View>

      {tab === 'families' ? (
        <Section title="Family finder" subtitle="Filter by distance, kid ages, and approach.">
          <Row wrap gap={6}>
            {RADII.map((r) => (
              <Chip key={r} label={`${r} mi`} selected={radius === r} onPress={() => setRadius(r)} />
            ))}
          </Row>
          <Row wrap gap={6}>
            {AGE_BANDS.map((a, i) => (
              <Chip key={a.label} label={a.label} selected={ageBand === i} onPress={() => setAgeBand(i)} />
            ))}
          </Row>
          <Row wrap gap={6}>
            <Chip label="Any style" selected={!philosophy} onPress={() => setPhilosophy(undefined)} />
            {(Object.keys(PHILOSOPHY_INFO) as Philosophy[]).map((p) => (
              <Chip key={p} label={`${PHILOSOPHY_INFO[p].emoji} ${PHILOSOPHY_INFO[p].label}`} selected={philosophy === p} onPress={() => setPhilosophy(p)} />
            ))}
          </Row>
          <Stack gap={space.sm}>
            {matches.length === 0 ? <T muted>No families match — try a wider radius.</T> : null}
            {matches.map((f) => (
              <Card key={f.id}>
                <Row style={{ justifyContent: 'space-between' }} wrap>
                  <Row wrap gap={6} style={{ flex: 1 }}>
                    <T v="heading">{f.displayName}</T>
                    {f.verified ? <VerifiedBadge /> : null}
                  </Row>
                  <Row gap={6}>
                    <Pill text="Sample family" tone="accent" />
                    <Pill text={f.band} />
                  </Row>
                </Row>
                <T v="caption" muted>Kids: {f.kidAges.join(', ')} · {f.philosophies.map((p) => PHILOSOPHY_INFO[p].label).join(', ')}</T>
                <Row wrap gap={6}>
                  {f.interests.map((i) => (
                    <Pill key={i} text={i} bg={family.interests.includes(i) ? c.primarySoft : undefined} />
                  ))}
                </Row>
                {connected.has(f.id) ? (
                  // A sample family can't get a request: say so instead of pretending it was sent.
                  <T v="caption" color={c.accentInk} accessibilityLiveRegion="polite">
                    🧪 This is a sample family, so no request is sent. {needsAccount('Sign in to connect with real families near you.', 'The live community turns on when this app is connected to the Freerange service.')}
                  </T>
                ) : (
                  <Row>
                    <Button size="sm" title="Request to connect" onPress={() => setConnected(new Set([...connected, f.id]))} />
                  </Row>
                )}
              </Card>
            ))}
          </Stack>
        </Section>
      ) : null}

      {tab === 'coops' ? (
        <Section title="Co-ops & pods" action={<Button size="sm" icon="＋" title="Start one" onPress={() => setNewCoop(true)} />}>
          <Stack gap={space.sm}>
            {coops.map((co) => (
              <Card key={co.id} tint={co.joined ? c.primarySoft : undefined}>
                <Row style={{ justifyContent: 'space-between' }} wrap>
                  <T v="heading" style={{ flex: 1 }}>{co.name}</T>
                  <Pill text={co.meets} />
                </Row>
                <T>{co.description}</T>
                <T v="caption" muted>{co.members.length} families · {co.members.join(', ')}</T>
                {co.joined ? (
                  <View style={{ gap: 2 }}>
                    <T v="label">Rotating duties</T>
                    {co.duties.map((d) => (
                      <T key={d.label} v="caption">• {d.label}: {d.family}</T>
                    ))}
                  </View>
                ) : null}
                <Row>
                  <Button size="sm" kind={co.joined ? 'secondary' : 'primary'} title={co.joined ? 'Leave' : 'Join (preview)'} onPress={() => toggleCoop(co.id)} />
                </Row>
                {co.joined ? <T v="caption" muted>🧪 Preview: joined on this device only. No one else sees it.</T> : null}
              </Card>
            ))}
          </Stack>
        </Section>
      ) : null}

      {tab === 'events' ? (
        <Section title="Upcoming field trips & meetups" action={<Button size="sm" icon="＋" title="Organize" onPress={() => setNewEvent(true)} />}>
          <Stack gap={space.sm}>
            {[...events].sort((a, b) => a.date.localeCompare(b.date)).map((e) => (
              <Card key={e.id} tint={e.going ? c.primarySoft : undefined}>
                <Row style={{ justifyContent: 'space-between' }} wrap>
                  <T v="heading" style={{ flex: 1 }}>{e.title}</T>
                  <Pill text={eventWhen(e.date, e.time)} />
                </Row>
                <T v="caption" muted>{[knownPlace(e.location) && `📍 ${knownPlace(e.location)}`, agesLabel(e.ages), `Host ${e.host}`, e.costPerKid ? `$${e.costPerKid}/kid` : 'Free'].filter(Boolean).join(' · ')}</T>
                {e.details ? <T v="caption">{e.details}</T> : null}
                <T v="caption">{e.rsvps}/{e.capacity} going{e.rsvps >= 10 && e.costPerKid ? ' · group discount likely' : ''}</T>
                <Row wrap>
                  <Button size="sm" kind={e.going ? 'secondary' : 'primary'} title={e.going ? "Can't make it" : 'RSVP'} disabled={!e.going && e.rsvps >= e.capacity} onPress={() => (e.going ? toggleEvent(e.id, 'going') : tips.beforeMeetup(() => toggleEvent(e.id, 'going')))} />
                  {e.going ? <Button size="sm" kind="ghost" title={e.carpool ? '🚗 In carpool pool ✓' : '🚗 Join carpool matching'} onPress={() => toggleEvent(e.id, 'carpool')} /> : null}
                </Row>
              </Card>
            ))}
          </Stack>
        </Section>
      ) : null}

      {tab === 'swap' ? (
        <Section title="Curriculum swap" subtitle="Used books, manipulatives, and lab gear from other families.">
          <Card tint={c.primarySoft}>
            <T v="heading">📦 Swaps now live in the Marketplace</T>
            <T>Browse used curricula from other families, or list your own, alongside new curricula from publishers — with reviews, grade filters, and one-tap “add to plan”.</T>
            <Row wrap>
              <Button title="Browse used curricula" onPress={() => router.push({ pathname: '/market', params: { used: '1' } })} />
              <Button kind="secondary" title="Sell something" onPress={() => router.push({ pathname: '/market', params: { view: 'selling' } })} />
            </Row>
          </Card>
        </Section>
      ) : null}

      {tab === 'events' ? (
        <Row style={{ marginTop: space.sm }}>
          <Button size="sm" kind="ghost" icon="🛟" title="Meetup safety tips" onPress={tips.show} />
        </Row>
      ) : null}
      {tips.element}
      <CoopSheet visible={newCoop} onClose={() => setNewCoop(false)} onSave={(name, description, meets) => { addCoop({ name, description, meets, duties: [{ label: 'Organizer', family: family.parentName }] }); setNewCoop(false); }} />
      <EventSheet visible={newEvent} onClose={() => setNewEvent(false)} onSave={(e) => { addEvent({ ...e, host: family.parentName }); setNewEvent(false); }} />
    </>
  );
}

function CoopSheet({ visible, onClose, onSave }: { visible: boolean; onClose: () => void; onSave: (name: string, description: string, meets: string) => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [meets, setMeets] = useState('');
  return (
    <Sheet visible={visible} onClose={onClose} title="Start a co-op">
      <Field label="Name" value={name} onChangeText={setName} />
      <Field label="Description" multiline value={description} onChangeText={setDescription} />
      <Field label="Meets" value={meets} onChangeText={setMeets} placeholder="Wednesdays 10 AM" />
      <Button title="Create" disabled={!name.trim()} onPress={() => onSave(name.trim(), description.trim(), meets.trim() || 'TBD')} />
    </Sheet>
  );
}

function EventSheet({ visible, onClose, onSave }: { visible: boolean; onClose: () => void; onSave: (e: { title: string; date: string; time: string; details?: string; location: string; ages: string; costPerKid: number; capacity: number }) => void }) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState<string | undefined>(addDays(todayKey(), 7));
  const [time, setTime] = useState<string | undefined>();
  const [details, setDetails] = useState('');
  const [location, setLocation] = useState('');
  const [ages, setAges] = useState('All ages');
  const [cost, setCost] = useState<number | undefined>(0);
  const [capacity, setCapacity] = useState('20');
  const cap = parseCount(capacity);
  const missing = [!title.trim() && 'a title', !date && 'a valid upcoming date', !time && 'a start time', !location.trim() && 'a public meeting place', cost === undefined && 'a cost (0 for free)', !cap && 'capacity'].filter(Boolean);
  return (
    <Sheet visible={visible} onClose={onClose} title="Organize a field trip">
      <Field label="Title" value={title} onChangeText={setTitle} />
      <DateField label="Date" value={date} onChange={setDate} example={formatUsDate(addDays(todayKey(), 7))} validate={(d) => (d < todayKey() ? 'Pick today or a future date' : undefined)} />
      <TimeField label="Start time" value={time} onChange={setTime} example="10:00 AM" required />
      <Field label="Location (public meeting place)" value={location} onChangeText={setLocation} example="City park, north pavilion" />
      <Field label="Ages" value={ages} onChangeText={setAges} />
      <Row gap={space.md} align="flex-start">
        <View style={{ flex: 1 }}><MoneyField label="Cost per kid ($)" value={cost} onChange={setCost} example="0" /></View>
        <View style={{ flex: 1 }}><Field label="Capacity" keyboardType="number-pad" value={capacity} onChangeText={setCapacity} /></View>
      </Row>
      <Field label="Details (optional)" multiline value={details} onChangeText={(t) => setDetails(t.slice(0, 1000))} example="Bring a packed lunch. We meet by the fountain." />
      <Button
        title="Create"
        disabled={missing.length > 0}
        reason={`Still needed: ${missing.join(', ')}`}
        onPress={() => date && time && cap && onSave({ title: title.trim(), date, time, details: details.trim() || undefined, location: location.trim(), ages, costPerKid: cost ?? 0, capacity: cap })}
      />
    </Sheet>
  );
}
