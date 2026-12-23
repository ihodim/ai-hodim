import type { SupabaseClient } from '@supabase/supabase-js';
import { pickBestFix, type Fix } from '../../supabase/functions/_shared/checkin-rules.ts';
import type { Database } from './database.types';
import { functionErrorCode } from './function-error';

// Check-in: GPS, photo size, sending and reading. The verify-checkin Edge Function decides; nothing here is trusted.

type Client = SupabaseClient<Database>;

const GPS_MS = 10_000;
/** Good enough to stop waiting for a better fix. */
const GOOD_ACCURACY_M = 20;
const SEND_TIMEOUT_MS = 30_000;
const LONG_SIDE_PX = 1280;
const PHOTO_VISIBLE_MS = 24 * 3600_000;

/** Best GPS fix from up to 10 seconds of readings (risk R1), or why there is none. */
export function collectFix(): Promise<Fix | 'denied' | 'failed'> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve('failed');
    const startedAt = Date.now();
    const fixes: Fix[] = [];
    const finish = (result: Fix | 'denied' | 'failed') => {
      navigator.geolocation.clearWatch(watch);
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => finish(pickBestFix(fixes) ?? 'failed'), GPS_MS);
    const watch = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        // iPhones can answer first with an old position from somewhere else, despite maximumAge 0.
        if (timestamp < startedAt - GPS_MS) return;
        const fix = { lat: coords.latitude, lng: coords.longitude, accuracyM: coords.accuracy };
        fixes.push(fix);
        if (fix.accuracyM <= GOOD_ACCURACY_M) finish(fix);
      },
      // Other errors can be temporary, so keep waiting until the timer ends.
      (err) => err.code === err.PERMISSION_DENIED && finish('denied'),
      { enableHighAccuracy: true, maximumAge: 0 },
    );
  });
}

/** Scales a frame down so its long side is at most 1280 px. Never scales up. */
export function photoSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, LONG_SIDE_PX / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** Sends a check-in. null on success, else a code from bg.errors. */
export async function sendCheckin(
  client: Client,
  venueId: string,
  fix: Fix,
  photo: Blob,
): Promise<string | null> {
  const form = new FormData();
  form.append('venue_id', venueId);
  form.append('lat', String(fix.lat));
  form.append('lng', String(fix.lng));
  form.append('accuracy_m', String(fix.accuracyM));
  form.append('photo', photo, 'checkin.jpg');
  const { error } = await client.functions.invoke('verify-checkin', { body: form, timeout: SEND_TIMEOUT_MS });
  return error ? functionErrorCode(error) : null;
}

/** A user's newest check-ins. RLS returns nothing unless the caller is the user, a friend or an admin. */
export async function listCheckins(client: Client, userId: string, limit: number) {
  const { data, error } = await client
    .from('checkins')
    .select('id, created_at, night_date, photo_path, venue:venues(name)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data;
}

/** Friends see a photo for 24 hours. Storage enforces it; this only avoids asking for photos it would refuse. */
export function photoVisible(createdAt: string, isOwner: boolean, now = Date.now()): boolean {
  return isOwner || Date.parse(createdAt) > now - PHOTO_VISIBLE_MS;
}

/** Downloads through RLS on every view. A signed URL would keep working after a block or the 24 hours. */
export async function loadPhoto(client: Client, path: string): Promise<Blob> {
  const { data, error } = await client.storage.from('checkin-photos').download(path);
  if (error) throw error;
  return data;
}
