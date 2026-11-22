import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { MaterialsEditor } from '@/components/LessonMaterials';
import { PlanSwitcher } from '@/components/PlanSwitcher';
import { PlanUpdateSheet, UpdateBanner, usePlanUpdates } from '@/components/PlanUpdate';
import { normalizeClassCode } from '@/lib/coop';
import { doneFor, forChild } from '@/lib/curriculum';
import { formatDate } from '@/lib/dates';
import { uid } from '@/lib/id';
import { LEVEL_LABEL, planLevels, planThemes } from '@/lib/package';
import { CURRICULUM_PRESETS, paceSummary, pacing, rateWords } from '@/lib/pacing';
import { parseCount } from '@/lib/parse';
import { PHILOSOPHY_INFO } from '@/lib/quiz';
import { SUBJECT_LIST, SUBJECTS, subjectLabel } from '@/lib/subjects';
import type { Curriculum, RhythmBlock, Subject } from '@/lib/types';
import { generateUnitStudy, TIER_LABEL, type UnitPlan } from '@/lib/unitStudy';
import { leaveClass, setShareNames } from '@/services/coopApi';
import { useStore } from '@/store/useStore';
import { Actions, Button, Card, Chip, DateField, Empty, Field, Pill, Progress, Row, Screen, Section, Sheet, space, Stack, T, useColors, useConfirm } from '@/ui';

type Tab = 'curricula' | 'unit';

const STATE_LABEL = {
  ahead: { text: 'Ahead', emoji: '🚀' },
  on_track: { text: 'On track', emoji: '✅' },
  behind: { text: 'Re-paced', emoji: '🌿' },
  done: { text: 'Finished', emoji: '🎓' },
  not_started: { text: 'Starts soon', emoji: '⏳' },
  overdue: { text: 'Behind schedule', emoji: '🗓️' },
} as const;

