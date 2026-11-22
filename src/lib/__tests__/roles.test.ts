import { describe, expect, it } from 'vitest';

import { parentRoute } from '../nav';
import { BADGE_LABEL, badgeList, basicsMissing, CHILD_SAFETY_POLICY, CODE_OF_CONDUCT, credentialState, emptyOrganizerDraft, latestByKind, placeLine, POLICY_VERSION, validPhone, type Credential } from '../organizer';
import {
  costLabel, draftFromRow, emptyProgram, evenSplit, programActions, programAges, programFromRow, programPlace, programProblems, publicFromRow, scheduleLabel, splitLabel, splitProblem, submitMessage, toRow, type ProgramDraft,
} from '../programs';
import { afterSignUp, availableRoles, canSwitchRoles, deviceRoles, isRole, normalizeRoles, pendingSetups, pickActive, ROLE_TABS, roleHome, roleOfPath, roleTabFor, toggleRole } from '../roles';

const none = { hasFamily: false, hasCreatorProfile: false, hasOrganizerProfile: false };
const all = { hasFamily: true, hasCreatorProfile: true, hasOrganizerProfile: true };

describe('roles', () => {
  it('normalizes: valid, distinct, in order', () => {
    expect(normalizeRoles(['organizer', 'family', 'organizer', 'admin', 3])).toEqual(['family', 'organizer']);
    expect(normalizeRoles(undefined)).toEqual([]);
    expect(isRole('creator')).toBe(true);
    expect(isRole('kid')).toBe(false);
  });

  it('toggles, but never removes the last role', () => {
    expect(toggleRole(['family'], 'organizer')).toEqual(['family', 'organizer']);
    expect(toggleRole(['family', 'organizer'], 'family')).toEqual(['organizer']);
    expect(toggleRole(['creator'], 'creator')).toEqual(['creator']);
  });

  it('device-only builds offer family and creator, never organizer', () => {
    expect(availableRoles(true)).toEqual(['family', 'creator', 'organizer']);
    expect(availableRoles(false)).toEqual(['family', 'creator']);
    expect(deviceRoles(false)).toEqual(['family']);
    expect(deviceRoles(true)).toEqual(['family', 'creator']);
  });

  it('remembers the last role per device while the account still has it', () => {
    expect(pickActive(['family', 'creator'], 'creator')).toBe('creator');
    expect(pickActive(['family', 'creator'], 'organizer')).toBe('family');
    expect(pickActive(['organizer'])).toBe('organizer');
    expect(pickActive([])).toBe('family');
  });

  it('each role opens its home, or its setup the first time', () => {
    expect(roleHome('family', none)).toBe('/onboarding');
    expect(roleHome('family', all)).toBe('/today');
    expect(roleHome('creator', none)).toBe('/studio/setup');
    expect(roleHome('creator', all)).toBe('/studio');
    expect(roleHome('organizer', none)).toBe('/organizer/setup');
    expect(roleHome('organizer', all)).toBe('/organizer');
  });

  it('onboarding only asks for the roles picked', () => {
    expect(pendingSetups(['organizer'], none).map((s) => s.href)).toEqual(['/organizer/setup']);
    expect(pendingSetups(['family', 'creator', 'organizer'], { ...none, hasCreatorProfile: true }).map((s) => s.role)).toEqual(['family', 'organizer']);
    expect(pendingSetups(['family', 'creator'], all)).toEqual([]);
  });

  it('after sign-up: families stay on the account screen, others go to their setup', () => {
    expect(afterSignUp(['family', 'organizer'], none)).toBeUndefined();
    expect(afterSignUp(['organizer', 'creator'], none)).toBe('/studio/setup');
    expect(afterSignUp(['organizer'], none)).toBe('/organizer/setup');
    expect(afterSignUp([], none)).toBeUndefined();
  });

  it('tab sets per role, shown on the top-level screens only', () => {
    expect(ROLE_TABS.creator.map((t) => t.title)).toEqual(['Studio', 'Sales', 'Payouts']);
    expect(ROLE_TABS.organizer.map((t) => t.title)).toEqual(['Programs', 'Rosters', 'Verification']);
    expect(roleTabFor('creator', '/studio/')?.key).toBe('studio');
    expect(roleTabFor('creator', '/studio/sales?x=1')?.key).toBe('sales');
    expect(roleTabFor('creator', '/studio/abc')).toBeUndefined();
    expect(roleTabFor('organizer', '/organizer/program/new')).toBeUndefined();
    expect(roleTabFor('organizer', '/organizer/verification')?.key).toBe('verification');
  });

  it('knows which area a path is in', () => {
    expect(roleOfPath('/studio/sales')).toBe('creator');
    expect(roleOfPath('/organizer')).toBe('organizer');
    expect(roleOfPath('/today')).toBe('family');
    expect(roleOfPath('/records/hours')).toBe('family');
    expect(roleOfPath('/settings')).toBeUndefined();
    expect(roleOfPath('/studios')).toBeUndefined();
  });

  it('back buttons in the new areas go up to their home, then Resources', () => {
    expect(parentRoute('/organizer/program/abc')).toEqual({ href: '/organizer', label: 'Programs' });
    expect(parentRoute('/organizer/verification')).toEqual({ href: '/organizer', label: 'Programs' });
    // Programs moved into Resources (Community tab): a program page goes back there.
    expect(parentRoute('/programs/123')).toEqual({ href: '/resources', label: 'Resources' });
    expect(parentRoute('/programs/mine/new')).toEqual({ href: '/resources', label: 'Resources' });
    expect(parentRoute('/programs')).toEqual({ href: '/resources', label: 'Resources' });
    expect(roleOfPath('/resources')).toBe('family');
    expect(roleOfPath('/programs/abc')).toBe('family');
    expect(parentRoute('/studio/sales')).toEqual({ href: '/studio', label: 'Studio' });
  });

  it('switching needs two roles and is never available in kid mode', () => {
    expect(canSwitchRoles(['family', 'creator'], false)).toBe(true);
    expect(canSwitchRoles(['family', 'creator'], true)).toBe(false);
    expect(canSwitchRoles(['organizer'], false)).toBe(false);
  });
});

