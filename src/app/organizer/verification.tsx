import * as DocumentPicker from 'expo-document-picker';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { OrganizerBadges } from '@/components/OrganizerBadges';
import { formatDate, todayKey } from '@/lib/dates';
import { CREDENTIAL_INFO, CREDENTIAL_KINDS, CREDENTIAL_STATE_LABEL, credentialState, latestByKind, type Credential, type CredentialKind } from '@/lib/organizer';
import { MAX_CREDENTIAL_MB, myCredentials, organizerStatus, submitCredential, VENDOR_ORGANIZER_ID_CHECK, withdrawCredential, type OrganizerStatus, type PickedFile } from '@/services/organizerApi';
import { Actions, Button, Card, DateField, Field, Pill, Row, Screen, Section, space, Stack, T, useColors } from '@/ui';

const day = (d: string) => formatDate(d, { month: 'short', day: 'numeric', year: 'numeric' });

/**
 * Verification, tier by tier. Each badge names exactly what was checked. Free today: the Basic
 * tier and uploading child-safety credentials (checked by a moderator, with expiry dates).
 * ID checks through a vendor come later, paid for by the organizer (see organizerApi.ts).
 */
export default function Verification() {
  const c = useColors();
  const [status, setStatus] = useState<OrganizerStatus>();
  const [creds, setCreds] = useState<Credential[] | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(() => {
    let alive = true;
    Promise.all([organizerStatus(), myCredentials()])
      .then(([s, list]) => {
        if (!alive) return;
        setStatus(s);
        setCreds(list);
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, []);
  useFocusEffect(reload);

  const latest = latestByKind(creds ?? []);
  return (
    <Screen edges={[]}>
      <T v="display">Verification</T>
      <T muted>Families see exactly what was checked, badge by badge. Higher tiers show on every program you list.</T>
      {status ? (
        <Card style={{ marginTop: space.md }}>
          <T v="label">Your badges</T>
          <OrganizerBadges badges={status.badges} empty="No badges yet." />
        </Card>
      ) : null}
      {error ? <T color={c.danger}>{error}</T> : null}

      <Section title="1. Basic (required to list)" subtitle="Confirmed email, your real or organization name, a phone number, a public meeting place or service area, and the two agreements.">
        <Pill text={status?.basicsComplete ? '✓ Organizer basics complete' : 'Not complete yet'} tone={status?.basicsComplete ? 'success' : 'accent'} />
      </Section>

      <Section title="2. Identity verified" subtitle="A government ID and selfie check through an identity service. Needed later to take sign-ups or payments inside Freerange.">
        <Card tint={c.surfaceAlt}>
          <T v="heading">🪪 Coming soon</T>
          <T v="caption">{VENDOR_ORGANIZER_ID_CHECK ? '' : 'Not available yet. When it is, you pay the check’s fee yourself at checkout (about $1.50, shown upfront; a check that fails because of the service’s error is retried free). Your ID images stay with the identity service; Freerange keeps only the result and the date.'}</T>
        </Card>
      </Section>

      <Section title="3. Child-safety credentials (optional badges)" subtitle={`Upload proof of checks and training you’ve done elsewhere: free. A Freerange moderator checks each one; the badge shows until its expiry date. PDF or photo, up to ${MAX_CREDENTIAL_MB} MB. Only you and Freerange moderators can open these files.`}>
        {creds === null ? (
          <T muted>Loading…</T>
        ) : (
          <Stack>
            {CREDENTIAL_KINDS.map((k) => (
              <CredentialCard key={k} kind={k} current={latest[k]} onChanged={reload} />
            ))}
          </Stack>
        )}
      </Section>
    </Screen>
  );
}

function CredentialCard({ kind, current, onChanged }: { kind: CredentialKind; current?: Credential; onChanged: () => void }) {
  const c = useColors();
  const info = CREDENTIAL_INFO[kind];
  const state = current ? credentialState(current, todayKey()) : undefined;
  const needsUpload = !current || state === 'expired' || state === 'expiring' || state === 'declined' || state === 'revoked';
  const [open, setOpen] = useState(false);
  const [issuer, setIssuer] = useState('');
  const [issuedOn, setIssuedOn] = useState<string>();
  const [expiresOn, setExpiresOn] = useState<string>();
  const [file, setFile] = useState<PickedFile>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const today = todayKey();
  const missing = [issuer.trim().length < 2 && 'who issued it', !expiresOn && 'the expiry date', !file && 'the document'].filter(Boolean);

  const pick = async () => {
    setError('');
    const res = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true, base64: false });
    const a = res.canceled ? undefined : res.assets[0];
    if (!a) return;
    const size = a.size ?? a.file?.size;
    if ((size ?? 0) > MAX_CREDENTIAL_MB * 1024 * 1024) return setError(`That file is over ${MAX_CREDENTIAL_MB} MB.`);
    setFile({ uri: a.uri, name: a.name, mimeType: a.mimeType ?? a.file?.type, size });
  };
  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await submitCredential({ kind, issuer, issuedOn, expiresOn: expiresOn!, file: file! });
      setOpen(false);
      setIssuer('');
      setFile(undefined);
      setExpiresOn(undefined);
      setIssuedOn(undefined);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card tint={state === 'active' ? c.successSoft : undefined}>
      <Row wrap style={{ justifyContent: 'space-between' }}>
        <T v="heading" style={{ flex: 1 }}>{info.label}</T>
        {state ? <Pill text={CREDENTIAL_STATE_LABEL[state]} tone={state === 'active' ? 'success' : state === 'pending' ? 'neutral' : 'accent'} /> : null}
      </Row>
      {current ? (
        <T v="caption" muted>
          {current.issuer} · expires {day(current.expiresOn)}{current.fileName ? ` · ${current.fileName}` : ''}
        </T>
      ) : (
        <T v="caption" muted>{info.hint}</T>
      )}
      {current?.decisionNote && (state === 'declined' || state === 'revoked') ? <T v="caption" color={c.dangerInk}>Moderator’s note: {current.decisionNote}</T> : null}
      {!open ? (
        <Row wrap style={{ justifyContent: 'flex-end' }}>
          {current && (state === 'pending' || state === 'active' || state === 'expiring') ? <Button size="sm" kind="ghost" title="Withdraw" onPress={() => withdrawCredential(current.id).then(onChanged, (e) => setError(String(e?.message ?? e)))} /> : null}
          {needsUpload || state === 'pending' ? <Button size="sm" kind="secondary" title={current ? 'Upload a new one' : 'Upload'} accessibilityLabel={`Upload ${info.label}`} onPress={() => setOpen(true)} /> : null}
        </Row>
      ) : (
        <Stack gap={space.sm}>
          <Field label="Issued by" value={issuer} onChangeText={setIssuer} placeholder={info.issuerExample} maxLength={120} />
          <Row gap={space.md} align="flex-start" wrap>
            <View style={{ flex: 1, minWidth: 180 }}>
              <DateField label="Issued on (optional)" value={issuedOn} onChange={setIssuedOn} validate={(d) => (d > today ? 'Can’t be in the future' : undefined)} />
            </View>
            <View style={{ flex: 1, minWidth: 180 }}>
              <DateField label="Expires on" value={expiresOn} onChange={setExpiresOn} validate={(d) => (d <= today ? 'Must be in the future' : undefined)} />
            </View>
          </Row>
          <Row wrap>
            <Button size="sm" kind="secondary" title={file ? `📎 ${file.name}` : '📎 Choose a file'} onPress={pick} />
          </Row>
          {error ? <T v="caption" color={c.danger}>{error}</T> : null}
          <Actions>
            <Button size="sm" kind="ghost" title="Cancel" onPress={() => setOpen(false)} />
            <Button size="sm" title="Send for review" loading={busy} disabled={missing.length > 0} reason={`Still needed: ${missing.join(', ')}`} onPress={send} />
          </Actions>
        </Stack>
      )}
      {!open && error ? <T v="caption" color={c.danger}>{error}</T> : null}
    </Card>
  );
}
