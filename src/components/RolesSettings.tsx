import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { availableRoles, ROLE_INFO, toggleRole, type Role } from '@/lib/roles';
import { cloudEnabled } from '@/services/cloud';
import { afterRolesChanged, saveMyRoles, switchRole } from '@/services/roles';
import { useAccount } from '@/store/useAccount';
import { useActiveRole, useMyRoles } from '@/store/useRoles';
import { Button, Card, fonts, Section, space, Stack, T, useColors } from '@/ui';

import { AccountNote } from './AccountNote';

/**
 * Settings → Your roles: add or remove family, creator and organizer. Removing a role only hides
 * its area (an organizer's programs come off the public list); nothing is deleted, and adding it
 * back brings everything back. The device-only build has family and creator (Studio) only.
 */
export function RolesSettings() {
  const c = useColors();
  const signedIn = useAccount((s) => !!s.userId);
  const roles = useMyRoles();
  const active = useActiveRole();
  const [busy, setBusy] = useState<Role | ''>('');
  const [error, setError] = useState('');
  const editable = cloudEnabled && signedIn;

  const toggle = async (r: Role) => {
    const next = toggleRole(roles, r);
    if (next.length === roles.length && next.every((x) => roles.includes(x))) {
      setError('Keep at least one role.');
      return;
    }
    setBusy(r);
    setError('');
    try {
      await saveMyRoles(next);
      afterRolesChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy('');
    }
  };

  return (
    <Section title="Your roles" subtitle="One account, one identity. Each role has its own home and tabs; switch between them from the top of each area or the sidebar.">
      <Stack gap={space.sm}>
        {availableRoles(cloudEnabled).map((r) => {
          const on = roles.includes(r);
          return (
            <View key={r} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Pressable
              role="checkbox"
              aria-checked={on}
              aria-disabled={!editable || busy !== ''}
              accessibilityLabel={`${ROLE_INFO[r].label} role`}
              disabled={!editable || busy !== ''}
              onPress={() => toggle(r)}
              style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: 14, borderWidth: 2, borderColor: on ? c.primary : c.border, backgroundColor: on ? c.primarySoft : c.surface, opacity: pressed ? 0.85 : 1 })}>
              <Text style={{ fontSize: 22 }}>{ROLE_INFO[r].icon}</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '700', fontSize: 15, fontFamily: fonts.body }}>{ROLE_INFO[r].label}{on ? ' ✓' : ''}{busy === r ? ' …' : ''}</Text>
                <T v="caption" muted>{ROLE_INFO[r].blurb}</T>
              </View>
            </Pressable>
            {on && r !== active ? <Button size="sm" kind="ghost" title="Open" accessibilityLabel={`Open ${ROLE_INFO[r].label}`} onPress={() => switchRole(r, { replace: false })} /> : null}
            </View>
          );
        })}
        {error ? <T color={c.danger}>{error}</T> : null}
        {!cloudEnabled ? (
          <AccountNote signIn="" deviceOnly="Here you’re a family, and a creator once you set up Studio. Organizer tools need a Freerange account." />
        ) : !signedIn ? (
          <Card tint={c.accentSoft}>
            <T v="caption">Sign in to choose your roles. Creators and organizers get their own home and tabs.</T>
            <Button size="sm" kind="secondary" title="Sign in or create an account" onPress={() => router.push('/account')} />
          </Card>
        ) : null}
      </Stack>
    </Section>
  );
}