describe('organizer basics and badges', () => {
  const draft = { ...emptyOrganizerDraft(), displayName: 'Sam Rivera', phone: '303-555-0142', placeName: 'Central Library' };

  it('validates phones like the server', () => {
    expect(validPhone('(303) 555-0142')).toBe(true);
    expect(validPhone('+1 303 555 0142')).toBe(true);
    expect(validPhone('555-0142')).toBe(false);
    expect(validPhone('call me')).toBe(false);
  });

  it('lists what the Basic tier still needs', () => {
    expect(basicsMissing(draft, { conduct: true, safety: true })).toEqual([]);
    expect(basicsMissing(emptyOrganizerDraft(), { conduct: false, safety: false })).toEqual([
      'your name or organization’s name', 'a phone number with area code', 'a public meeting place', 'agreeing to the code of conduct', 'agreeing to the child-safety policy',
    ]);
    expect(basicsMissing({ ...draft, placeKind: 'service_area' }, { conduct: true, safety: true })).toEqual(['the area you serve']);
    expect(basicsMissing({ ...draft, zip: '802' }, { conduct: true, safety: true })).toEqual(['a 5-digit ZIP (or leave it blank)']);
  });

  it('badges are precise and never "trusted"', () => {
    expect(badgeList(['insurance', 'email_confirmed', 'trusted', 'organizer_basics'])).toEqual(['email_confirmed', 'organizer_basics', 'insurance']);
    expect(Object.values(BADGE_LABEL).some((l) => /trusted/i.test(l))).toBe(false);
    expect(BADGE_LABEL.organizer_basics).toBe('Organizer basics complete');
    expect(badgeList(null)).toEqual([]);
  });

  it('policies are marked as drafts pending legal review', () => {
    for (const p of [CODE_OF_CONDUCT, CHILD_SAFETY_POLICY]) {
      expect(p.status).toMatch(/DRAFT, pending legal review/);
      expect(p.sections.length).toBeGreaterThan(3);
    }
    expect(POLICY_VERSION).toMatch(/^draft-/);
  });

  it('credentials expire on their own, with a warning first', () => {
    const c = { status: 'approved' as const, expiresOn: '2027-01-31' };
    expect(credentialState(c, '2026-11-20')).toBe('active');
    expect(credentialState(c, '2027-01-05')).toBe('expiring');
    expect(credentialState(c, '2027-01-31')).toBe('expiring');
    expect(credentialState(c, '2027-02-01')).toBe('expired');
    expect(credentialState({ status: 'pending', expiresOn: '2020-01-01' }, '2026-11-20')).toBe('pending');
  });

  it('shows the latest credential of each kind, skipping withdrawn ones', () => {
    const cred = (id: string, kind: Credential['kind'], status: Credential['status'], createdAt: string): Credential => ({ id, kind, status, createdAt, issuer: 'x', expiresOn: '2027-01-01', fileName: '' });
    const latest = latestByKind([cred('a', 'insurance', 'approved', '2026-01-01'), cred('b', 'insurance', 'pending', '2026-06-01'), cred('c', 'insurance', 'withdrawn', '2026-07-01'), cred('d', 'cpr_first_aid', 'declined', '2026-02-01')]);
    expect(latest.insurance?.id).toBe('b');
    expect(latest.cpr_first_aid?.id).toBe('d');
    expect(latest.background_check).toBeUndefined();
  });

  it('describes the place', () => {
    expect(placeLine({ ...draft, city: 'Denver', stateCode: 'CO' })).toBe('Central Library · Denver, CO');
    expect(placeLine({ ...draft, placeKind: 'service_area', serviceArea: 'Boulder County' })).toBe('Serves Boulder County');
  });
});

