import '@/global.css';

import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import { markLoaded } from '@/components/AppErrorBoundary';
import { useHeaderOptions } from '@/components/HeaderBack';
import { PrintSetupSheet } from '@/components/PrintSetupSheet';
import { startInsights } from '@/services/insights';
import { startSync } from '@/services/sync';
import { useAccount } from '@/store/useAccount';
import { useRoles } from '@/store/useRoles';
import { useStore } from '@/store/useStore';
import { useStudio } from '@/store/useStudio';
import { useColors } from '@/ui';

export { AppErrorBoundary as ErrorBoundary } from '@/components/AppErrorBoundary';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const scheme = useColorScheme();
  const c = useColors();
  const header = useHeaderOptions();
  const familyHydrated = useStore((s) => s.hydrated);
  const studioHydrated = useStudio((s) => s.hydrated);
  const rolesHydrated = useRoles((s) => s.hydrated);
  const hydrated = familyHydrated && studioHydrated && rolesHydrated;
  // While a kid is using the device, only their day is reachable (typed URLs and deep links included);
  // everything else sends them back to it through the index route.
  const kidMode = useStore((s) => !!s.family && s.mode.kind === 'kid');
  // A password-reset link (wherever it landed) goes on to the account screen to pick a new password.
  const recovering = useAccount((s) => !!s.recovering);
  useEffect(() => {
    if (hydrated && recovering && !kidMode) router.navigate('/account');
  }, [hydrated, recovering, kidMode]);

  useEffect(() => {
    if (hydrated) {
      SplashScreen.hideAsync();
      markLoaded();
      // Start cloud sync only after local data has loaded, so it merges against the real state.
      startSync();
      startInsights();
    }
  }, [hydrated]);

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = { ...base, colors: { ...base.colors, background: c.bg, card: c.surface, text: c.text, border: c.border, primary: c.primary } };

  if (!hydrated) return null;

  return (
    <ThemeProvider value={theme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, ...header }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="kid" />
        <Stack.Protected guard={!kidMode}>
          <Stack.Screen name="onboarding" />
          <Stack.Screen name="(parent)" />
          <Stack.Screen name="records" />
          <Stack.Screen name="settings" options={{ headerShown: true, title: 'Settings' }} />
          <Stack.Screen name="account" options={{ headerShown: true, title: 'Account & sync' }} />
          <Stack.Screen name="moderation" options={{ headerShown: true, title: 'Moderation' }} />
          <Stack.Screen name="notifications" options={{ headerShown: true, title: 'Notifications' }} />
          <Stack.Screen name="messages" />
          <Stack.Screen name="listing/[id]" options={{ headerShown: true, title: 'Curriculum' }} />
          <Stack.Screen name="bundle/[id]" options={{ headerShown: true, title: 'Bundle' }} />
          <Stack.Screen name="gift/[code]" options={{ headerShown: true, title: 'A gift for you' }} />
          <Stack.Screen name="coop/[code]" options={{ headerShown: true, title: 'Join a co-op class' }} />
          <Stack.Screen name="creator/[id]" options={{ headerShown: true, title: 'Creator' }} />
          <Stack.Screen name="studio" />
          <Stack.Screen name="organizer" />
          <Stack.Screen name="programs/index" options={{ headerShown: true, title: 'Programs' }} />
          <Stack.Screen name="programs/[id]" options={{ headerShown: true, title: 'Program' }} />
          <Stack.Screen name="programs/mine/[id]" options={{ headerShown: true, title: 'Your program' }} />
        </Stack.Protected>
      </Stack>
      <PrintSetupSheet />
    </ThemeProvider>
  );
}
