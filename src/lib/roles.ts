/**
 * Roles: one account can be a family, a curriculum creator, an event organizer, or any mix.
 * Each role has its own home and tabs, and the app remembers the last role used on each device.
 * Kid mode is separate: switching roles never enters it, and leaving it still needs the PIN.
 *
 * Pure logic only (tested in src/lib/__tests__/roles.test.ts); the store is src/store/useRoles.ts.
 */

export type Role = 'family' | 'creator' | 'organizer';

/** Display and server order. */
export const ROLE_ORDER: Role[] = ['family', 'creator', 'organizer'];

export const ROLE_INFO: Record<Role, { label: string; icon: string; blurb: string }> = {
  family: { label: 'Family', icon: '👪', blurb: 'Plan your days, keep records, shop and meet families nearby.' },
  creator: { label: 'Creator', icon: '🎨', blurb: 'Make curricula in Studio and sell them in the Marketplace.' },
  organizer: { label: 'Organizer', icon: '📣', blurb: 'List classes, clubs and programs for homeschool families.' },
};

export const isRole = (r: unknown): r is Role => typeof r === 'string' && (ROLE_ORDER as string[]).includes(r);

/** Valid roles only, without repeats, in the usual order. */
export function normalizeRoles(list: unknown): Role[] {
  const arr = Array.isArray(list) ? list : [];
  return ROLE_ORDER.filter((r) => arr.includes(r));
}

/** Add or remove one role; the last role can't be removed. */
export function toggleRole(roles: Role[], r: Role): Role[] {
  const next = roles.includes(r) ? roles.filter((x) => x !== r) : [...roles, r];
  return next.length ? normalizeRoles(next) : normalizeRoles(roles);
}

/**
 * Roles this build can offer. Organizers list programs publicly and are verified on the server,
 * so the device-only build offers family and creator (Studio works on the device).
 */
export function availableRoles(cloud: boolean): Role[] {
  return cloud ? [...ROLE_ORDER] : ['family', 'creator'];
}

/** Without an account (device-only, or signed out): a family, plus a creator once Studio is set up. */
export function deviceRoles(hasCreatorProfile: boolean): Role[] {
  return hasCreatorProfile ? ['family', 'creator'] : ['family'];
}

/** The role to show: the last one used on this device when the account still has it, else the first. */
export function pickActive(roles: Role[], last?: Role): Role {
  if (last && roles.includes(last)) return last;
  return roles[0] ?? 'family';
}

export interface SetupState {
  hasFamily: boolean;
  hasCreatorProfile: boolean;
  hasOrganizerProfile: boolean;
}

/** Where each role opens: its home, or its setup the first time. */
export function roleHome(role: Role, s: SetupState): '/today' | '/onboarding' | '/studio' | '/studio/setup' | '/organizer' | '/organizer/setup' {
  if (role === 'creator') return s.hasCreatorProfile ? '/studio' : '/studio/setup';
  if (role === 'organizer') return s.hasOrganizerProfile ? '/organizer' : '/organizer/setup';
  return s.hasFamily ? '/today' : '/onboarding';
}

export const SETUP_TITLE: Record<Role, string> = {
  family: 'Set up your family: kids and your state',
  creator: 'Set up your storefront',
  organizer: 'Set up your organizer profile',
};

/** The setups still to do, only for the roles picked (people who skip a role never see its setup). */
export function pendingSetups(roles: Role[], s: SetupState): { role: Role; title: string; href: ReturnType<typeof roleHome> }[] {
  const done: Record<Role, boolean> = { family: s.hasFamily, creator: s.hasCreatorProfile, organizer: s.hasOrganizerProfile };
  return normalizeRoles(roles)
    .filter((r) => !done[r])
    .map((r) => ({ role: r, title: SETUP_TITLE[r], href: roleHome(r, s) }));
}

/** Right after sign-up: where to go. Families keep the account screen (their setup is offered there). */
export function afterSignUp(roles: Role[], s: SetupState): ReturnType<typeof roleHome> | undefined {
  const picked = normalizeRoles(roles);
  if (!picked.length || picked.includes('family')) return undefined;
  return roleHome(picked[0], s);
}

export interface RoleTab {
  key: string;
  title: string;
  /** Ionicons name. */
  icon: string;
  href: string;
}

/**
 * The tabs of the creator and organizer areas (the family's tabs are PARENT_TABS in
 * src/components/ParentTabBar.tsx). Payouts need Stripe Connect and rosters need in-app
 * sign-ups; both show what's coming for now.
 */
export const ROLE_TABS: Record<Exclude<Role, 'family'>, RoleTab[]> = {
  creator: [
    { key: 'studio', title: 'Studio', icon: 'color-palette-outline', href: '/studio' },
    { key: 'sales', title: 'Sales', icon: 'pricetags-outline', href: '/studio/sales' },
    { key: 'payouts', title: 'Payouts', icon: 'wallet-outline', href: '/studio/payouts' },
  ],
  organizer: [
    { key: 'programs', title: 'Programs', icon: 'calendar-outline', href: '/organizer' },
    { key: 'rosters', title: 'Rosters', icon: 'people-outline', href: '/organizer/rosters' },
    { key: 'verification', title: 'Verification', icon: 'shield-checkmark-outline', href: '/organizer/verification' },
  ],
};

/** Which tab a path belongs to, only on a tab's own top-level screen (the bar hides on deeper screens). */
export function roleTabFor(role: Exclude<Role, 'family'>, pathname: string): RoleTab | undefined {
  const path = pathname.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  return ROLE_TABS[role].find((t) => t.href === path);
}

/** The role whose area a path is in (undefined for shared screens like Settings). */
export function roleOfPath(pathname: string): Role | undefined {
  const path = pathname.split(/[?#]/)[0];
  if (/^\/studio(\/|$)/.test(path)) return 'creator';
  if (/^\/organizer(\/|$)/.test(path)) return 'organizer';
  if (/^\/(today|schedule|learn|market|compliance|community|resources|programs|records)(\/|$)/.test(path)) return 'family';
  return undefined;
}

/** Roles can't be switched while a kid is using the device (the switcher isn't reachable from kid mode). */
export const canSwitchRoles = (roles: Role[], kidMode: boolean) => !kidMode && roles.length > 1;
