import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { AccountNote } from '@/components/AccountNote';
import { CommunitySwitcher } from '@/components/CommunitySwitcher';
import { NotificationBell } from '@/components/NotificationBell';
import { ProgramListCard } from '@/components/resources/ProgramListCard';
import { ResourceCard } from '@/components/resources/ResourceCard';
import { StillHappening } from '@/components/resources/StillHappening';
import { DISTANCE_BANDS } from '@/lib/community';
import { formatDate, todayKey, WEEKDAY_SHORT } from '@/lib/dates';
import { uid } from '@/lib/id';
import type { PublicProgram } from '@/lib/programs';
import { groupedResources, isLaunchState, makeReminder } from '@/lib/resources/curated';
import { approxZipMiles, asListing, filterPrograms, kidAges, stillHappeningDue, type ProgramFilter } from '@/lib/resources/programsView';
import { getStateLaw, VERIFY_NOTICE } from '@/lib/states';
import { SUBJECTS } from '@/lib/subjects';
import type { Subject, Weekday } from '@/lib/types';
import { cloudEnabled } from '@/services/cloud';
import { browsePrograms } from '@/services/organizerApi';
import { refreshBookmarks, refreshSharedEntries, resourcesLive, setBookmark, syncOrganizerHours } from '@/services/resourcesApi';
import { useAccount } from '@/store/useAccount';
import { useStore } from '@/store/useStore';
import { Button, Card, Chip, Empty, Row, Screen, Section, Segmented, space, Stack, T, useColors } from '@/ui';

type Part = 'benefits' | 'find';

/**
 * Resources: what's available to this family. "Programs & benefits" is the hand-checked list
 * for the family's state (federal everywhere), with deadlines, "Remind me" and sources.
 * "Find & join" is local programs: organizers' listings and families' shared entries, plus the
 * family's own. Nothing here is paid placement.
 */
export default function Resources() {
  const params = useLocalSearchParams<{ part?: string; id?: string }>();
  const part: Part = params.part === 'find' ? 'find' : 'benefits';
  const live = useAccount((s) => cloudEnabled && !!s.userId && !!s.familyId && !s.conflict);

  // Signed in: the account's bookmarks, shared entries' statuses, and organizer-confirmed hours.
  useFocusEffect(
    useCallback(() => {
      if (!live) return;
      refreshBookmarks().catch(() => {});
      refreshSharedEntries().catch(() => {});
      syncOrganizerHours().catch(() => {});
    }, [live]),
  );

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="display">Resources</T>
        <NotificationBell />
      </Row>
      <View style={{ marginTop: space.sm }}>
        <CommunitySwitcher value="resources" />
      </View>
      <T muted style={{ marginTop: space.sm }}>What’s available to your family: benefits and programs for your state, and local classes, clubs and co-ops. Nothing here is paid placement.</T>
      <View style={{ marginTop: space.md }}>
        <Segmented<Part>
          value={part}
          onChange={(v) => router.setParams({ part: v, id: undefined })}
          options={[
            { value: 'benefits', label: '💰 Programs & benefits' },
            { value: 'find', label: '📍 Find & join' },
          ]}
        />
      </View>
      {part === 'benefits' ? <Benefits highlight={params.id} /> : <FindJoin />}
    </Screen>
  );
}

