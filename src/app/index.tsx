import { Redirect } from 'expo-router';

import { roleHome } from '@/lib/roles';
import { useActiveRole, useRoles } from '@/store/useRoles';
import { useStore } from '@/store/useStore';
import { useStudio } from '@/store/useStudio';

/** Entry point: the locked kid view, or the home of the role last used on this device. */
export default function Index() {
  const family = useStore((s) => s.family);
  const mode = useStore((s) => s.mode);
  const creator = useStudio((s) => !!s.profile);
  const organizer = useRoles((s) => !!s.organizer);
  const role = useActiveRole();

  // A kid's locked session always wins: switching roles never leaves kid mode.
  if (family && mode.kind === 'kid') return <Redirect href={{ pathname: '/kid/[id]', params: { id: mode.childId } }} />;
  if (role !== 'family') return <Redirect href={roleHome(role, { hasFamily: !!family, hasCreatorProfile: creator, hasOrganizerProfile: organizer })} />;
  // A creator who never set up a family opens in Studio.
  if (!family && creator) return <Redirect href="/studio" />;
  if (!family) return <Redirect href="/onboarding" />;
  return <Redirect href="/today" />;
}
