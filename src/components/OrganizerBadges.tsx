import { useState } from 'react';
import { View } from 'react-native';

import { BADGE_ICON, BADGE_LABEL, badgeList, type Policy } from '@/lib/organizer';
import { Button, Card, Pill, Row, space, Stack, T, useColors } from '@/ui';

/** What was checked, badge by badge ("Email confirmed", "Background check on file"…). Never a vague "trusted". */
export function OrganizerBadges({ badges, empty }: { badges: unknown; empty?: string }) {
  const list = badgeList(badges);
  if (!list.length) return empty ? <T v="caption" muted>{empty}</T> : null;
  return (
    <Row wrap gap={6}>
      {list.map((b) => (
        <Pill key={b} text={`${BADGE_ICON[b]} ${BADGE_LABEL[b]}`} tone={b === 'email_confirmed' ? 'primary' : 'success'} />
      ))}
    </Row>
  );
}

/** A policy, folded to its title until opened; marked as a draft pending legal review. */
export function PolicyCard({ policy, startOpen }: { policy: Policy; startOpen?: boolean }) {
  const c = useColors();
  const [open, setOpen] = useState(!!startOpen);
  return (
    <Card>
      <Row wrap style={{ justifyContent: 'space-between' }}>
        <T v="heading" style={{ flex: 1 }}>{policy.title}</T>
        <Button size="sm" kind="ghost" title={open ? 'Hide' : `Read the ${policy.title.toLowerCase()}`} onPress={() => setOpen(!open)} />
      </Row>
      <T v="caption" color={c.accentInk}>{policy.status}</T>
      {open ? (
        <Stack gap={space.sm}>
          {policy.sections.map((s) => (
            <View key={s.heading} style={{ gap: 2 }}>
              <T v="label">{s.heading}</T>
              <T v="caption">{s.body}</T>
            </View>
          ))}
        </Stack>
      ) : null}
    </Card>
  );
}