function Benefits({ highlight }: { highlight?: string }) {
  const c = useColors();
  const family = useStore((s) => s.family)!;
  const saved = useStore((s) => s.savedResources);
  const reminders = useStore((s) => s.resourceReminders);
  const [onlySaved, setOnlySaved] = useState(false);
  const [toast, setToast] = useState('');
  const today = todayKey();
  const law = getStateLaw(family.stateCode);
  const launch = isLaunchState(family.stateCode);
  const groups = useMemo(() => groupedResources(family.stateCode), [family.stateCode]);
  const savedCount = groups.reduce((n, g) => n + g.entries.filter((e) => saved.includes(`curated:${e.id}`)).length, 0);
  const shown = groups.map((g) => ({ ...g, entries: onlySaved ? g.entries.filter((e) => saved.includes(`curated:${e.id}`)) : g.entries })).filter((g) => g.entries.length);

  const toggleSave = (id: string) => {
    const ref = `curated:${id}`;
    const on = useStore.getState().toggleSaved(ref);
    if (resourcesLive()) setBookmark(ref, on).catch(() => {});
  };
  const toggleRemind = (id: string) => {
    const s = useStore.getState();
    const has = s.resourceReminders.find((r) => r.resourceId === id);
    if (has) {
      s.removeReminder(id);
      setToast('Reminder cancelled.');
      return;
    }
    const entry = groups.flatMap((g) => g.entries).find((e) => e.id === id);
    const r = entry ? makeReminder(entry, today, uid('rm')) : undefined;
    if (!r) return;
    s.setReminder(r);
    setToast(r.remindOn <= today ? `Reminder set: it’s in your notifications now (${r.label}).` : `We’ll remind you on ${formatDate(r.remindOn, { weekday: 'short', month: 'short', day: 'numeric' })}, in your notifications.`);
  };

  return (
    <>
      {!launch ? (
        <Card tint={c.accentSoft} style={{ marginTop: space.md }}>
          <T v="heading">🚧 {law?.name ?? 'Your state'}’s full list is coming</T>
          <T>We’re checking each state’s programs and benefits by hand, starting with Colorado, Texas, Florida and Arizona. Until {law?.name ?? 'your state'} is done you’ll see federal programs, your state’s homeschool law summary, and programs families and organizers add in Find &amp; join.</T>
        </Card>
      ) : null}
      {law && !launch ? (
        <Section title={`${law.name}: the law in brief`}>
          <Card>
            <T v="caption">{law.noticeRequired ? `📬 Notice: ${law.noticeNote ?? 'required'}` : `📬 No notice required${law.noticeNote ? `. ${law.noticeNote}` : ''}`}</T>
            {law.requirements.map((r) => (
              <T key={r} v="caption">• {r}</T>
            ))}
            {law.funding.length ? <T v="label">Funding programs</T> : null}
            {law.funding.map((f) => (
              <T key={f.name} v="caption">💰 {f.name}{f.approxAmount ? ` (${f.approxAmount})` : ''}: {f.note}</T>
            ))}
            <T v="caption" muted>{VERIFY_NOTICE}</T>
          </Card>
        </Section>
      ) : null}
      <Row wrap gap={6} style={{ marginTop: space.md }}>
        <Chip role="checkbox" label={`★ Saved only${savedCount ? ` (${savedCount})` : ''}`} selected={onlySaved} onPress={() => setOnlySaved(!onlySaved)} />
      </Row>
      {toast ? (
        <Card tint={c.successSoft} style={{ marginTop: space.sm }}>
          <T color={c.successInk} accessibilityLiveRegion="polite">{toast}</T>
        </Card>
      ) : null}
      {onlySaved && !shown.length ? <Empty icon="☆" title="Nothing saved yet" body="Tap ☆ Save on anything you want to come back to." /> : null}
      {shown.map((g) => (
        <Section key={g.kind} title={`${g.icon} ${g.title}`}>
          <Stack gap={space.sm}>
            {g.entries.map((e) => (
              <ResourceCard
                key={e.id}
                entry={e}
                today={today}
                saved={saved.includes(`curated:${e.id}`)}
                reminder={reminders.find((r) => r.resourceId === e.id && r.on >= today)}
                onSave={() => toggleSave(e.id)}
                onRemind={() => toggleRemind(e.id)}
                highlight={highlight === e.id}
              />
            ))}
          </Stack>
        </Section>
      ))}
      <T v="caption" muted style={{ marginTop: space.lg }}>Hand-checked from each program’s own pages; every entry lists its sources and when it was last checked. Not legal or tax advice.</T>
    </>
  );
}

const DAYS: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

