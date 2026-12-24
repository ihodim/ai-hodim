// Plumbing shared by the Edge Functions (Deno only). verify_jwt is off for all of them (config.toml /
// --no-verify-jwt): the platform check only understands legacy JWT keys, so serveSignedIn authorizes the caller.
import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/** Secret key: new named keys first, then the local single key, then the legacy service_role key. */
function secretKey(): string | null {
  const named = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (named) {
    try {
      const key = JSON.parse(named)?.default;
      if (typeof key === 'string' && key) return key;
    } catch {
      // fall through to the other variables
    }
  }
  return Deno.env.get('SUPABASE_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || null;
}

/** Serves POST for signed-in users only. The admin client bypasses RLS; its key never leaves the function. */
export function serveSignedIn(
  name: string,
  handler: (req: Request, admin: SupabaseClient, user: User) => Promise<Response>,
): void {
  Deno.serve(async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
    if (req.method !== 'POST') return json(405, { ok: false });

    const url = Deno.env.get('SUPABASE_URL');
    const key = secretKey();
    if (!url || !key) {
      console.error(`${name}: SUPABASE_URL or a secret key is missing`);
      return json(500, { ok: false });
    }
    const admin = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });

    // 401 without a valid user JWT; the body is not looked at.
    const token = /^Bearer\s+(.+)$/i.exec(req.headers.get('Authorization') ?? '')?.[1];
    if (!token) return json(401, { ok: false });
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return json(401, { ok: false });
    return handler(req, admin, data.user);
  });
}
