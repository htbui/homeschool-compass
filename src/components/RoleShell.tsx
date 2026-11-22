import Ionicons from '@expo/vector-icons/Ionicons';
import { router, usePathname } from 'expo-router';
import type { ReactNode } from 'react';
import { Platform, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ROLE_TABS, roleTabFor, type Role } from '@/lib/roles';
import { cloudEnabled } from '@/services/cloud';
import { fonts, space, useColors } from '@/ui';

import { RoleSwitcher } from './RoleSwitcher';

type IconName = keyof typeof Ionicons.glyphMap;

/**
 * The frame around the creator and organizer areas, matching the family's tabs: a sidebar on
 * wide screens (name, role switcher, tabs, Settings and Account), a bottom bar on phones on
 * each tab's own screen (it hides on deeper screens, like an editor, to give them the room).
 */
export function RoleShell({ role, name, chrome = true, children }: { role: Exclude<Role, 'family'>; name: string; chrome?: boolean; children: ReactNode }) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const wide = width >= 900;
  const tabs = ROLE_TABS[role];
  const current = roleTabFor(role, pathname);

  const item = (t: (typeof tabs)[number]) => {
    const on = current?.key === t.key;
    const color = on ? c.primary : c.textMuted;
    return (
      <Pressable
        key={t.key}
        role="tab"
        aria-selected={on}
        accessibilityLabel={t.title}
        // Tabs swap in place, like the family's tabs: no back stack between them.
        onPress={() => (on ? undefined : router.replace(t.href as never))}
        style={({ pressed }) => ({
          flex: wide ? undefined : 1,
          flexDirection: wide ? 'row' : 'column',
          alignItems: 'center',
          justifyContent: wide ? 'flex-start' : 'center',
          gap: wide ? space.md : 2,
          minHeight: wide ? 44 : 52,
          paddingHorizontal: wide ? space.md : 0,
          paddingVertical: wide ? 8 : 6,
          borderRadius: wide ? 12 : 0,
          backgroundColor: wide && on ? c.primarySoft : 'transparent',
          opacity: pressed ? 0.75 : 1,
        })}>
        <Ionicons name={t.icon as IconName} size={wide ? 22 : 24} color={color} />
        <Text numberOfLines={1} style={{ color, fontSize: wide ? 15 : 11, fontWeight: on ? '700' : '600', fontFamily: fonts.body }}>{t.title}</Text>
      </Pressable>
    );
  };

  const footer: { label: string; icon: IconName; go: () => void }[] = [
    { label: 'Settings', icon: 'settings-outline', go: () => router.push('/settings') },
    ...(cloudEnabled ? [{ label: 'Account & sync', icon: 'cloud-outline' as IconName, go: () => router.push('/account') }] : []),
  ];
  // One stable tree in every layout, so the navigator inside never remounts when the window
  // resizes or the chrome appears after setup.
  const showSidebar = chrome && wide;
  const showBar = chrome && !wide && !!current;
  return (
    <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column' }}>
      {showSidebar ? (
        <View style={{ width: 240, backgroundColor: c.surface, borderRightWidth: 1, borderColor: c.border, paddingTop: Math.max(insets.top, space.lg), paddingBottom: Math.max(insets.bottom, space.lg), paddingHorizontal: space.sm, justifyContent: 'space-between' }}>
          <View style={{ gap: space.xs }}>
            <View style={{ paddingHorizontal: space.md, paddingBottom: space.md, gap: 2 }}>
              <Text style={{ color: c.textMuted, fontSize: 12, fontFamily: fonts.body }}>🧭 Freerange {role === 'creator' ? 'Studio' : 'Organizer'}</Text>
              <Text numberOfLines={2} style={{ color: c.text, fontSize: 17, fontWeight: '800', fontFamily: fonts.display }}>{name}</Text>
            </View>
            <RoleSwitcher variant="sidebar" />
            <View role="tablist" style={{ gap: 2 }}>{tabs.map(item)}</View>
          </View>
          <View style={{ gap: 2, borderTopWidth: 1, borderColor: c.border, paddingTop: space.sm }}>
            {footer.map((f) => (
              <Pressable key={f.label} onPress={f.go} accessibilityRole="link" accessibilityLabel={f.label} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 44, paddingHorizontal: space.md, borderRadius: 12, opacity: pressed ? 0.75 : 1 })}>
                <Ionicons name={f.icon} size={20} color={c.textMuted} />
                <Text style={{ color: c.text, fontSize: 14, fontFamily: fonts.body }}>{f.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      <View style={{ flex: 1 }}>{children}</View>
      {showBar ? (
        <View role="tablist" style={{ flexDirection: 'row', backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.border, paddingBottom: Math.max(insets.bottom, Platform.OS === 'web' ? 4 : 0) }}>
          {tabs.map(item)}
        </View>
      ) : null}
    </View>
  );
}
