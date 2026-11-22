import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { OrganizerProfileDraft } from '@/lib/organizer';
import { deviceRoles, pickActive, type Role } from '@/lib/roles';

import { useStudio } from './useStudio';

/** The organizer's own profile, as saved on the server (phone included). */
export interface OrganizerProfile extends OrganizerProfileDraft {
  conductVersion?: string;
  safetyVersion?: string;
}

/**
 * Roles on this device: the account's roles (from the server, when signed in) and the last
 * role used here, so the app reopens where the person left off. Without an account the roles
 * come from the device itself (a family, plus a creator once Studio is set up).
 */
interface RolesState {
  /** The signed-in account's roles; undefined when signed out or in the device-only build. */
  accountRoles?: Role[];
  /** The last role used on this device. */
  last?: Role;
  /** The signed-in organizer's profile (undefined until set up). */
  organizer?: OrganizerProfile;
  hydrated: boolean;
  setAccountRoles: (roles: Role[] | undefined) => void;
  setLast: (role: Role) => void;
  setOrganizer: (p: OrganizerProfile | undefined) => void;
  /** Signed out: back to the device's own roles. */
  reset: () => void;
}

export const useRoles = create<RolesState>()(
  persist(
    (set) => ({
      hydrated: false,
      setAccountRoles: (accountRoles) => set({ accountRoles }),
      setLast: (last) => set({ last }),
      setOrganizer: (organizer) => set({ organizer }),
      reset: () => set({ accountRoles: undefined, organizer: undefined }),
    }),
    {
      name: 'freerange-roles',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ accountRoles, last, organizer }) => ({ accountRoles, last, organizer }),
      onRehydrateStorage: () => () => useRoles.setState({ hydrated: true }),
    },
  ),
);

/** This person's roles: the account's, or the device's own. */
export function rolesOf(accountRoles: Role[] | undefined, hasCreatorProfile: boolean): Role[] {
  return accountRoles?.length ? accountRoles : deviceRoles(hasCreatorProfile);
}

export function useMyRoles(): Role[] {
  const accountRoles = useRoles((s) => s.accountRoles);
  const creator = useStudio((s) => !!s.profile);
  return rolesOf(accountRoles, creator);
}

/**
 * The role being shown. Devices from before roles existed remember Studio as `studio.active`.
 */
export function useActiveRole(): Role {
  const roles = useMyRoles();
  const last = useRoles((s) => s.last);
  const legacyStudio = useStudio((s) => s.active);
  return pickActive(roles, last ?? (legacyStudio ? 'creator' : undefined));
}

export function currentRoles(): Role[] {
  return rolesOf(useRoles.getState().accountRoles, !!useStudio.getState().profile);
}

/**
 * Being in a role's area makes it the one this device reopens in (deep links included).
 * Only for roles the person holds, and never while a kid is using the device.
 */
export function rememberRole(role: Role) {
  const st = useRoles.getState();
  if (st.last !== role && currentRoles().includes(role)) st.setLast(role);
}
