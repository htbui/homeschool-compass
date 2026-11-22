import { Card, Screen, Section, space, Stack, T, useColors } from '@/ui';

/**
 * Payouts: coming soon. Paying creators needs Stripe Connect (onboarding, identity and bank
 * details, a platform fee); see docs/ROADMAP.md → P0 "Creator payouts". Sales are already recorded.
 */
export default function Payouts() {
  const c = useColors();
  return (
    <Screen edges={[]}>
      <T v="display">Payouts</T>
      <Card tint={c.accentSoft} style={{ marginTop: space.md }}>
        <T v="heading">💳 Coming soon</T>
        <T>Freerange records every sale now. Paying you out comes with Stripe Connect: you’ll verify your identity and bank details once, then get paid on a regular schedule, minus the platform fee.</T>
        <T v="caption" muted>That check is also how your shop will earn a “Verified seller” badge, at no extra cost to you.</T>
      </Card>
      <Section title="What to expect">
        <Stack gap={space.sm}>
          <T>• Connect a bank account through Stripe (Freerange never sees your bank details).</T>
          <T>• See each payout and the sales in it here.</T>
          <T>• Download a yearly summary for taxes.</T>
        </Stack>
      </Section>
    </Screen>
  );
}
