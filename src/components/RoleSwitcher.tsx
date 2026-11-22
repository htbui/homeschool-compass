import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { canSwitchRoles, ROLE_INFO, type Role } from '@/lib/roles';
import { switchRole } from '@/services/roles';
import { useActiveRole, useMyRoles } from '@/store/useRoles';
import { useStore } from '@/store/useStore';
import { Button, fonts, Sheet, space, Stack, T, useColors } from '@/ui';

/** What each role's area is called on a "Switch to …" button. */
const AREA: Record<Role, string> = { family: 'Compass', creator: 'Studio', organizer: 'Organizer' };
const AREA_ICON: Record<Role, string> = { family: '🧭', creator: '🎨', organizer: '📣' };

/**
 * Switch between the account's roles (family, creator, organizer), like switching accounts.
 * `header`: with two roles, one "Switch to …" button; with three, a menu. `sidebar`: one row per
 * role on wide screens. Switching never enters kid mode, and kid mode never shows this.
 */
export function RoleSwitcher({ variant = 'header' }: { variant?: 'header' | 'sidebar' }) {
  const c = useColors();
  const roles = useMyRoles();
  const active = useActiveRole();
  const kidMode = useStore((s) => !!s.family && s.mode.kind === 'kid');
  const hasFamily = useStore((s) => !!s.family);
  const [open, setOpen] = useState(false);
  if (!canSwitchRoles(roles, kidMode)) return null;
  const others = roles.filter((r) => r !== active);
  const label = (r: Role) => (r === 'family' && !hasFamily ? 'Set up a family' : `Switch to ${AREA[r]}`);

  if (variant === 'sidebar') {
    return (
      <View role="radiogroup" accessibilityLabel="Role" style={{ gap: 2, paddingHorizontal: space.xs, paddingBottom: space.sm }}>
        <Text style={{ color: c.textMuted, fontSize: 12, fontFamily: fonts.body, paddingHorizontal: space.sm }}>Role</Text>
        {roles.map((r) => {
          const on = r === active;
          return (
            <Pressable
              key={r}
              role="radio"
              aria-checked={on}
              accessibilityLabel={on ? `${ROLE_INFO[r].label} (current role)` : `Switch to ${ROLE_INFO[r].label}`}
              onPress={() => (on ? undefined : switchRole(r))}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44, paddingHorizontal: space.sm, borderRadius: 10, borderWidth: 1, borderColor: on ? c.primary : 'transparent', backgroundColor: on ? c.primarySoft : 'transparent', opacity: pressed ? 0.75 : 1 })}>
              <Text style={{ fontSize: 15 }}>{ROLE_INFO[r].icon}</Text>
              <Text style={{ color: c.text, fontSize: 14, fontWeight: on ? '700' : '500', fontFamily: fonts.body }}>{ROLE_INFO[r].label}</Text>
            </Pressable>
          );
        })}
      </View>
    );
  }

  if (others.length === 1) {
    const r = others[0];
    return <Button size="sm" kind="ghost" title={`${AREA_ICON[r]} ${label(r)}`} accessibilityLabel={label(r)} onPress={() => switchRole(r)} />;
  }
  return (
    <>
      <Button size="sm" kind="ghost" title={`${ROLE_INFO[active].icon} ${ROLE_INFO[active].label} ▾`} accessibilityLabel={`Switch role, now ${ROLE_INFO[active].label}`} onPress={() => setOpen(true)} />
      <Sheet visible={open} onClose={() => setOpen(false)} title="Switch role">
        <Stack gap={space.sm}>
          {roles.map((r) => (
            <Pressable
              key={r}
              role="radio"
              aria-checked={r === active}
              accessibilityLabel={r === active ? `${ROLE_INFO[r].label} (current role)` : `Switch to ${ROLE_INFO[r].label}`}
              onPress={() => {
                setOpen(false);
                if (r !== active) switchRole(r);
              }}
              style={({ pressed }) => ({ flexDirection: 'row', gap: space.md, alignItems: 'center', padding: space.md, borderRadius: 14, borderWidth: 2, borderColor: r === active ? c.primary : c.border, backgroundColor: r === active ? c.primarySoft : c.surface, opacity: pressed ? 0.85 : 1 })}>
              <Text style={{ fontSize: 24 }}>{ROLE_INFO[r].icon}</Text>
              <View style={{ flex: 1 }}>
                <T v="heading">{ROLE_INFO[r].label}{r === active ? ' ✓' : ''}</T>
                <T v="caption" muted>{ROLE_INFO[r].blurb}</T>
              </View>
            </Pressable>
          ))}
          <Button kind="ghost" size="sm" title="Change your roles in Settings" onPress={() => { setOpen(false); router.push('/settings'); }} />
        </Stack>
      </Sheet>
    </>
  );
}
