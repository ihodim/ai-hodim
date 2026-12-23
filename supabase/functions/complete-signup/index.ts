// complete-signup: creates profiles + profile_private for the signed-in user. Contract: docs/CONTRACTS.md "Phase 1".
import { todayUtc } from '../_shared/age.ts';
import { json, serveSignedIn } from '../_shared/edge.ts';
import { validateSignupInput } from '../_shared/signup.ts';

serveSignedIn('complete-signup', async (req, admin, user) => {
  // 1. Already a member? Checked before the age rule so a member can't get their account deleted by resubmitting.
  const existing = await admin.from('profiles').select('id').eq('id', user.id).maybeSingle();
  if (existing.error) {
    console.error('complete-signup: profile lookup failed', existing.error.code);
    return json(500, { ok: false });
  }
  if (existing.data) return json(409, { ok: false, code: 'already_completed' });

  // 2. Validate. Only username and date_of_birth are read; anything else (e.g. is_admin) is ignored.
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  const result = validateSignupInput(body, todayUtc());
  if (!result.ok) {
    if (result.code === 'under_18') {
      // Q6: keep nothing about under-18s. Delete the auth user before answering.
      const del = await admin.auth.admin.deleteUser(user.id);
      if (del.error) {
        console.error('complete-signup: deleting under-18 user failed', del.error.message);
        return json(500, { ok: false });
      }
      return json(403, { ok: false, code: 'under_18' });
    }
    return json(400, { ok: false, code: result.code });
  }

  // 3. Create both rows in one transaction.
  const { error } = await admin.rpc('create_signup_rows', {
    p_user_id: user.id,
    p_username: result.username,
    p_dob: result.dateOfBirth,
  });
  if (error) {
    if (error.code === '23505') {
      const raceOnOwnRow = /profiles_pkey|profile_private_pkey/.test(error.message);
      return json(409, { ok: false, code: raceOnOwnRow ? 'already_completed' : 'username_taken' });
    }
    console.error('complete-signup: insert failed', error.code);
    return json(500, { ok: false });
  }
  return json(200, { ok: true });
});
