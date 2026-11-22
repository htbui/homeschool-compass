import { afterEach, describe, expect, it } from 'vitest';

import { localDateKey } from '../dates';

const TZ = process.env.TZ;
afterEach(() => {
  process.env.TZ = TZ;
});

describe('localDateKey', () => {
  it('uses the local calendar day, not the UTC one, in the evening in the Americas', () => {
    process.env.TZ = 'America/Denver';
    // 7:30 pm in Denver on Nov 21 is already Nov 22 in UTC.
    expect(localDateKey('2026-11-22T02:30:00.000Z')).toBe('2026-11-21');
    expect(localDateKey('2026-11-21T15:00:00.000Z')).toBe('2026-11-21');
  });

  it('uses the local day ahead of UTC too', () => {
    process.env.TZ = 'Asia/Tokyo';
    expect(localDateKey('2026-11-21T20:00:00.000Z')).toBe('2026-11-22');
  });

  it('passes date-only values through unchanged, in any time zone', () => {
    for (const tz of ['America/Los_Angeles', 'UTC', 'Pacific/Kiritimati']) {
      process.env.TZ = tz;
      expect(localDateKey('2026-12-01')).toBe('2026-12-01');
    }
  });

  it('falls back to the leading date for unparseable stamps', () => {
    expect(localDateKey('2026-11-21 garbage')).toBe('2026-11-21');
  });
});
