import { router } from 'expo-router';

import { Segmented } from '@/ui';

export type CommunityPart = 'people' | 'resources';

/**
 * The Community tab's two parts: families, co-ops and field trips, and Resources (programs &
 * benefits for the family's state, and local programs to find and join). One tab keeps the
 * phone bar at five one-word labels; the desktop sidebar groups them the same way.
 */
export function CommunitySwitcher({ value }: { value: CommunityPart }) {
  return (
    <Segmented<CommunityPart>
      value={value}
      onChange={(v) => {
        if (v === value) return;
        router.navigate(v === 'resources' ? '/resources' : '/community');
      }}
      options={[
        { value: 'people', label: '👪 Families & co-ops' },
        { value: 'resources', label: '🧭 Resources' },
      ]}
    />
  );
}
