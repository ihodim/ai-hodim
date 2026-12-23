// Check-in rules shared by the verify-checkin Edge Function and the app. Contract: docs/CONTRACTS.md "Phase 5".
// Pure TypeScript: no Deno, Node or browser APIs.

export const CHECKIN_ERROR_CODES = [
  'not_member',
  'venue_not_found',
  'outside_window',
  'low_accuracy',
  'too_far',
  'already_checked_in',
  'bad_image',
  'rate_limited',
] as const;

export type CheckinErrorCode = (typeof CHECKIN_ERROR_CODES)[number];

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Fix extends LatLng {
  accuracyM: number;
}

/** A GPS fix less precise than this proves nothing about being at the venue (Q13). */
export const MAX_ACCURACY_M = 100;

const EARTH_RADIUS_M = 6_371_008.8;

export function haversineMeters(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  // min: rounding can push h just past 1 for opposite points, and asin would return NaN.
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function evaluateLocation(i: {
  distanceM: number;
  accuracyM: number;
  radiusM: number;
}): 'ok' | 'low_accuracy' | 'too_far' {
  // Negated so that NaN fails instead of passing.
  if (!(i.accuracyM <= MAX_ACCURACY_M)) return 'low_accuracy';
  if (!(i.distanceM <= i.radiusM)) return 'too_far';
  return 'ok';
}

export function pickBestFix<T extends Fix>(fixes: T[]): T | null {
  return fixes.reduce<T | null>((best, f) => (best && best.accuracyM <= f.accuracyM ? best : f), null);
}

/** A form field as a number in [min, max], else NaN. Number('') is 0, so blank and non-text fields are caught here. */
export function parseField(value: unknown, min: number, max: number): number {
  if (typeof value !== 'string' || value.trim() === '') return NaN;
  const n = Number(value);
  return n >= min && n <= max ? n : NaN;
}