export default function CurriculumHub() {
  const c = useColors();
  const curricula = useStore((s) => s.curricula);
  const kids = useStore((s) => s.children);
  const family = useStore((s) => s.family)!;
  const { upsertCurriculum, removeCurriculum, upsertBlock } = useStore.getState();
  const [editing, setEditing] = useState<Curriculum | 'new' | null>(null);
  const [materialsFor, setMaterialsFor] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [joining, setJoining] = useState(false);
  const [classCode, setClassCode] = useState('');
  const materialsCur = curricula.find((k) => k.id === materialsFor);
  const updates = usePlanUpdates();
  const [reviewing, setReviewing] = useState<string | null>(null);
  // Opened from a notification: show that plan's update.
  const { review, tab: tabParam } = useLocalSearchParams<{ review?: string; tab?: string }>();
  const tab: Tab = tabParam === 'unit' ? 'unit' : 'curricula';
  const reviewCur = curricula.find((k) => k.id === (reviewing ?? review));
  const pendingUpdates = curricula.filter((k) => updates[k.id]);
  // The explainer is for getting started; once there's a curriculum it folds away.
  const [explainerOpen, setExplainerOpen] = useState(false);
  const showExplainer = curricula.length === 0 || explainerOpen;
  const confirm = useConfirm();

  const [theme, setTheme] = useState('');
  const [plan, setPlan] = useState<UnitPlan | null>(null);
  const [scheduled, setScheduled] = useState(false);
  const primary = family.philosophy?.breakdown[0]?.philosophy;

  const scheduleUnit = () => {
    if (!plan) return;
    const block: RhythmBlock = {
      id: uid('b'),
      title: `Unit Study: ${plan.theme}`,
      subject: 'history',
      childIds: kids.map((k) => k.id),
      mode: 'group',
      start: '13:30',
      durationMin: 45,
      days: [1, 2, 3, 4, 5],
      icon: '🧭',
      steps: [plan.days[0].together],
    };
    upsertBlock(block);
    setScheduled(true);
  };

  return (
    <Screen>
      <T v="display">My Curriculum</T>
      <T muted>Everything your kids are learning, paced lesson by lesson — from the Marketplace, a book you own, or one you made in Studio.</T>
      <View style={{ marginTop: space.lg }}>
        <PlanSwitcher value={tab} />
      </View>

      {tab === 'curricula' ? (
        <>
          <Section title="Your curricula" subtitle="Missed days are re-spread across the rest of the year — no backlog, no guilt." action={<Button size="sm" icon="＋" title="Add" onPress={() => setAdding(true)} />}>
            {pendingUpdates.length ? (
              <Card tint={c.primarySoft} label="Plan updates">
                <Row wrap style={{ justifyContent: 'space-between' }}>
                  <T style={{ flex: 1, minWidth: 180, fontWeight: '700' }}>
                    ✨ {pendingUpdates.length === 1 ? `1 plan has an update: ${pendingUpdates[0].name}` : `${pendingUpdates.length} plans have updates`}
                  </T>
                  <Button size="sm" title="Review" onPress={() => setReviewing(pendingUpdates[0].id)} />
                </Row>
              </Card>
            ) : null}
            {curricula.length === 0 ? (
              <Empty
                icon="📚"
                title="No curricula yet"
                body="Find one in the Marketplace, or add a textbook you already own with its lesson count, and Freerange calculates your weekly pace."
                action={<Button title="Browse the Marketplace" onPress={() => router.push('/market')} />}
              />
            ) : (
              <Stack>
                {curricula.map((k) => (
                  <Card key={k.id}>
                    <T v="heading">{SUBJECTS[k.subject].icon} {k.name}</T>
                    <T v="caption" muted>
                      {k.childIds.map((id) => kids.find((x) => x.id === id)?.name).filter(Boolean).join(', ')} · finish by {formatDate(k.targetEndDate, { month: 'short', day: 'numeric', year: 'numeric' })}
                    </T>
                    {k.coopClassId || k.coopTeacher ? <CoopInfo curriculum={k} onLeave={() => confirm.ask('Leave this co-op class?', () => leaveClass(k.id, k.coopClassId!), { confirm: 'Leave', body: 'You keep the plan and your kids’ progress. It just stops getting the teacher’s updates, and the teacher no longer sees your progress.' })} /> : null}
                    {updates[k.id] ? <UpdateBanner info={updates[k.id]} onPress={() => setReviewing(k.id)} /> : null}
                    {k.childIds.map((id) => (
                      <KidProgress key={id} curriculum={k} childId={id} named={k.childIds.length > 1} />
                    ))}
                    <Row wrap>
                      <Button size="sm" kind="secondary" title={`📖 Lesson links & files${k.materials?.length ? ` (${k.materials.length})` : ''}`} onPress={() => setMaterialsFor(k.id)} />
                      <Button size="sm" kind="ghost" title="Edit" onPress={() => setEditing(k)} />
                    </Row>
                  </Card>
                ))}
              </Stack>
            )}
          </Section>
          {showExplainer ? (
            <Section title="Where curricula come from" action={curricula.length ? <Button size="sm" kind="ghost" title="Hide" onPress={() => setExplainerOpen(false)} /> : undefined}>
              <Card>
                <T>
                  <T style={{ fontWeight: '700' }}>🛍️ The Marketplace</T> — publishers list their curricula and families list used or homemade ones. Compare ratings and reviews, filter by your kids&apos; grades and your teaching style, then buy and add it to your plan in one step.
                </T>
                <T>
                  <T style={{ fontWeight: '700' }}>📦 What you already own</T> — tap <T style={{ fontWeight: '700' }}>＋ Add</T>, choose <T style={{ fontWeight: '700' }}>Just track lessons</T>, and enter the lesson count (popular programs are one tap). Freerange doesn&apos;t need to sell it to pace it.
                </T>
                <T>
                  <T style={{ fontWeight: '700' }}>📕 Lesson by lesson</T> — paste a book&apos;s table of contents and Studio turns it into daily lessons with page ranges (private to your family). Or build your own, or adapt a free online course.
                </T>
                <Row wrap>
                  <Button title="Browse the Marketplace" onPress={() => router.push('/market')} />
                  {primary ? <Button kind="secondary" title={`${PHILOSOPHY_INFO[primary].emoji} Picks for ${PHILOSOPHY_INFO[primary].label}`} onPress={() => router.push({ pathname: '/market', params: { style: primary } })} /> : null}
                  <Button kind="secondary" title="📕 Convert a book you own" onPress={() => router.push({ pathname: '/studio/import', params: { from: 'book' } })} />
                  <Button kind="ghost" title="🎨 Make your own in Studio" onPress={() => router.push('/studio/new')} />
                </Row>
              </Card>
            </Section>
          ) : (
            <Row style={{ marginTop: space.lg }}>
              <Button kind="ghost" title="Where curricula come from ›" onPress={() => setExplainerOpen(true)} />
            </Row>
          )}
        </>
      ) : (
        <>
          <Section title="Generate a 2-week unit study" subtitle="Everyone shares one theme; each child works at their own depth.">
            <Row gap={space.sm} align="flex-end">
              <View style={{ flex: 1 }}>
                <Field placeholder="Space Exploration, Ancient Egypt, Oceans…" value={theme} onChangeText={setTheme} />
              </View>
              <Button title="Generate" disabled={!theme.trim() || kids.length === 0} onPress={() => { setPlan(generateUnitStudy(theme, kids)); setScheduled(false); }} />
            </Row>
            <Row wrap gap={6}>
              {[...new Set([...family.interests, ...kids.flatMap((k) => k.passions)])].slice(0, 8).map((i) => (
                <Chip key={i} label={i} onPress={() => setTheme(i)} />
              ))}
            </Row>
          </Section>
          {plan ? (
            <Section title={`🧭 ${plan.theme}`} action={<Button size="sm" title={scheduled ? 'Added to rhythm ✓' : 'Add to rhythm'} disabled={scheduled} onPress={scheduleUnit} />}>
              <Stack>
                {plan.days.map((d) => (
                  <Card key={d.day}>
                    <T v="heading">Day {d.day} · {SUBJECTS[d.focus].icon} {subjectLabel(d.focus)}</T>
                    <T v="caption" color={c.groupInk}>🔵 Together: {d.together}</T>
                    {d.perChild.map((p) => {
                      const k = kids.find((x) => x.id === p.childId);
                      return (
                        <T key={p.childId} v="caption">
                          {k?.avatar} <T v="caption" style={{ fontWeight: '700' }}>{k?.name}</T> ({TIER_LABEL[p.tier]}): {p.activity}
                        </T>
                      );
                    })}
                  </Card>
                ))}
              </Stack>
            </Section>
          ) : null}
        </>
      )}

      <Sheet visible={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add curriculum' : 'Edit curriculum'}>
        {editing !== null ? (
          <CurriculumForm
            initial={editing === 'new' ? undefined : editing}
            onSave={(k) => {
              upsertCurriculum(k);
              setEditing(null);
            }}
            onDelete={editing === 'new' ? undefined : () => confirm.ask(`Remove ${editing.name}?`, () => { removeCurriculum(editing.id); setEditing(null); }, { confirm: 'Remove' })}
          />
        ) : null}
      </Sheet>
      <Sheet visible={adding} onClose={() => setAdding(false)} title="Add a curriculum">
        <Stack>
          {(
            [
              { icon: '🛍️', title: 'Find one in the Marketplace', body: 'Browse by your kids’ grades and your style, read reviews, and add it to your plan with every lesson scheduled.', go: () => router.push('/market') },
              { icon: '📕', title: 'Convert a book you own', body: 'Paste its table of contents and get daily lessons with page ranges. Private to your family.', go: () => router.push({ pathname: '/studio/import', params: { from: 'book' } }) },
              { icon: '🎨', title: 'Create your own in Studio', body: 'Write lessons from scratch, import a spreadsheet, or adapt a free online course.', go: () => router.push('/studio/new') },
              { icon: '👩‍🏫', title: 'Join a co-op class', body: 'Got an invite code from a teacher? Get the class plan and go at your own pace.', go: () => setJoining(true) },
              { icon: '🔢', title: 'Just track lessons', body: 'Already have a curriculum and only want pacing? Enter its lesson count.', go: () => setEditing('new') },
            ] as const
          ).map((o) => (
            <Card
              key={o.title}
              onPress={() => {
                setAdding(false);
                o.go();
              }}>
              <T v="heading">{o.icon} {o.title}</T>
              <T v="caption" muted>{o.body}</T>
            </Card>
          ))}
        </Stack>
      </Sheet>
      <Sheet visible={joining} onClose={() => setJoining(false)} title="Join a co-op class">
        <T muted>Enter the invite code from the teacher (or open the link they sent).</T>
        <Field label="Class code" placeholder="ABCD2345" value={classCode} onChangeText={(t) => setClassCode(t.toUpperCase())} autoCapitalize="characters" autoComplete="off" maxLength={12} />
        <Row style={{ justifyContent: 'flex-end' }}>
          <Button kind="secondary" title="Cancel" onPress={() => setJoining(false)} />
          <Button
            title="Find the class"
            disabled={normalizeClassCode(classCode).length < 6}
            onPress={() => {
              setJoining(false);
              router.push({ pathname: '/coop/[code]', params: { code: normalizeClassCode(classCode) } });
            }}
          />
        </Row>
      </Sheet>
      <Sheet visible={!!materialsCur} onClose={() => setMaterialsFor(null)} title={`📖 ${materialsCur?.name ?? ''}`}>
        {materialsCur ? <MaterialsEditor curriculumId={materialsCur.id} /> : null}
      </Sheet>
      <PlanUpdateSheet curriculum={reviewCur} info={reviewCur ? updates[reviewCur.id] : undefined} onClose={() => {
          setReviewing(null);
          if (review) router.setParams({ review: undefined });
        }}
      />
      {confirm.element}
    </Screen>
  );
}

/** Where a co-op plan comes from, what the teacher sees, and leaving. */
function CoopInfo({ curriculum: k, onLeave }: { curriculum: Curriculum; onLeave: () => void }) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!k.coopClassId) return <T v="caption" muted>👩‍🏫 From {k.coopTeacher}’s co-op class (you left it).</T>;
  if (k.coopEnded) return <T v="caption" muted>👩‍🏫 {k.coopTeacher}’s co-op class has ended (or you were removed), so this plan won’t get updates.</T>;
  const toggle = async () => {
    setBusy(true);
    setError('');
    try {
      await setShareNames(k.id, k.coopClassId!, !k.coopShareNames);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card tint={c.surfaceAlt}>
      <T v="label">👩‍🏫 Co-op class with {k.coopTeacher}</T>
      <T v="caption" muted>The teacher sees how many lessons each student has finished{k.coopShareNames ? ', with their first names' : ', but not their names'}.</T>
      <Row wrap>
        <Button size="sm" kind="secondary" loading={busy} title={k.coopShareNames ? 'Hide names from the teacher' : 'Show the teacher first names'} onPress={toggle} />
        <Button size="sm" kind="ghost" title="Leave class" onPress={onLeave} />
      </Row>
      {error ? <T v="caption" color={c.danger}>{error}</T> : null}
    </Card>
  );
}

