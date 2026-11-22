import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { PolicyCard } from '@/components/OrganizerBadges';
import { StatePicker } from '@/components/StatePicker';
import { SwitchRow } from '@/components/SwitchRow';
import { basicsMissing, CHILD_SAFETY_POLICY, CODE_OF_CONDUCT, emptyOrganizerDraft, POLICY_VERSION, type OrganizerProfileDraft } from '@/lib/organizer';
import { saveOrganizerProfile } from '@/services/organizerApi';
import { useRoles } from '@/store/useRoles';
import { Actions, Button, Card, Field, Screen, Section, Segmented, space, Stack, T, useColors } from '@/ui';

/**
 * Organizer onboarding and profile: the Basic tier needed before a program is listed publicly
 * (a real or organization name, a phone, a public meeting place or service area, and the two
 * agreements; plus a confirmed email, checked on the server).
 */
export default function OrganizerSetup() {
  const c = useColors();
  const saved = useRoles((s) => s.organizer);
  const [d, setD] = useState<OrganizerProfileDraft>(() => (saved ? { ...emptyOrganizerDraft(), ...saved } : emptyOrganizerDraft()));
  const alreadyAgreed = !!saved && saved.conductVersion === POLICY_VERSION && saved.safetyVersion === POLICY_VERSION;
  const [conduct, setConduct] = useState(alreadyAgreed);
  const [safety, setSafety] = useState(alreadyAgreed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (p: Partial<OrganizerProfileDraft>) => setD((x) => ({ ...x, ...p }));
  const missing = basicsMissing(d, { conduct, safety });

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await saveOrganizerProfile(d, { conduct: conduct && !alreadyAgreed, safety: safety && !alreadyAgreed });
      useRoles.getState().setLast('organizer');
      if (saved && router.canGoBack()) router.back();
      else router.replace('/organizer');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={[]}>
      {!saved ? (
        <Stack gap={space.sm}>
          <T v="display">📣 Become a Freerange organizer</T>
          <T muted>List classes, clubs, co-ops and camps for homeschool families. Start with the basics below; families see exactly what was checked about you, badge by badge.</T>
        </Stack>
      ) : null}

      <Section title="Who you are" subtitle="Shown on your organizer page and every program.">
        <Segmented<OrganizerProfileDraft['nameKind']> value={d.nameKind} onChange={(nameKind) => set({ nameKind })} options={[{ value: 'person', label: 'Me, by name' }, { value: 'organization', label: 'An organization' }]} />
        <Field label={d.nameKind === 'organization' ? 'Organization name' : 'Your real name'} value={d.displayName} onChangeText={(displayName) => set({ displayName })} placeholder={d.nameKind === 'organization' ? 'Rocky Mountain Nature Club' : 'Sam Rivera'} maxLength={80} />
        <Field label="About you (optional)" value={d.bio} onChangeText={(bio) => set({ bio })} multiline maxLength={1000} placeholder="Naturalist and former teacher running outdoor science for ages 6–12." />
        <Field label="Website (optional)" value={d.website} onChangeText={(website) => set({ website })} autoCapitalize="none" keyboardType="url" placeholder="example.com" />
        <Field label="Phone" value={d.phone} onChangeText={(phone) => set({ phone })} keyboardType="phone-pad" autoComplete="tel" placeholder="(303) 555-0142" hint="Private: only Freerange moderators see it, to reach you about a listing. Phone checks by text message come later." />
      </Section>

      <Section title="Where you meet" subtitle="A public place like a park, library or community center, or the area you travel to. Never a private home address.">
        <Segmented<OrganizerProfileDraft['placeKind']> value={d.placeKind} onChange={(placeKind) => set({ placeKind })} options={[{ value: 'public_place', label: 'A public meeting place' }, { value: 'service_area', label: 'A service area' }]} />
        {d.placeKind === 'public_place' ? (
          <>
            <Field label="Meeting place" value={d.placeName} onChangeText={(placeName) => set({ placeName })} placeholder="Washington Park pavilion" maxLength={120} />
            <Field label="Address or directions (optional)" value={d.placeAddress} onChangeText={(placeAddress) => set({ placeAddress })} placeholder="S Downing St & E Louisiana Ave" maxLength={200} />
          </>
        ) : (
          <Field label="Area you serve" value={d.serviceArea} onChangeText={(serviceArea) => set({ serviceArea })} placeholder="Denver metro, within 20 miles of 80202" maxLength={200} />
        )}
        <Field label="City" value={d.city} onChangeText={(city) => set({ city })} maxLength={80} />
        <View style={{ gap: 6 }}>
          <T v="label">State</T>
          <StatePicker value={d.stateCode} onChange={(stateCode) => set({ stateCode })} />
        </View>
        <Field label="ZIP code (optional)" value={d.zip} onChangeText={(zip) => set({ zip: zip.replace(/\D/g, '').slice(0, 5) })} keyboardType="number-pad" maxLength={5} />
      </Section>

      <Section title="Agreements" subtitle="Required for every organizer. Read both, then agree.">
        <PolicyCard policy={CODE_OF_CONDUCT} />
        <PolicyCard policy={CHILD_SAFETY_POLICY} />
        <Card>
          <SwitchRow label="I agree to the organizer code of conduct" value={conduct} onChange={setConduct} disabled={alreadyAgreed} />
          <SwitchRow label="I agree to the child-safety policy" value={safety} onChange={setSafety} disabled={alreadyAgreed} />
          {alreadyAgreed ? <T v="caption" muted>You agreed to the current versions.</T> : null}
        </Card>
      </Section>

      {error ? <T color={c.danger}>{error}</T> : null}
      <Actions style={{ marginTop: space.lg }}>
        <Button title={saved ? 'Save' : 'Save and continue'} loading={busy} disabled={missing.length > 0} reason={`Still needed: ${missing.join(', ')}`} onPress={save} />
      </Actions>
    </Screen>
  );
}
