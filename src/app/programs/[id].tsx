import { router, Stack as RouterStack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { AccountNote } from '@/components/AccountNote';
import { ReportSheet } from '@/components/market/ReportSheet';
import { OrganizerBadges } from '@/components/OrganizerBadges';
import { AddToPlanSheet, type PlanTarget } from '@/components/resources/AddToPlanSheet';
import { SplitEditor } from '@/components/resources/SplitEditor';
import { answerStillHappening } from '@/components/resources/StillHappening';
import { ageOn, todayKey } from '@/lib/dates';
import { placeLine } from '@/lib/organizer';
import { costLabel, money, programAges, programPlace, scheduleLabel, splitLabel, splitProblem, type PublicProgram } from '@/lib/programs';
import { asListing, confirmedLabel, fitsAge, milesBand, PROGRAM_STALE_DAYS, type PlanProgram } from '@/lib/resources/programsView';
import { getStateLaw } from '@/lib/states';
import type { FundingSource, SubjectShare } from '@/lib/types';
import { cloudEnabled } from '@/services/cloud';
import { openLink } from '@/services/links';
import { organizerPage, publicProgram, type OrganizerPage } from '@/services/organizerApi';
import { cancelSignup, mySignup, payForSignup, resourcesLive, setBookmark, setSignupSplit, shareFamilyProgram, signUp, unshareFamilyProgram, type Signup } from '@/services/resourcesApi';
import { useAccount } from '@/store/useAccount';
import { useStore } from '@/store/useStore';
import { Actions, Button, Card, Chip, ConfirmButton, Empty, Field, Pill, Row, Screen, Section, Sheet, space, Stack, T, useColors } from '@/ui';

/**
 * One program: an organizer's listing or a family's shared entry (from the server), or this
 * family's own entry (on the device). Schedule, place (the exact address only for public
 * places), cost, the organizer's badges, sign-up the way the listing was set up, "Add to
 * plan", "Still happening?", and a report button.
 */
export default function ProgramDetail() {
  const c = useColors();
  const { id, signup: returned } = useLocalSearchParams<{ id: string; signup?: string }>();
  const own = useStore((s) => s.familyPrograms.find((p) => p.id === id));
  const plan = useStore((s) => s.planPrograms.find((p) => p.programId === id));
  const saved = useStore((s) => s.savedResources.includes(own ? `mine:${id}` : `program:${id}`));
  const family = useStore((s) => s.family);
  const kids = useStore((s) => s.children);
  const live = useAccount((s) => cloudEnabled && !!s.userId && !!s.familyId && !s.conflict);
  const [listing, setListing] = useState<PublicProgram | null | undefined>(own ? null : undefined);
  const [org, setOrg] = useState<OrganizerPage>();
  const [signup, setSignup] = useState<Signup | undefined>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [adding, setAdding] = useState<PlanTarget | undefined>();
  const [signing, setSigning] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState('');

  const loadSignup = useCallback(() => {
    if (!resourcesLive() || own) return;
    mySignup(id).then(setSignup).catch(() => {});
  }, [id, own]);

  useEffect(() => {
    if (own || !cloudEnabled) return;
    let alive = true;
    publicProgram(id, family?.zip)
      .then(async (prog) => {
        if (!alive) return;
        setListing(prog ?? null);
        if (prog?.organizerId) setOrg(await organizerPage(prog.organizerId).catch(() => undefined));
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [id, own, family?.zip]);
  useEffect(loadSignup, [loadSignup, live]);

  const p: (PublicProgram & { mine?: true }) | null | undefined = own ? asListing(own) : listing;
  if (error) return <Screen edges={[]}><T color={c.danger}>{error}</T></Screen>;
  if (!own && !cloudEnabled) return <Screen edges={[]}><Empty icon="🗓️" title="This program isn’t on this device" action={<AccountNote v="body" signIn="" deviceOnly="Programs come from organizers on Freerange, so they show only in the version with accounts." />} /></Screen>;
  if (p === undefined) return <Screen edges={[]}><T muted>Loading…</T></Screen>;
  if (p === null) return <Screen edges={[]}><Empty icon="🗓️" title="This program isn’t listed" body="It may have been paused or removed by its organizer." /></Screen>;

  const today = todayKey();
  const band = milesBand(p.miles);
  const toggleSave = () => {
    const ref = own ? `mine:${id}` : `program:${id}`;
    const on = useStore.getState().toggleSaved(ref);
    if (resourcesLive() && !own) setBookmark(ref, on).catch(() => {});
  };
  const target = (sig?: Signup): PlanTarget => ({
    ...p,
    id: p.id,
    source: own ? 'mine' : 'listing',
    organizerName: own ? undefined : p.organizerName,
    place: programPlace(p),
    subjectSplit: sig?.split.length ? sig.split : p.subjectSplit,
    signup: sig && sig.status === 'active' ? { id: sig.id, childIds: sig.kids.map((k) => k.ref), paid: sig.amountCents > 0 } : undefined,
  });
  const onAdded = (pl: PlanProgram, split: SubjectShare[]) => {
    setAdding(undefined);
    setNotice(`Added to your plan. It shows in ${pl.childIds.length === 1 ? 'your kid’s' : 'the kids’'} days; hours count once you confirm they went.`);
    if (pl.signupId && JSON.stringify(split) !== JSON.stringify(signup?.split ?? [])) setSignupSplit(pl.signupId, split).catch(() => {});
  };
  const act = async (what: string, fn: () => Promise<void>) => {
    setBusy(what);
    setError('');
    try {
      await fn();
    } catch (e) {
      setNotice('');
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy('');
    }
  };

  return (
    <Screen edges={[]}>
      <RouterStack.Screen options={{ title: own ? 'Your program' : 'Program' }} />
      <T v="display">{p.title}</T>
      {own ? (
        <T muted>Your family’s entry · {own.shared?.status === 'published' ? '📣 shared with families nearby' : own.shared?.status === 'pending_review' ? '⏳ waiting for a moderator before it’s shared' : '🔒 private: only your family sees it'}</T>
      ) : (
        <T muted>by {p.organizerName}</T>
      )}
      {p.listerKind === 'organizer' && !own ? <OrganizerBadges badges={p.organizerBadges} /> : null}
      {p.stale ? <Card tint={c.accentSoft} style={{ marginTop: space.sm }}><T v="caption">⚠️ No one has confirmed this program in over {PROGRAM_STALE_DAYS} days, so it’s hidden from browsing until someone does. Check with the organizer before you go.</T></Card> : null}
      {own?.shared?.reviewNote && own.shared.status === 'declined' ? <Card tint={c.accentSoft} style={{ marginTop: space.sm }}><T v="caption">Moderator’s note: {own.shared.reviewNote}</T></Card> : null}
      {notice || returned === 'done' ? <Card tint={c.successSoft} style={{ marginTop: space.sm }}><T color={c.successInk} accessibilityLiveRegion="polite">{notice || 'Payment finished: your sign-up is confirmed.'}</T></Card> : null}

      <Card style={{ marginTop: space.md }}>
        <Stack gap={space.xs}>
          <T>🧒 {programAges(p.ageMin, p.ageMax)}{kids.length ? ` · fits ${kids.filter((k) => fitsAge(p, ageOn(k.birthdate, today))).map((k) => k.name).join(', ') || 'none of your kids'}` : ''}</T>
          <T>🗓️ {scheduleLabel(p.schedule)}</T>
          {p.schedule.kind !== 'flexible' && p.schedule.notes ? <T v="caption" muted>{p.schedule.notes}</T> : null}
          <T>📍 {programPlace(p)}{band ? ` · ${band}` : ''}</T>
          <T>💵 {costLabel(p)}</T>
          {p.subjectSplit.length ? <T>📚 {own ? 'Hours count toward' : 'Suggested hours'}: {splitLabel(p.subjectSplit)}</T> : null}
          <T v="caption" muted>{confirmedLabel(p.lastConfirmedAt, today)}</T>
        </Stack>
      </Card>
      {p.description ? <T style={{ marginTop: space.md }}>{p.description}</T> : null}
      {error ? <T color={c.danger} style={{ marginTop: space.sm }}>{error}</T> : null}

      <Row wrap gap={6} style={{ marginTop: space.md }}>
        <Button size="sm" kind="secondary" title={saved ? '★ Saved' : '☆ Save'} onPress={toggleSave} accessibilityLabel={saved ? 'Unsave this program' : 'Save this program'} />
        {own ? <Button size="sm" kind="secondary" title="Edit" onPress={() => router.push({ pathname: '/programs/mine/[id]', params: { id } })} /> : null}
        {!own && cloudEnabled ? <Button size="sm" kind="ghost" title="🚩 Report" onPress={() => setReporting(true)} accessibilityLabel="Report this program" /> : null}
      </Row>

      {!own ? (
        <Section title="Sign up">
          {p.signupMode === 'external_link' && p.signupUrl ? (
            <>
              <Button title="Sign up on the organizer’s site ↗" onPress={() => openLink(p.signupUrl)} />
              <T v="caption" muted>Opens {p.signupUrl.replace(/^https?:\/\//, '').split('/')[0]}. Sign-ups and payments there are between you and the organizer.</T>
            </>
          ) : p.signupMode === 'in_app' ? (
            !live ? (
              <AccountNote v="body" signIn="Sign in (Settings → Account & sync) to sign up inside Freerange." deviceOnly="Signing up in Freerange needs an account." />
            ) : signup?.status === 'active' ? (
              <Card tint={c.successSoft}>
                <T v="heading" color={c.successInk}>✓ Signed up: {signup.kids.map((k) => k.name).join(', ')}</T>
                {signup.amountCents ? <T v="caption">Paid {money(signup.amountCents)}{signup.demo ? ' (demo payment: no card was charged)' : ''}.</T> : null}
                <T v="caption" muted>The organizer sees your kids’ first names and ages on the roster. When they mark attendance, the hours land in your records.</T>
                <Row>
                  <ConfirmButton title="Cancel sign-up" question="Cancel this sign-up?" body={signup.amountCents ? 'Ask the organizer about refunds; Freerange doesn’t refund program fees.' : undefined} confirm="Cancel sign-up" onConfirm={() => act('cancel', async () => { await cancelSignup(signup.id); loadSignup(); })} />
                </Row>
              </Card>
            ) : signup?.status === 'pending_payment' ? (
              <Card tint={c.accentSoft}>
                <T>Waiting for payment: {money(signup.amountCents)} for {signup.kids.map((k) => k.name).join(', ')}.</T>
                <Button title={`Pay ${money(signup.amountCents)}`} loading={busy === 'pay'} onPress={() => act('pay', async () => { await pay(signup); })} />
              </Card>
            ) : (
              <>
                <Button title="Sign up in Freerange" onPress={() => setSigning(true)} />
                <T v="caption" muted>{p.costUnit === 'free' ? 'Free.' : `${costLabel(p)} per kid, paid through Freerange’s secure checkout.`} The organizer sees your kids’ first names and ages, never your address.</T>
              </>
            )
          ) : (
            <T muted>No sign-up: check the details with the organizer, then just go.</T>
          )}
        </Section>
      ) : null}

      <Section title="Your plan">
        {plan ? (
          <Card>
            <T v="heading">✓ In your plan{plan.childIds.length ? ` for ${kids.filter((k) => plan.childIds.includes(k.id)).map((k) => k.name).join(' & ')}` : ''}</T>
            <T v="caption" muted>{plan.split.length ? `Hours count toward ${splitLabel(plan.split)}` : 'Hours count as Other'}{plan.travelMin ? ` · ${plan.travelMin} min travel` : ''}. They count only once you or the organizer confirm a session.</T>
            <Row wrap gap={6}>
              <Button size="sm" kind="secondary" title="Edit split & travel" onPress={() => setEditing(true)} />
              <Button size="sm" kind="secondary" title="Still happening ✓" onPress={() => act('still', async () => { await answerStillHappening(plan, true); setNotice('Thanks for confirming it’s still happening.'); })} />
              <ConfirmButton title="Remove from plan" question={`Take “${p.title}” out of your plan?`} body="Hours you already confirmed stay in your records." confirm="Remove" onConfirm={() => useStore.getState().removePlanProgram(plan.id)} />
            </Row>
          </Card>
        ) : (
          <>
            <Button title="Add to plan" icon="🗓️" onPress={() => setAdding(target(signup))} />
            <T v="caption" muted>It goes in your weekly rhythm{p.schedule.kind === 'once' ? ' (one date)' : ''}. A calendar entry alone never logs hours: you confirm each session, or the organizer does.</T>
          </>
        )}
      </Section>

      {own ? <OwnEntryActions id={id} /> : null}

      {org ? (
        <Section title={`About ${org.displayName}`}>
          {org.bio ? <T>{org.bio}</T> : null}
          <T v="caption" muted>{placeLine(org.place)}</T>
          {org.website ? <T v="caption" muted>{org.website}</T> : null}
        </Section>
      ) : null}
      <T v="caption" muted style={{ marginTop: space.lg }}>Always meet in public, and stay with your kids until you know the program.</T>

      <AddToPlanSheet target={adding} onClose={() => setAdding(undefined)} onAdded={onAdded} />
      {!own ? <ReportSheet target={reporting ? { kind: 'program', id } : undefined} name={p.title} onClose={() => setReporting(false)} /> : null}
      <SignupSheet visible={signing} program={p} onClose={() => setSigning(false)} onDone={async (s) => {
        setSigning(false);
        setSignup(s);
        if (s.status === 'pending_payment') await act('pay', () => pay(s));
        else setNotice(`Signed up: ${s.kids.map((k) => k.name).join(', ')}. Add it to your plan so it shows in their days.`);
      }} />
      {plan ? <EditPlanSheet visible={editing} plan={plan} suggested={p.subjectSplit} onClose={() => setEditing(false)} /> : null}
    </Screen>
  );

  async function pay(s: Signup) {
    const r = await payForSignup(s, id);
    if (r.status === 'error') throw new Error(r.message);
    if (r.status === 'pending') return setNotice(r.message);
    setSignup(r.signup);
    // The fee lands in Expenses once (ESA where they chose it), like a Marketplace purchase.
    const store = useStore.getState();
    const xid = `x-ps-${r.signup.id}`;
    if (r.signup.amountCents > 0 && !store.expenses.some((e) => e.id === xid))
      store.upsertExpense({ id: xid, date: today, vendor: p!.organizerName, description: `${p!.title}: sign-up for ${r.signup.kids.map((k) => k.name).join(', ')}${r.signup.demo ? ' (demo payment)' : ''}`, amount: r.signup.amountCents / 100, category: 'classes', fundingSource: r.signup.fundingSource, approvedVendor: r.signup.fundingSource === 'esa' });
    setNotice(`Signed up and paid ${money(r.signup.amountCents)}${r.signup.demo ? ' (demo payment: no card was charged)' : ''}. It’s in Expenses too.`);
  }
}

/** Sign up inside Freerange: which kids (first names and ages go to the organizer), and how it's paid. */
function SignupSheet({ visible, program: p, onClose, onDone }: { visible: boolean; program: PublicProgram; onClose: () => void; onDone: (s: Signup) => void }) {
  const c = useColors();
  const kids = useStore((s) => s.children);
  const family = useStore((s) => s.family);
  const today = todayKey();
  const [childIds, setChildIds] = useState<string[]>(() => kids.filter((k) => fitsAge(p, ageOn(k.birthdate, today))).map((k) => k.id));
  const [label, setLabel] = useState(family?.parentName ?? '');
  const [funding, setFunding] = useState<FundingSource>('out_of_pocket');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const law = family ? getStateLaw(family.stateCode) : undefined;
  const esa = law?.funding.find((f) => f.kind === 'esa');
  const paid = p.costUnit !== 'free' && p.costCents > 0;
  const total = paid ? p.costCents * childIds.length : 0;
  const send = async () => {
    setBusy(true);
    setError('');
    try {
      const chosen = kids.filter((k) => childIds.includes(k.id)).map((k) => ({ ref: k.id, name: k.name.split(' ')[0].slice(0, 40), age: ageOn(k.birthdate, today) }));
      onDone(await signUp(p.id, chosen, p.subjectSplit, label.trim(), funding));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={`Sign up for “${p.title}”`}>
      <T v="label">Who’s going</T>
      <Row wrap gap={6}>
        {kids.map((k) => (
          <Chip key={k.id} role="checkbox" label={`${k.avatar} ${k.name}`} selected={childIds.includes(k.id)} onPress={() => setChildIds(childIds.includes(k.id) ? childIds.filter((x) => x !== k.id) : [...childIds, k.id])} />
        ))}
      </Row>
      <T v="caption" muted>The organizer sees first names and ages only.</T>
      <Field label="Your name for the roster" value={label} onChangeText={setLabel} maxLength={60} placeholder="Pat L." />
      {paid ? (
        <>
          <T v="label">Pay with</T>
          <Row wrap gap={6}>
            <Chip role="radio" label="Out of pocket" selected={funding === 'out_of_pocket'} onPress={() => setFunding('out_of_pocket')} />
            {esa ? <Chip role="radio" label={`ESA funds (${esa.name})`} selected={funding === 'esa'} onPress={() => setFunding('esa')} /> : null}
          </Row>
          <T>Total: {money(total)} ({money(p.costCents)} × {childIds.length || 0})</T>
        </>
      ) : null}
      {error ? <T color={c.danger}>{error}</T> : null}
      <Actions>
        <Button kind="ghost" title="Cancel" onPress={onClose} />
        <Button title={paid ? `Sign up and pay ${money(total)}` : 'Sign up'} loading={busy} disabled={!childIds.length || !label.trim()} reason="Pick at least one kid and add your name" onPress={send} />
      </Actions>
    </Sheet>
  );
}

/** Change the family's own split and travel time for a program in the plan. */
function EditPlanSheet({ visible, plan, suggested, onClose }: { visible: boolean; plan: PlanProgram; suggested: SubjectShare[]; onClose: () => void }) {
  const [split, setSplit] = useState(plan.split);
  const [travel, setTravel] = useState(String(plan.travelMin || 0));
  const problem = splitProblem(split);
  const save = () => {
    useStore.getState().updatePlanProgram(plan.id, { split, travelMin: Number(travel.replace(/\D/g, '')) || 0 });
    if (plan.signupId && resourcesLive()) setSignupSplit(plan.signupId, split).catch(() => {});
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={`${plan.title}: split & travel`}>
      <T v="caption" muted>Upcoming sessions use the new split; hours already confirmed keep theirs.</T>
      <SplitEditor value={split} onChange={setSplit} suggested={suggested} />
      <Field label="Travel time (minutes)" keyboardType="number-pad" value={travel} onChangeText={setTravel} maxLength={3} />
      <Actions>
        <Button kind="ghost" title="Cancel" onPress={onClose} />
        <Button title="Save" disabled={!!problem} reason={problem ? `Needs ${problem}` : undefined} onPress={save} />
      </Actions>
    </Sheet>
  );
}

/** The family's own entry: share it with families nearby (moderated first), stop sharing, or delete it. */
function OwnEntryActions({ id }: { id: string }) {
  const c = useColors();
  const entry = useStore((s) => s.familyPrograms.find((p) => p.id === id));
  const live = useAccount((s) => cloudEnabled && !!s.userId && !!s.familyId && !s.conflict);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  if (!entry) return null;
  const share = async () => {
    setBusy(true);
    setError('');
    try {
      const shared = await shareFamilyProgram(entry);
      useStore.getState().upsertFamilyProgram({ ...entry, shared });
      setMsg(shared.status === 'published' ? 'Shared with families nearby.' : 'Sent to Freerange moderators. Families nearby see it once a moderator approves it; your family’s name is never shown.');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const unshare = async () => {
    if (!entry.shared) return;
    await unshareFamilyProgram(entry.shared.id).catch((e) => setError(e instanceof Error ? e.message : String(e)));
    useStore.getState().upsertFamilyProgram({ ...entry, shared: undefined });
    setMsg('No longer shared. It’s private to your family again.');
  };
  return (
    <Section title="Sharing">
      {entry.shared ? <Pill text={entry.shared.status === 'published' ? '📣 Shared' : entry.shared.status === 'pending_review' ? '⏳ Waiting for a moderator' : entry.shared.status === 'declined' ? 'Not approved' : entry.shared.status} /> : <T muted>🔒 Private: only your family sees it.</T>}
      {msg ? <T color={c.successInk} accessibilityLiveRegion="polite">{msg}</T> : null}
      {error ? <T color={c.danger}>{error}</T> : null}
      {live ? (
        <Row wrap gap={6}>
          {!entry.shared || entry.shared.status === 'declined' || entry.shared.status === 'paused' ? (
            <Button title={entry.shared ? 'Share again' : 'Share with families nearby'} loading={busy} onPress={share} />
          ) : null}
          {entry.shared ? <Button kind="secondary" title="Stop sharing" onPress={unshare} /> : null}
        </Row>
      ) : (
        <AccountNote signIn="Sign in to share it with families nearby (a moderator checks it first)." deviceOnly="Sharing with other families needs an account." />
      )}
      <T v="caption" muted>Shared entries show the program, not your family: no names, and only a public place’s address.</T>
      <Row>
        <ConfirmButton
          title="Delete entry"
          question={`Delete “${entry.title}”?`}
          body="It’s removed from your plan too. Hours you already confirmed stay in your records."
          confirm="Delete"
          onConfirm={async () => {
            if (entry.shared && live) await unshareFamilyProgram(entry.shared.id).catch(() => {});
            const s = useStore.getState();
            for (const pl of s.planPrograms.filter((x) => x.programId === id)) s.removePlanProgram(pl.id);
            s.removeFamilyProgram(id);
            router.replace({ pathname: '/resources', params: { part: 'find' } });
          }}
        />
      </Row>
    </Section>
  );
}