/** One student's progress and pace through a curriculum: one plain line, details on request. */
function KidProgress({ curriculum, childId, named }: { curriculum: Curriculum; childId: string; named: boolean }) {
  const c = useColors();
  const kid = useStore((s) => s.children.find((x) => x.id === childId));
  const { adjustLessons, upsertCurriculum } = useStore.getState();
  const done = doneFor(curriculum, childId);
  const p = pacing(forChild(curriculum, childId), undefined);
  const st = STATE_LABEL[p.state];
  const summary = paceSummary(curriculum, p);
  const [details, setDetails] = useState(false);
  // "+1 lesson" can be taken back for a few seconds (instead of a tiny "−1" right next to it).
  const [undo, setUndo] = useState(false);
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(false), 6000);
    return () => clearTimeout(t);
  }, [undo]);
  return (
    <Stack gap={4} style={named ? { borderTopWidth: 1, borderColor: c.border, paddingTop: space.sm } : undefined}>
      <Row style={{ justifyContent: 'space-between' }} wrap>
        <T v="label" style={{ flex: 1 }}>{named ? `${kid?.avatar ?? ''} ${kid?.name ?? 'Student'} · ` : ''}{done} / {curriculum.totalLessons} lessons</T>
        <Pill text={`${st.emoji} ${st.text}`} bg={p.state === 'behind' || p.state === 'overdue' ? c.accentSoft : c.primarySoft} fg={p.state === 'behind' || p.state === 'overdue' ? c.accentInk : c.text} />
      </Row>
      <Progress value={done / curriculum.totalLessons} />
      <T v="caption" style={{ fontWeight: '700' }}>{summary.lead}</T>
      {p.state === 'overdue' && p.projectedFinish ? (
        <Card tint={c.accentSoft}>
          <T v="label" color={c.accentInk}>Behind schedule — extend the end date to {formatDate(p.projectedFinish, { month: 'short', day: 'numeric', year: 'numeric' })}?</T>
          <T v="caption" color={c.accentInk}>That keeps {rateWords(p.lessonsPerWeek)}{named ? ` for ${kid?.name ?? 'this student'}` : ''}.</T>
          <Row wrap>
            <Button size="sm" title={`Extend to ${formatDate(p.projectedFinish, { month: 'short', day: 'numeric' })}`} onPress={() => upsertCurriculum({ ...curriculum, targetEndDate: p.projectedFinish! })} />
          </Row>
        </Card>
      ) : null}
      {summary.details.length ? (
        details ? (
          <Stack gap={2}>
            {summary.details.map((d) => (
              <T key={d} v="caption" muted>{d}</T>
            ))}
            <Row>
              <Button size="sm" kind="ghost" title="Hide details" onPress={() => setDetails(false)} />
            </Row>
          </Stack>
        ) : (
          <Row>
            <Button size="sm" kind="ghost" title={`${summary.why} ›`} onPress={() => setDetails(true)} />
          </Row>
        )
      ) : null}
      <Row wrap>
        <Button size="sm" title={named ? `+1 lesson for ${kid?.name ?? 'student'}` : '+1 lesson'} disabled={done >= curriculum.totalLessons} onPress={() => { adjustLessons(curriculum.id, 1, childId); setUndo(true); }} />
        {undo ? <Button size="sm" kind="ghost" title="Undo" accessibilityLabel={`Undo +1 lesson${named ? ` for ${kid?.name ?? 'student'}` : ''}`} onPress={() => { adjustLessons(curriculum.id, -1, childId); setUndo(false); }} /> : null}
      </Row>
      <VersionPicker curriculum={curriculum} childId={childId} name={kid?.name} />
    </Stack>
  );
}

