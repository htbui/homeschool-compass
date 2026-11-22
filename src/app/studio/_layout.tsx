import { Redirect, Stack } from 'expo-router';
import { useEffect } from 'react';

import { useHeaderOptions } from '@/components/HeaderBack';
import { RoleShell } from '@/components/RoleShell';
import { useStore } from '@/store/useStore';
import { rememberRole } from '@/store/useRoles';
import { useStudio } from '@/store/useStudio';
import { useColors } from '@/ui';

/** Studio: where curricula are made, converted, and published. Grown-ups only: kid mode never shows it. */
export default function StudioLayout() {
  const c = useColors();
  const header = useHeaderOptions();
  const family = useStore((s) => s.family);
  const mode = useStore((s) => s.mode);
  const name = useStudio((s) => s.profile?.name);
  const kid = !!family && mode.kind === 'kid';
  useEffect(() => {
    if (name && !kid) rememberRole('creator');
  }, [name, kid]);
  if (family && mode.kind === 'kid') return <Redirect href={{ pathname: '/kid/[id]', params: { id: mode.childId } }} />;
  const stack = (
    <Stack screenOptions={{ headerShown: true, contentStyle: { backgroundColor: c.bg }, ...header }}>
      <Stack.Screen name="index" options={{ title: 'Freerange Studio' }} />
      <Stack.Screen name="setup" options={{ title: 'Creator profile' }} />
      <Stack.Screen name="new" options={{ title: 'New curriculum' }} />
      <Stack.Screen name="import" options={{ title: 'Import' }} />
      <Stack.Screen name="[id]" options={{ title: 'Edit curriculum' }} />
      <Stack.Screen name="promotions" options={{ title: 'Sales, bundles & coupons' }} />
      <Stack.Screen name="classes" options={{ title: 'Co-op classes' }} />
      <Stack.Screen name="class/[id]" options={{ title: 'Co-op class' }} />
      <Stack.Screen name="badge" options={{ title: 'Badges' }} />
      {/* Tabs of the creator area: no back button between them. */}
      <Stack.Screen name="sales" options={{ title: 'Sales & storefront', headerLeft: () => null }} />
      <Stack.Screen name="payouts" options={{ title: 'Payouts', headerLeft: () => null }} />
    </Stack>
  );
  // The creator's tabs (Studio, Sales, Payouts) once the storefront is set up.
  return <RoleShell role="creator" name={name ?? 'Studio'} chrome={!!name}>{stack}</RoleShell>;
}
