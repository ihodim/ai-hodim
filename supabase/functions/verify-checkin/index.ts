// verify-checkin: the only way a check-in or its photo is created. Contract: docs/CONTRACTS.md "Phase 5"; the check
// order is part of it. Never trusts a verdict or a time from the client. Logs error codes only, never coordinates.
import { decode } from 'npm:jpeg-js@0.4.4';
import { evaluateLocation, haversineMeters, parseField } from '../_shared/checkin-rules.ts';
import { json, serveSignedIn } from '../_shared/edge.ts';

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

async function isJpeg(photo: unknown): Promise<boolean> {
  if (!(photo instanceof File) || photo.size > MAX_PHOTO_BYTES) return false;
  try {
    // shortcut: photos over 4 MP are refused, so a tiny file can't declare huge dimensions and exhaust memory.
    // The app sends about 1.2 MP; raise the caps if it ever sends more.
    decode(new Uint8Array(await photo.arrayBuffer()), {
      useTArray: true,
      formatAsRGBA: false,
      tolerantDecoding: false,
      maxResolutionInMP: 4,
      maxMemoryUsageInMB: 64,
    });
    return true;
  } catch {
    return false;
  }
}

serveSignedIn('verify-checkin', async (req, admin, user) => {
  const refuse = (status: number, code: string) => json(status, { ok: false, code });
  const fail = (step: string, error: { code?: string; name?: string }) => {
    console.error(`verify-checkin: ${step} failed`, error.code ?? error.name);
    return json(500, { ok: false });
  };
  const now = new Date().toISOString();

  // 1. Member?
  const profile = await admin.from('profiles').select('id').eq('id', user.id).maybeSingle();
  if (profile.error) return fail('profile lookup', profile.error);
  if (!profile.data) return refuse(403, 'not_member');

  // Rate limit before any expensive work, but after the member check because the counter references profiles.
  const rate = await admin.rpc('checkin_rate_ok', { p_user_id: user.id });
  if (rate.error) return fail('rate limit', rate.error);
  if (!rate.data) return refuse(429, 'rate_limited');

  // An unreadable body has no venue_id, so it ends as venue_not_found.
  const form = await req.formData().catch(() => new FormData());

  // 2. Venue exists?
  const venueId = String(form.get('venue_id') ?? '');
  if (!UUID.test(venueId)) return refuse(404, 'venue_not_found');
  const venue = await admin
    .from('venues')
    .select('lat, lng, checkin_radius_m')
    .eq('id', venueId)
    .maybeSingle();
  if (venue.error) return fail('venue lookup', venue.error);
  if (!venue.data) return refuse(404, 'venue_not_found');

  // 3. Inside the window, by server time?
  const night = await admin.rpc('checkin_night', { p_venue_id: venueId, p_ts: now });
  if (night.error) return fail('night lookup', night.error);
  if (!night.data) return refuse(422, 'outside_window');

  // 4 + 5. Accuracy, then distance. A missing or malformed number is NaN, which fails both.
  const accuracyM = parseField(form.get('accuracy_m'), 0, Infinity);
  const distanceM = haversineMeters(venue.data, {
    lat: parseField(form.get('lat'), -90, 90),
    lng: parseField(form.get('lng'), -180, 180),
  });
  const verdict = evaluateLocation({ distanceM, accuracyM, radiusM: venue.data.checkin_radius_m });
  if (verdict !== 'ok') return refuse(422, verdict);

  // 6. First check-in here tonight?
  const existing = await admin
    .from('checkins')
    .select('id')
    .match({ user_id: user.id, venue_id: venueId, night_date: night.data })
    .maybeSingle();
  if (existing.error) return fail('duplicate lookup', existing.error);
  if (existing.data) return refuse(409, 'already_checked_in');

  // 7. A real JPEG?
  const photo = form.get('photo');
  if (!(await isJpeg(photo))) return refuse(400, 'bad_image');

  const id = crypto.randomUUID();
  const path = `${user.id}/${id}.jpg`;
  const bucket = admin.storage.from('checkin-photos');
  const upload = await bucket.upload(path, photo as File, { contentType: 'image/jpeg', cacheControl: '0' });
  if (upload.error) return fail('upload', upload.error);

  const insert = await admin.from('checkins').insert({
    id,
    user_id: user.id,
    venue_id: venueId,
    created_at: now,
    night_date: night.data,
    distance_m: Math.round(distanceM),
    accuracy_m: Math.round(accuracyM),
    photo_path: path,
  });
  if (insert.error) {
    // The insert may have committed even if its answer was lost, so remove the photo only when there is no row.
    const saved = await admin.from('checkins').select('id').eq('id', id).maybeSingle();
    if (saved.error) return fail('insert', insert.error);
    if (!saved.data) {
      await bucket.remove([path]);
      // A simultaneous request won the unique constraint.
      if (insert.error.code === '23505') return refuse(409, 'already_checked_in');
      return fail('insert', insert.error);
    }
  }
  return json(200, { ok: true, checkin_id: id, night_date: night.data });
});
