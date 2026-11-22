import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';

import { AccountNote } from '@/components/AccountNote';
import { money } from '@/components/market/ListingCard';
import { LOCAL_CREATOR_ID } from '@/lib/creators';
import { followerCount } from '@/services/creatorApi';
import { creatorStats, type ListingStats } from '@/services/studioApi';
import { useAccount } from '@/store/useAccount';
import { useStudio } from '@/store/useStudio';
import { Button, Card, Empty, Pill, Row, Screen, Section, space, Stack, Stat, T, useColors } from '@/ui';

const dollars = (n: number) => `$${n.toFixed(n % 1 ? 2 : 0)}`;

/** The creator's Sales tab: what sold, the storefront, and sales and coupons. */
export default function Sales() {
  const c = useColors();
  const profile = useStudio((s) => s.profile);
  const packages = useStudio((s) => s.packages);
  const userId = useAccount((s) => s.userId);
  const [stats, setStats] = useState<Record<string, ListingStats>>({});
  const [followers, setFollowers] = useState<number>();
  useEffect(() => {
    let alive = true;
    Promise.all([creatorStats(), followerCount()]).then(([s, f]) => {
      if (!alive) return;
      setStats(s);
      setFollowers(f);
    });
    return () => {
      alive = false;
    };
  }, [userId]);
  if (!profile) return <Redirect href="/studio/setup" />;

  const published = packages.filter((p) => p.status === 'published');
  const totals = Object.values(stats).reduce((a, s) => ({ sales: a.sales + s.sales, revenue: a.revenue + s.revenue }), { sales: 0, revenue: 0 });
  return (
    <Screen edges={[]}>
      <T v="display">Sales & storefront</T>
      <Row wrap gap={space.md} align="stretch" style={{ marginTop: space.md }}>
        <Stat label="Listed" value={String(published.length)} sub="curricula in the Marketplace" />
        {userId ? <Stat label="Families reached" value={String(totals.sales)} /> : null}
        {userId ? <Stat label="Sales" value={dollars(totals.revenue)} sub="before fees" /> : null}
        {followers !== undefined ? <Stat label="Followers" value={String(followers)} sub="families following your shop" /> : null}
      </Row>
      {!userId ? <AccountNote style={{ marginTop: space.sm }} signIn="Sign in (Settings → Account) to sell to everyone and see your sales here." deviceOnly="Sales from other families show here once Freerange runs with accounts." /> : null}

      <Section title="Your storefront" subtitle="Your public page: every curriculum you sell, your badges, and a Follow button.">
        <Row wrap>
          <Button kind="secondary" title="🏪 Open my storefront" onPress={() => router.push({ pathname: '/creator/[id]', params: { id: userId ?? LOCAL_CREATOR_ID } })} />
          <Button kind="ghost" title="Edit profile" onPress={() => router.push('/studio/setup')} />
          {published.length ? <Button kind="ghost" title="🏷️ Sales, bundles & coupons" onPress={() => router.push('/studio/promotions')} /> : null}
        </Row>
      </Section>

      <Section title="By curriculum">
        {published.length === 0 ? (
          <Empty icon="🛍️" title="Nothing listed yet" body="Publish a curriculum from Studio to start selling." action={<Button title="Go to Studio" onPress={() => router.navigate('/studio')} />} />
        ) : (
          <Stack>
            {published.map((p) => {
              const s = p.listingId ? stats[p.listingId] : undefined;
              return (
                <Card key={p.id} onPress={() => router.push({ pathname: '/studio/[id]', params: { id: p.id } })}>
                  <Row wrap style={{ justifyContent: 'space-between' }}>
                    <T v="heading" style={{ flex: 1 }}>{p.cover} {p.title || 'Untitled curriculum'}</T>
                    <Pill text={p.price ? money(p.price) : 'Free'} bg={c.successSoft} fg={c.text} />
                  </Row>
                  <T v="caption" muted>{s ? `${s.sales} famil${s.sales === 1 ? 'y' : 'ies'} · ${dollars(s.revenue)} · ${s.ratingCount ? `★ ${s.ratingAvg.toFixed(1)} (${s.ratingCount})` : 'no reviews yet'}` : 'No sales yet'}</T>
                </Card>
              );
            })}
          </Stack>
        )}
      </Section>
    </Screen>
  );
}
