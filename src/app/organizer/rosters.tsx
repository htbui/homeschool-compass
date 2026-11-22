import { Card, Screen, Section, space, Stack, T, useColors } from '@/ui';

/**
 * Rosters and attendance: coming with in-app sign-ups. Programs already store their sign-up
 * mode ("sign up in Freerange"); once sign-ups land, the families who joined show here, and
 * marking attendance logs hours to each family's records (noted as organizer-confirmed).
 */
export default function Rosters() {
  const c = useColors();
  return (
    <Screen edges={[]}>
      <T v="display">Rosters & attendance</T>
      <Card tint={c.accentSoft} style={{ marginTop: space.md }}>
        <T v="heading">🗒️ Coming soon</T>
        <T>When families can sign up for your programs inside Freerange, you’ll see who’s coming here and mark attendance each session.</T>
      </Card>
      <Section title="What to expect">
        <Stack gap={space.sm}>
          <T>• A roster per program, with each family’s kids and ages (never their address).</T>
          <T>• One tap to mark who came. Families’ hours count only once attendance is confirmed, by you or by the family, and their records note which.</T>
          <T>• Your suggested subject split, so a family’s hours land in the right subjects.</T>
        </Stack>
      </Section>
    </Screen>
  );
}
