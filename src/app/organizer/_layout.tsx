import { Redirect, router, Stack, usePathname } from 'expo-router';
import { useEffect } from 'react';

import { AccountNote } from '@/components/AccountNote';
import { useHeaderOptions } from '@/components/HeaderBack';
import { RoleShell } from '@/components/RoleShell';
import { cloudEnabled } from '@/services/cloud';
import { useAccount } from '@/store/useAccount';
import { rememberRole, useMyRoles, useRoles } from '@/store/useRoles';
import { useStore } from '@/store/useStore';
import { Button, Empty, Screen, useColors } from '@/ui';

/**
 * The organizer area: programs, rosters and verification. Needs a Freerange account with the
 * organizer role; the first visit sets up the organizer profile (the Basic tier). Grown-ups
 * only: kid mode never shows it.
 */
export default function OrganizerLayout() {
  const c = useColors();
  const header = useHeaderOptions();
  const family = useStore((s) => s.family);
  const mode = useStore((s) => s.mode);
  const signedIn = useAccount((s) => !!s.userId);
  const roles = useMyRoles();
  const profile = useRoles((s) => s.organizer);
  const pathname = usePathname();
  const kid = !!family && mode.kind === 'kid';
  const allowed = cloudEnabled && signedIn && roles.includes('organizer');
  useEffect(() => {
    if (allowed && profile && !kid) rememberRole('organizer');
  }, [allowed, profile, kid]);

  if (kid) return <Redirect href={{ pathname: '/kid/[id]', params: { id: mode.childId } }} />;
  if (!allowed) {
    return (
      <Screen>
        <Empty
          icon="📣"
          title="Organizer tools"
          body={
            !cloudEnabled
              ? undefined
              : !signedIn
                ? 'List classes, clubs and programs for homeschool families. Sign in (or create an account) and pick the organizer role.'
                : 'Add the organizer role in Settings → Your roles to list programs.'
          }
          action={
            !cloudEnabled ? (
              <AccountNote v="body" signIn="" deviceOnly="Listing programs for other families needs a Freerange account, with verification." />
            ) : (
              <Button title={signedIn ? 'Go to Settings' : 'Sign in'} onPress={() => router.replace(signedIn ? '/settings' : '/account')} />
            )
          }
        />
      </Screen>
    );
  }
  // First visit: the organizer profile comes before anything else.
  if (!profile && !/^\/organizer\/setup/.test(pathname)) return <Redirect href="/organizer/setup" />;

  return (
    <RoleShell role="organizer" name={profile?.displayName ?? 'Organizer'} chrome={!!profile}>
      <Stack screenOptions={{ headerShown: true, contentStyle: { backgroundColor: c.bg }, ...header }}>
        <Stack.Screen name="index" options={{ title: 'Programs' }} />
        <Stack.Screen name="setup" options={{ title: 'Organizer profile' }} />
        <Stack.Screen name="program/[id]" options={{ title: 'Program' }} />
        <Stack.Screen name="rosters" options={{ title: 'Rosters & attendance', headerLeft: () => null }} />
        <Stack.Screen name="verification" options={{ title: 'Verification', headerLeft: () => null }} />
      </Stack>
    </RoleShell>
  );
}