function FindJoin() {
  const c = useColors();
  const family = useStore((s) => s.family)!;
  const kids = useStore((s) => s.children);
  const mine = useStore((s) => s.familyPrograms);
  const plan = useStore((s) => s.planPrograms);
  const saved = useStore((s) => s.savedResources);
  const today = todayKey();
  const home = family.stateCode || undefined;
  const [state, setState] = useState<string | undefined>(home);
  // The listings for one state + ZIP (null while those are loading).
  const [res, setRes] = useState<{ key: string; list: PublicProgram[]; error: string }>();
  const key = `${state ?? ''}|${family.zip}`;
  const list = !cloudEnabled ? [] : res?.key === key ? res.list : null;
  const error = res?.key === key ? res.error : '';
  const [filter, setFilter] = useState<ProgramFilter>({});
  const [fitKids, setFitKids] = useState(false);
  const [onlySaved, setOnlySaved] = useState(false);

  useEffect(() => {
    if (!cloudEnabled) return;
    let alive = true;
    const k = `${state ?? ''}|${family.zip}`;
    browsePrograms(state, family.zip)
      .then((l) => alive && setRes({ key: k, list: l, error: '' }))
      .catch((e) => alive && setRes({ key: k, list: [], error: e instanceof Error ? e.message : String(e) }));
    return () => {
      alive = false;
    };
  }, [state, family.zip]);

  const sharedIds = new Set(mine.flatMap((p) => (p.shared ? [p.shared.id] : [])));
  const own = mine.filter((p) => !state || !p.stateCode || p.stateCode === state).map((p) => ({ ...asListing(p), miles: approxZipMiles(family.zip, p.zip) }));
  const all = [...own, ...(list ?? []).filter((p) => !sharedIds.has(p.id))];
  const inPlan = new Set(plan.map((p) => p.programId));
  const ref = (p: PublicProgram & { mine?: true }) => (p.mine ? `mine:${p.id}` : `program:${p.id}`);
  const shown = filterPrograms(all, { ...filter, ages: fitKids ? kidAges(kids, today) : undefined }).filter((p) => !onlySaved || saved.includes(ref(p)));
  const subjects = [...new Set(all.flatMap((p) => p.subjectSplit.map((s) => s.subject)))] as Subject[];
  const due = stillHappeningDue(plan, today);
  const set = (p: Partial<ProgramFilter>) => setFilter({ ...filter, ...p });

  return (
    <>
      {due.length ? (
        <View style={{ marginTop: space.md, gap: space.sm }}>
          {due.map((p) => (
            <StillHappening key={p.id} plan={p} />
          ))}
        </View>
      ) : null}
      <T muted style={{ marginTop: space.md }}>Classes, clubs and camps from local organizers. Each badge says exactly what Freerange checked.</T>
      <Row wrap gap={6} style={{ marginTop: space.sm }}>
        <Button size="sm" icon="＋" title="Add a program you go to" onPress={() => router.push({ pathname: '/programs/mine/[id]', params: { id: 'new' } })} />
      </Row>

      <Section title="Filters">
        <Row wrap gap={6}>
          {home ? <Chip role="radio" label={getStateLaw(home)?.name ?? home} selected={state === home} onPress={() => setState(home)} /> : null}
          <Chip role="radio" label="Everywhere" selected={!state} onPress={() => setState(undefined)} />
        </Row>
        <Row wrap gap={6}>
          <Chip role="radio" label="Any distance" selected={filter.maxMiles === undefined} onPress={() => set({ maxMiles: undefined })} />
          {DISTANCE_BANDS.map((m) => (
            <Chip key={m} role="radio" label={`${m} mi`} selected={filter.maxMiles === m} onPress={() => set({ maxMiles: m })} />
          ))}
        </Row>
        {filter.maxMiles !== undefined && !family.zip ? <T v="caption" color={c.accentInk}>Add your ZIP in Settings to filter by distance.</T> : null}
        <Row wrap gap={6}>
          <Chip role="checkbox" label="🧒 Fits my kids’ ages" selected={fitKids} onPress={() => setFitKids(!fitKids)} />
          <Chip role="checkbox" label="Free only" selected={!!filter.freeOnly} onPress={() => set({ freeOnly: !filter.freeOnly })} />
          <Chip role="checkbox" label="★ Saved" selected={onlySaved} onPress={() => setOnlySaved(!onlySaved)} />
        </Row>
        <Row wrap gap={6}>
          <Chip role="radio" label="Any day" selected={filter.day === undefined} onPress={() => set({ day: undefined })} />
          {DAYS.map((d) => (
            <Chip key={d} role="radio" label={WEEKDAY_SHORT[d]} selected={filter.day === d} onPress={() => set({ day: filter.day === d ? undefined : d })} />
          ))}
        </Row>
        {subjects.length ? (
          <Row wrap gap={6}>
            <Chip role="radio" label="Any subject" selected={!filter.subject} onPress={() => set({ subject: undefined })} />
            {subjects.map((s) => (
              <Chip key={s} role="radio" label={`${SUBJECTS[s].icon} ${SUBJECTS[s].label}`} selected={filter.subject === s} onPress={() => set({ subject: filter.subject === s ? undefined : s })} />
            ))}
          </Row>
        ) : null}
      </Section>

      {!cloudEnabled ? (
        <Card style={{ marginTop: space.md }}>
          <AccountNote v="body" signIn="" deviceOnly="Programs come from organizers on Freerange, so they show only in the version with accounts. Programs you add yourself work here." />
        </Card>
      ) : null}
      {error ? <T color={c.danger}>{error}</T> : null}
      <Section title={list === null ? 'Programs' : `${shown.length} program${shown.length === 1 ? '' : 's'}`}>
        {list === null ? (
          <T muted>Loading…</T>
        ) : shown.length === 0 ? (
          <Empty
            icon="🗓️"
            title={all.length ? 'Nothing matches these filters' : state ? `No programs in ${getStateLaw(state)?.name ?? state} yet` : 'No programs yet'}
            body={all.length ? 'Try a wider distance or another day.' : 'Add one your family goes to, or ask its organizer to list it. Run a class or club? Add the organizer role in Settings → Your roles and list it.'}
          />
        ) : (
          <Stack gap={space.sm}>
            {shown.map((p) => (
              <ProgramListCard
                key={p.id}
                p={p}
                today={today}
                mine={'mine' in p ? { shared: sharedLabel(mine.find((m) => m.id === p.id)?.shared?.status) } : undefined}
                inPlan={inPlan.has(p.id)}
                saved={saved.includes(ref(p))}
              />
            ))}
          </Stack>
        )}
      </Section>
      {!live() && cloudEnabled ? <AccountNote signIn="Sign in to sign up inside Freerange, save programs on every device, and share your own with families nearby." deviceOnly="" /> : null}
      <T v="caption" muted style={{ marginTop: space.lg }}>Programs nobody has confirmed in 90 days are hidden until someone does. Always meet in public, and stay with your kids until you know a program.</T>
    </>
  );
}

const live = () => resourcesLive();

const sharedLabel = (status?: string) =>
  status === 'published' ? '📣 Shared with families nearby' : status === 'pending_review' ? '⏳ Sharing: waiting for a moderator' : status === 'declined' ? 'Not approved for sharing: see the note' : status === 'removed' ? '🚩 Taken down by Freerange' : undefined;
