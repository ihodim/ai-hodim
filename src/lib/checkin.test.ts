// Our own tests (not the frozen spec): number parsing, the GPS collector, photo size and the 24-hour rule.
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { evaluateLocation, parseField } from '../../supabase/functions/_shared/checkin-rules.ts';
import { collectFix, photoSize, photoVisible } from './checkin';
import { functionErrorCode } from './function-error';

describe('parseField', () => {
  it.each([null, '', '  ', 'abc', 'NaN', '-1', '101', new Blob(['5'])])('rejects %s', (v) => {
    expect(parseField(v, 0, 100)).toBeNaN();
  });
  it('accepts numbers in range, limits included', () => {
    expect(parseField('0', 0, 100)).toBe(0);
    expect(parseField('12.5', 0, 100)).toBe(12.5);
    expect(parseField('100', 0, 100)).toBe(100);
  });
  it('a value that failed to parse never passes the location check', () => {
    expect(evaluateLocation({ distanceM: 0, accuracyM: NaN, radiusM: 100 })).toBe('low_accuracy');
    expect(evaluateLocation({ distanceM: 0, accuracyM: Infinity, radiusM: 100 })).toBe('low_accuracy');
    expect(evaluateLocation({ distanceM: NaN, accuracyM: 5, radiusM: 100 })).toBe('too_far');
  });
});

describe('collectFix', () => {
  let onFix: (accuracy: number, ageMs?: number) => void;
  let onError: (code: number) => void;
  const clearWatch = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    clearWatch.mockClear();
    vi.stubGlobal('navigator', {
      geolocation: {
        clearWatch,
        watchPosition: (ok: PositionCallback, fail: PositionErrorCallback) => {
          onFix = (accuracy, ageMs = 0) =>
            ok({
              coords: { latitude: 42, longitude: 23, accuracy },
              timestamp: Date.now() - ageMs,
            } as GeolocationPosition);
          onError = (code) => fail({ code, PERMISSION_DENIED: 1 } as GeolocationPositionError);
          return 7;
        },
      },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps the most accurate fix after 10 seconds and stops watching', async () => {
    const result = collectFix();
    onFix(80);
    onFix(35);
    onFix(60);
    vi.advanceTimersByTime(10_000);
    expect(await result).toEqual({ lat: 42, lng: 23, accuracyM: 35 });
    expect(clearWatch).toHaveBeenCalledWith(7);
  });
  it('stops early on a good fix', async () => {
    const result = collectFix();
    onFix(12);
    expect(await result).toMatchObject({ accuracyM: 12 });
  });
  it('ignores an old cached position, even an accurate one', async () => {
    const result = collectFix();
    onFix(5, 60_000);
    onFix(50);
    vi.advanceTimersByTime(10_000);
    expect(await result).toMatchObject({ accuracyM: 50 });
  });
  it('reports a denied permission at once, and other errors only when time runs out', async () => {
    const denied = collectFix();
    onError(1);
    expect(await denied).toBe('denied');
    const failed = collectFix();
    onError(2);
    vi.advanceTimersByTime(10_000);
    expect(await failed).toBe('failed');
  });
});

describe('photoSize', () => {
  it('caps the long side at 1280 in both orientations', () => {
    expect(photoSize(1920, 1080)).toEqual({ width: 1280, height: 720 });
    expect(photoSize(3024, 4032)).toEqual({ width: 960, height: 1280 });
  });
  it('never scales up', () => {
    expect(photoSize(640, 480)).toEqual({ width: 640, height: 480 });
  });
});

describe('photoVisible', () => {
  const now = Date.parse('2026-12-23T12:00:00Z');
  it('hides a friend’s photo after 24 hours, never the owner’s', () => {
    expect(photoVisible('2026-12-22T12:00:01Z', false, now)).toBe(true);
    expect(photoVisible('2026-12-22T12:00:00Z', false, now)).toBe(false);
    expect(photoVisible('2026-01-01T00:00:00Z', true, now)).toBe(true);
  });
});

describe('functionErrorCode', () => {
  it('reads the code, and tells a refusal from a lost connection', async () => {
    const http = (body: string) => new FunctionsHttpError(new Response(body, { status: 422 }));
    expect(await functionErrorCode(http('{"ok":false,"code":"too_far"}'))).toBe('too_far');
    expect(await functionErrorCode(http('oops'))).toBe('generic');
    expect(await functionErrorCode(new FunctionsFetchError(new Error('offline')))).toBe('network');
  });
});