describe('programs', () => {
  const base: ProgramDraft = {
    ...emptyProgram('2026-12-01'),
    title: 'Nature club',
    schedule: { kind: 'weekly', days: [3], start: '09:30', end: '11:30', startsOn: '2026-12-02', every: 1 },
    locationName: 'Washington Park',
    signupUrl: 'https://example.com/signup',
  };

  it('labels schedules, weekly recurrence included', () => {
    expect(scheduleLabel(base.schedule)).toBe('Wednesdays, 9:30 AM–11:30 AM · from Dec 2, 2026');
    expect(scheduleLabel({ kind: 'weekly', days: [3, 1], start: '13:00', end: '14:00', startsOn: '2026-12-01', endsOn: '2027-05-01', every: 2 })).toBe('Every 2 weeks on Mon & Wed, 1:00 PM–2:00 PM · Dec 1, 2026 – May 1, 2027');
    expect(scheduleLabel({ kind: 'weekly', days: [1, 3], start: '13:00', end: '14:00', startsOn: '2026-12-01' })).toMatch(/^Weekly on Mon & Wed/);
    expect(scheduleLabel({ kind: 'once', date: '2026-12-05', start: '10:00', end: '12:00' })).toBe('Sat, Dec 5, 2026, 10:00 AM–12:00 PM');
    expect(scheduleLabel({ kind: 'flexible', notes: ' By appointment ' })).toBe('By appointment');
  });

  it('labels cost, ages and place', () => {
    expect(costLabel({ costCents: 0, costUnit: 'free', costNotes: '' })).toBe('Free');
    expect(costLabel({ costCents: 1500, costUnit: 'per_session', costNotes: 'sibling discount' })).toBe('$15 per session (sibling discount)');
    expect(costLabel({ costCents: 12050, costUnit: 'per_term', costNotes: '' })).toBe('$120.50 per term');
    expect(programAges(6, 12)).toBe('Ages 6–12');
    expect(programAges(8)).toBe('Ages 8+');
    expect(programAges(0)).toBe('All ages');
    expect(programAges(7, 7)).toBe('Age 7');
    expect(programPlace({ ...base, city: 'Denver', stateCode: 'CO' })).toBe('Washington Park · Denver, CO');
    expect(programPlace({ ...base, locationKind: 'service_area', serviceArea: 'Denver metro' })).toBe('Comes to you: Denver metro');
  });

  it('splits subject hours evenly and checks the total', () => {
    expect(evenSplit(['science', 'pe'])).toEqual([{ subject: 'science', percent: 50 }, { subject: 'pe', percent: 50 }]);
    expect(evenSplit(['science', 'pe', 'art']).map((s) => s.percent)).toEqual([34, 33, 33]);
    expect(evenSplit([])).toEqual([]);
    expect(splitProblem([])).toBeUndefined();
    expect(splitProblem([{ subject: 'science', percent: 60 }])).toMatch(/add up to 100 \(now 60\)/);
    expect(splitProblem([{ subject: 'science', percent: 50 }, { subject: 'science', percent: 50 }])).toBe('each subject once');
    expect(splitLabel(evenSplit(['science', 'pe']))).toBe('50% Science · 50% PE');
  });

  it('lists what a draft still needs', () => {
    expect(programProblems(base)).toEqual([]);
    expect(programProblems(emptyProgram('2026-12-01'))).toEqual(['a name (3+ characters)', 'at least one day of the week', 'the public place where it meets', 'your sign-up page’s web address']);
    expect(programProblems({ ...base, signupMode: 'in_app', signupUrl: '' })).toEqual([]);
    expect(programProblems({ ...base, costUnit: 'per_month', costCents: 0 })).toEqual(['the price (or choose Free)']);
    expect(programProblems({ ...base, ageMin: 10, ageMax: 8 })).toEqual(['an oldest age at or above the youngest']);
    expect(programProblems({ ...base, schedule: { kind: 'once', date: '2026-13-01', start: '10:00', end: '09:00' } })).toEqual(['an end time after the start']);
    expect(programProblems({ ...base, schedule: { kind: 'flexible', notes: '' } })).toEqual(['a note on when it happens']);
    expect(programProblems({ ...base, signupUrl: 'example' })).toEqual(['your sign-up page’s web address']);
  });

  it('round-trips through the database shape', () => {
    const d: ProgramDraft = { ...base, costCents: 1500, costUnit: 'per_session', subjectSplit: evenSplit(['science', 'pe']), zip: '80209', stateCode: 'CO' };
    const row = toRow(d);
    expect(row).toMatchObject({ age_min: 5, age_max: 12, cost_cents: 1500, cost_unit: 'per_session', location_kind: 'public_place', service_area: '', state_code: 'CO', zip: '80209' });
    expect(draftFromRow(JSON.parse(JSON.stringify(row)))).toEqual({ ...d, schedule: { ...d.schedule } });
    // Free means zero, and a service area drops the place fields.
    expect(toRow({ ...d, costUnit: 'free' })).toMatchObject({ cost_cents: 0, cost_unit: 'free' });
    expect(toRow({ ...d, locationKind: 'service_area', serviceArea: 'Metro' })).toMatchObject({ location_name: '', service_area: 'Metro' });
    const p = programFromRow({ ...row, id: 'p1', status: 'declined', review_note: 'Add ages', last_confirmed_at: '2026-11-20T00:00:00Z' });
    expect(p).toMatchObject({ id: 'p1', status: 'declined', reviewNote: 'Add ages' });
    expect(publicFromRow({ ...row, id: 'p1', organizer_id: 'u1', organizer_name: 'Club', organizer_kind: 'organization', organizer_badges: ['email_confirmed'] })).toMatchObject({ organizerName: 'Club', organizerKind: 'organization', organizerBadges: ['email_confirmed'] });
  });

  it('next actions and messages by status', () => {
    expect(programActions('draft')).toEqual(['edit', 'submit']);
    expect(programActions('published')).toEqual(['edit', 'pause']);
    expect(programActions('paused')).toEqual(['edit', 'resume']);
    expect(programActions('pending_review')).toEqual(['edit', 'withdraw']);
    expect(programActions('removed')).toEqual([]);
    expect(submitMessage('published')).toMatch(/Listed/);
    expect(submitMessage('pending_review')).toMatch(/moderators/);
  });
});
