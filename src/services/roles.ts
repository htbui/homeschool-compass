import { router } from 'expo-router';

import { normalizeRoles, roleHome, type Role, type SetupState } from '@/lib/roles';
import { currentRoles, useRoles, type OrganizerProfile } from '@/store/useRoles';
import { useStore } from '@/store/useStore';
import { useStudio } from '@/store/useStudio';

import { friendlyError, supabase } from './cloud';

/**
 * Roles: loading and saving the account's roles, and switching between them. Switching only
 * changes which area (tabs and home) shows; it never enters or leaves kid mode.
 */

export function setupState(): SetupState {
  return { hasFamily: !!useStore.getState().family, hasCreatorProfile: !!useStudio.getState().profile, hasOrganizerProfile: !!useRoles.getState().organizer };
}

/** Show a role's area: its home, or its setup the first time. Remembered for this device. */
export function switchRole(role: Role, { replace = true }: { replace?: boolean } = {}) {
  // Kid mode is only left with the parent PIN; roles never change it.
  if (useStore.getState().mode.kind === 'kid') return;
  useRoles.getState().setLast(role);
  // Studio used its own flag before roles existed; keep it in step for older code paths.
  useStudio.getState().setActive(role === 'creator');
  const href = roleHome(role, setupState());
  if (replace) router.replace(href);
  else router.push(href);
}

type Row = Record<string, unknown>;
const s = (v: unknown) => (typeof v === 'string' ? v : '');

export function organizerFromRow(r: Row): OrganizerProfile {
  return {
    displayName: s(r.display_name),
    nameKind: r.name_kind === 'organization' ? 'organization' : 'person',
    phone: s(r.phone),
    placeKind: r.place_kind === 'service_area' ? 'service_area' : 'public_place',
    placeName: s(r.place_name),
    placeAddress: s(r.place_address),
    serviceArea: s(r.service_area),
    city: s(r.city),
    stateCode: s(r.state_code),
    zip: s(r.zip),
    bio: s(r.bio),
    website: s(r.website),
    conductVersion: s(r.conduct_version) || undefined,
    safetyVersion: s(r.safety_version) || undefined,
  };
}

/** Refresh the signed-in account's roles and organizer profile (on sign-in and after changes). */
export async function loadMyRoles(): Promise<Role[] | undefined> {
  if (!supabase) return undefined;
  const { data: session } = await supabase.auth.getSession();
  if (!session.session) {
    useRoles.getState().reset();
    return undefined;
  }
  const [roles, prof] = await Promise.all([supabase.rpc('my_roles'), supabase.rpc('my_organizer_profile')]);
  if (roles.error) throw new Error(friendlyError(roles.error));
  const list = normalizeRoles(roles.data);
  useRoles.getState().setAccountRoles(list);
  if (!prof.error) {
    const row = (prof.data as Row[] | null)?.[0];
    useRoles.getState().setOrganizer(row ? organizerFromRow(row) : undefined);
  }
  return list;
}

/** Change the account's roles (Settings). The last role can't be removed. */
export async function saveMyRoles(roles: Role[]): Promise<Role[]> {
  if (!supabase) throw new Error('Roles need a Freerange account.');
  const { data, error } = await supabase.rpc('set_my_roles', { roles: normalizeRoles(roles) });
  if (error) throw new Error(friendlyError(error));
  const list = normalizeRoles(data);
  useRoles.getState().setAccountRoles(list);
  return list;
}

/** The account just became a creator by setting up Studio (the server adds the role too). */
export function noteCreatorRole() {
  const st = useRoles.getState();
  if (st.accountRoles && !st.accountRoles.includes('creator')) st.setAccountRoles(normalizeRoles([...st.accountRoles, 'creator']));
}

/** Where to go now that a role was removed and it was the one showing. */
export function afterRolesChanged() {
  const roles = currentRoles();
  const last = useRoles.getState().last;
  if (last && !roles.includes(last)) useRoles.getState().setLast(roles[0]);
}
