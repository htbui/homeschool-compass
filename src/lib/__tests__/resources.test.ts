import { describe, expect, it } from 'vitest';

import { addDuration, CURATED_STATES, deadlineDate, dueForReview, getResource, hasCuratedResources, parseDate, RESOURCES, resourcesFor, reviewDue, upcomingDeadlines, type ResourceEntry } from '../resources';

const KINDS = ['funding', 'tax', 'access', 'pass', 'program', 'legal', 'testing', 'special_ed', 'dual_enrollment', 'other'];
const FITS = ['eligible', 'changes_status', 'not_eligible', 'varies'];
const CONFIDENCE = ['high', 'medium', 'low'];
const KEYS = new Set(['id', 'title', 'kind', 'summary', 'whoQualifies', 'homeschoolFit', 'amount', 'deadlines', 'nextStep', 'sources', 'lastChecked', 'checkedBy', 'reviewInterval', 'confidence', 'programYear', 'notes']);
const DEADLINE_KEYS = new Set(['label', 'date', 'opens', 'closes', 'recurring', 'note']);

const all = Object.entries(RESOURCES).flatMap(([j, list]) => list.map((e) => ({ j, e })));

const httpsUrl = (u: unknown) => {
  if (typeof u !== 'string') return false;
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && url.hostname.includes('.') && !/\s/.test(u);
  } catch {
    return false;
  }
};
const text = (s: unknown) => typeof s === 'string' && s.trim().length > 0 && s === s.trim();

describe('resources data', () => {
  it('has entries for federal and every launch state', () => {
    for (const j of ['US', ...CURATED_STATES] as const) expect(RESOURCES[j].length, j).toBeGreaterThanOrEqual(5);
  });

  it('ids are unique, kebab-case and prefixed by jurisdiction', () => {
    const ids = all.map(({ e }) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { j, e } of all) expect(e.id, e.id).toMatch(new RegExp(`^${j.toLowerCase()}-[a-z0-9]+(-[a-z0-9]+)*$`));
  });

  it('has no duplicate titles within a jurisdiction', () => {
    for (const [j, list] of Object.entries(RESOURCES)) {
      const titles = list.map((e) => e.title.toLowerCase());
      expect(new Set(titles).size, j).toBe(titles.length);
    }
  });

  describe.each(all.map(({ e }) => [e.id, e] as [string, ResourceEntry]))('%s', (_id, e) => {
    it('matches the schema', () => {
      for (const k of Object.keys(e)) expect(KEYS.has(k), `unknown key ${k}`).toBe(true);
      for (const k of ['title', 'summary', 'whoQualifies', 'amount', 'checkedBy'] as const) expect(text(e[k]), k).toBe(true);
      expect(KINDS).toContain(e.kind);
      expect(FITS).toContain(e.homeschoolFit);
      expect(CONFIDENCE).toContain(e.confidence);
      if (e.programYear !== undefined) expect(text(e.programYear)).toBe(true);
      if (e.notes !== undefined) expect(text(e.notes)).toBe(true);
      expect(e.checkedBy).toBe('Freerange research');
    });

    it('keeps the summary short and plain', () => {
      expect(e.summary.length).toBeLessThanOrEqual(500);
      expect(e.title.length).toBeLessThanOrEqual(90);
    });

    it('has well-formed https URLs', () => {
      expect(text(e.nextStep.action)).toBe(true);
      expect(httpsUrl(e.nextStep.url), e.nextStep.url).toBe(true);
      expect(e.sources.length).toBeGreaterThan(0);
      for (const u of e.sources) expect(httpsUrl(u), u).toBe(true);
      expect(new Set(e.sources).size).toBe(e.sources.length);
    });

    it('records when it was checked and when to check again', () => {
      expect(parseDate(e.lastChecked), e.lastChecked).toBeDefined();
      expect(e.lastChecked <= new Date().toISOString().slice(0, 10)).toBe(true);
      expect(reviewDue(e), e.reviewInterval).toBeDefined();
    });

    it('has deadlines that parse', () => {
      for (const d of e.deadlines) {
        for (const k of Object.keys(d)) expect(DEADLINE_KEYS.has(k), `unknown deadline key ${k}`).toBe(true);
        expect(text(d.label)).toBe(true);
        for (const k of ['date', 'opens', 'closes'] as const) if (d[k] !== undefined) expect(parseDate(d[k]!), `${k} ${d[k]}`).toBeDefined();
        if (d.opens && d.closes) expect(d.opens <= d.closes).toBe(true);
        if (d.recurring !== undefined) expect(d.recurring).toBe('annual');
        // Either a structured date or a note saying when.
        expect(!!deadlineDate(d) || text(d.note)).toBe(true);
      }
    });

    it('explains low-confidence entries', () => {
      if (e.confidence === 'low') expect(text(e.notes)).toBe(true);
    });
  });
});

describe('resources helpers', () => {
  it('parses strict dates only', () => {
    expect(parseDate('2026-11-20')?.toISOString()).toBe('2026-11-20T00:00:00.000Z');
    expect(parseDate('2026-02-30')).toBeUndefined();
    expect(parseDate('11/20/2026')).toBeUndefined();
  });

  it('adds review intervals', () => {
    expect(addDuration('2026-11-20', 'P1Y')).toBe('2027-11-20');
    expect(addDuration('2026-11-20', 'P3M')).toBe('2027-02-20');
    expect(addDuration('2026-11-20', 'P2W')).toBe('2026-12-04');
    expect(addDuration('2026-11-20', 'P')).toBeUndefined();
    expect(addDuration('2026-11-20', '1 year')).toBeUndefined();
  });

  it('lists federal entries for every state, state entries first', () => {
    expect(hasCuratedResources('co')).toBe(true);
    expect(hasCuratedResources('NC')).toBe(false);
    expect(resourcesFor('NC')).toEqual(RESOURCES.US);
    const az = resourcesFor('az');
    expect(az.slice(0, RESOURCES.AZ.length)).toEqual(RESOURCES.AZ);
    expect(az.length).toBe(RESOURCES.AZ.length + RESOURCES.US.length);
    expect(getResource(RESOURCES.TX[0].id)).toBe(RESOURCES.TX[0]);
    expect(getResource('nope')).toBeUndefined();
  });

  it('finds upcoming deadlines and entries due for review', () => {
    const base = RESOURCES.US[0];
    const e: ResourceEntry = { ...base, lastChecked: '2026-01-01', reviewInterval: 'P6M', deadlines: [{ label: 'Apply', opens: '2027-02-01', closes: '2027-03-31' }, { label: 'Old', date: '2026-01-15' }] };
    expect(upcomingDeadlines([e], '2026-11-20').map((d) => d.on)).toEqual(['2027-02-01']);
    expect(upcomingDeadlines([e], '2027-03-01').map((d) => d.on)).toEqual(['2027-03-31']);
    expect(dueForReview([e, { ...base, lastChecked: '2026-11-20', reviewInterval: 'P1Y' }], '2026-11-20')).toEqual([e]);
  });
});