/** Easier/harder level and interest theme for one student, when the plan offers them. */
function VersionPicker({ curriculum, childId, name }: { curriculum: Curriculum; childId: string; name?: string }) {
  const levels = planLevels(curriculum.outline);
  const themes = planThemes(curriculum.outline);
  if (!levels.length && !themes.length) return null;
  const pick = curriculum.versionPicks?.[childId] ?? {};
  const set = (patch: typeof pick) => useStore.getState().setVersion(curriculum.id, childId, { ...pick, ...patch });
  return (
    <Stack gap={4}>
      <T v="caption" muted>Version{name ? ` for ${name}` : ''} — kid mode and worksheets show it; lessons without one use the main version.</T>
      {levels.length ? (
        <Row wrap gap={6}>
          <Chip label="Main" selected={!pick.level} onPress={() => set({ level: undefined })} />
          {levels.map((lv) => (
            <Chip key={lv} label={LEVEL_LABEL[lv]} selected={pick.level === lv} onPress={() => set({ level: lv })} />
          ))}
        </Row>
      ) : null}
      {themes.length ? (
        <Row wrap gap={6}>
          <Chip label="No theme" selected={!pick.theme} onPress={() => set({ theme: undefined })} />
          {themes.map((t) => (
            <Chip key={t} label={`🎨 ${t}`} selected={pick.theme === t} onPress={() => set({ theme: t })} />
          ))}
        </Row>
      ) : null}
    </Stack>
  );
}

