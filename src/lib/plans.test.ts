import { describe, expect, it } from 'vitest';
import { defaultStartsAt, planStartsAt, whoIsComing } from './plans';

describe('defaultStartsAt', () => {
  it('is tonight 22:00 Sofia time before 22:00', () => {
    // 15:00 UTC = 17:00 Sofia (winter, UTC+2)
    expect(defaultStartsAt(new Date('2026-12-05T15:00:00Z'))).toBe('2026-12-05T22:00');
  });

  it('is the next full hour once 22:00 has passed', () => {
    // 21:20 UTC = 23:20 Sofia
    expect(defaultStartsAt(new Date('2026-12-05T21:20:00Z'))).toBe('2026-12-06T00:00');
  });

  it('uses summer time', () => {
    // 10:00 UTC = 13:00 Sofia (UTC+3)
    expect(defaultStartsAt(new Date('2026-07-01T10:00:00Z'))).toBe('2026-07-01T22:00');
  });
});

describe('planStartsAt', () => {
  const now = new Date('2026-12-05T15:00:00Z');

  it('reads Sofia time', () => {
    expect(planStartsAt('2026-12-05T22:00', now)).toBe('2026-12-05T20:00:00.000Z');
  });

  it('rejects the past and garbage', () => {
    expect(planStartsAt('2026-12-05T16:00', now)).toBeNull();
    expect(planStartsAt('', now)).toBeNull();
  });
});

describe('whoIsComing', () => {
  it('lists visible people per status and counts the rest as others', () => {
    const who = whoIsComing(
      [
        { status: 'going', username: 'bob' },
        { status: 'going', username: 'alice' },
        { status: 'maybe', username: 'carol' },
      ],
      { going: 4, maybe: 1, out: 2 },
    );
    expect(who.going).toEqual({ names: ['alice', 'bob'], others: 2 });
    expect(who.maybe).toEqual({ names: ['carol'], others: 0 });
    expect(who.out).toEqual({ names: [], others: 2 });
  });

  it('handles no RSVPs and missing counts', () => {
    expect(whoIsComing([], null).going).toEqual({ names: [], others: 0 });
  });
});