function CurriculumForm({ initial, onSave, onDelete }: { initial?: Curriculum; onSave: (c: Curriculum) => void; onDelete?: () => void }) {
  const kids = useStore((s) => s.children);
  const family = useStore((s) => s.family)!;
  const [name, setName] = useState(initial?.name ?? '');
  const [subject, setSubject] = useState<Subject>(initial?.subject ?? 'math');
  const [lessons, setLessons] = useState(String(initial?.totalLessons ?? ''));
  const [childIds, setChildIds] = useState<string[]>(initial?.childIds ?? kids.slice(0, 1).map((k) => k.id));
  // Lessons finished so far, per student.
  const [done, setDone] = useState<Record<string, string>>(() => Object.fromEntries(kids.map((k) => [k.id, String(initial && initial.childIds.includes(k.id) ? doneFor(initial, k.id) : 0)])));
  const [model, setModel] = useState<Curriculum['model']>(initial?.model ?? 'turnkey');
  const [start, setStart] = useState<string | undefined>(initial?.startDate ?? family.schoolYearStart);
  const [end, setEnd] = useState<string | undefined>(initial?.targetEndDate ?? family.schoolYearEnd);
  const total = parseCount(lessons);
  const countOf = (v = '') => (v.trim() === '' || v.trim() === '0' ? 0 : parseCount(v));
  const completed = Object.fromEntries(childIds.map((id) => [id, countOf(done[id])]));
  const counts = Object.values(completed);
  const missing = [
    !name.trim() && 'a name',
    !total && 'total lessons',
    counts.some((n) => n === undefined) && 'a whole number of completed lessons',
    total && counts.some((n) => n !== undefined && n > total) && 'completed ≤ total',
    childIds.length === 0 && 'at least one student',
    !start && 'a start date',
    !end && 'a target finish date',
    start && end && end <= start && 'a finish date after the start',
  ].filter(Boolean);
  const ok = missing.length === 0;
  const presets = useMemo(() => CURRICULUM_PRESETS, []);

  return (
    <Stack gap={space.lg}>
      {!initial ? (
        <View style={{ gap: 6 }}>
          <T v="caption" muted>Track a curriculum you already own. Looking for something new? Browse the Marketplace.</T>
          <T v="label">Quick import</T>
          <Row wrap gap={6}>
            {presets.map((p) => (
              <Chip key={p.name} label={p.name} onPress={() => { setName(p.name); setSubject(p.subject); setLessons(String(p.lessons)); }} />
            ))}
          </Row>
        </View>
      ) : null}
      <Field label="Name" value={name} onChangeText={setName} />
      <View style={{ gap: 6 }}>
        <T v="label">Subject</T>
        <Row wrap gap={6}>
          {SUBJECT_LIST.map((s) => (
            <Chip key={s} label={`${SUBJECTS[s].icon} ${SUBJECTS[s].label}`} selected={subject === s} onPress={() => setSubject(s)} />
          ))}
        </Row>
      </View>
      <Field label="Total lessons" keyboardType="number-pad" value={lessons} onChangeText={setLessons} placeholder="120" />
      <Row gap={space.md} align="flex-start" wrap>
        <View style={{ flex: 1, minWidth: 200 }}><DateField label="Start" value={start} onChange={setStart} /></View>
        <View style={{ flex: 1, minWidth: 200 }}><DateField label="Target finish" value={end} onChange={setEnd} /></View>
      </Row>
      <View style={{ gap: 6 }}>
        <T v="label">Students</T>
        <Row wrap gap={6}>
          {kids.map((k) => (
            <Chip key={k.id} label={`${k.avatar} ${k.name}`} selected={childIds.includes(k.id)} onPress={() => setChildIds(childIds.includes(k.id) ? childIds.filter((x) => x !== k.id) : [...childIds, k.id])} />
          ))}
        </Row>
      </View>
      {childIds.length ? (
        <Row gap={space.md} align="flex-start" wrap>
          {kids
            .filter((k) => childIds.includes(k.id))
            .map((k) => (
              <View key={k.id} style={{ flex: 1, minWidth: 140 }}>
                <Field label={childIds.length > 1 ? `${k.name}: lessons done` : 'Completed so far'} keyboardType="number-pad" value={done[k.id] ?? ''} onChangeText={(v) => setDone({ ...done, [k.id]: v })} placeholder="0" />
              </View>
            ))}
        </Row>
      ) : null}
      <View style={{ gap: 6 }}>
        <T v="label">What kind of curriculum? (optional)</T>
        <T v="caption" muted>Boxed: one publisher’s complete program. À la carte: pieces you mix and match. Custom: your own plan or unit studies. It only helps you sort; pacing works the same.</T>
        <Row wrap gap={6}>
          {(['turnkey', 'modular', 'custom'] as const).map((m) => (
            <Chip key={m} role="radio" label={m === 'turnkey' ? 'Boxed' : m === 'modular' ? 'À la carte' : 'Custom'} selected={model === m} onPress={() => setModel(m)} />
          ))}
        </Row>
      </View>
      <Actions>
        {onDelete ? <Button kind="danger" title="Remove" onPress={onDelete} /> : null}
        <Button
          title="Save"
          disabled={!ok}
          reason={`Still needed: ${missing.join(', ')}`}
          onPress={() =>
            total &&
            start &&
            end &&
            onSave({
              // Keep what this form doesn't edit: the lesson plan, its license, where it came from.
              ...initial,
              id: initial?.id ?? uid('c'),
              name: name.trim(),
              subject,
              childIds,
              totalLessons: total,
              lessonsDone: Math.min(total, ...counts.map((n) => n ?? 0)),
              progress: Object.fromEntries(childIds.map((id) => [id, Math.min(total, completed[id] ?? 0)])),
              startDate: start,
              targetEndDate: end,
              schoolDays: initial?.schoolDays ?? family.schoolDays,
              model,
            })
          }
        />
      </Actions>
    </Stack>
  );
}
