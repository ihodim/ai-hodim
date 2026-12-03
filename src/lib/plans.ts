import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';
import { fromSofiaInput, toSofiaInput } from './sofia-time';
import { upcomingSince } from './venues';

// Plans. RLS decides who sees what (can_see_plan, Q9 RSVP visibility, tags only once accepted); save_plan writes a
// plan with its hidden list and tags in one transaction. This module only shapes data for the UI.

type Client = SupabaseClient<Database>;
export type RsvpStatus = Database['public']['Enums']['rsvp_status'];
export const RSVP_STATUSES: readonly RsvpStatus[] = ['going', 'maybe', 'out'];

export interface PlanInput {
  venueId: string;
  eventId: string | null;
  startsAt: string;
  hidden: string[];
  tagged: string[];
}

export type Counts = Record<RsvpStatus, number>;

/** Default for the time field: tonight 22:00 Sofia time, or the next full hour once that has passed. */
export function defaultStartsAt(now = new Date()): string {
  const tonight = `${toSofiaInput(now.toISOString()).slice(0, 10)}T22:00`;
  if (Date.parse(fromSofiaInput(tonight) ?? '') > now.getTime()) return tonight;
  return toSofiaInput(new Date(Math.ceil(now.getTime() / 3600_000) * 3600_000).toISOString());
}

/** The datetime-local value as starts_at, or null if it is invalid or already in the past. */
export function planStartsAt(local: string, now = new Date()): string | null {
  const iso = fromSofiaInput(local);
  return iso && Date.parse(iso) > now.getTime() ? iso : null;
}

/** People I can see per status, plus how many more the counts hold that RLS hides from me (Q9). */
export function whoIsComing(
  rsvps: readonly { status: RsvpStatus; username: string }[],
  counts: Counts | null,
): Record<RsvpStatus, { names: string[]; others: number }> {
  const out = {} as Record<RsvpStatus, { names: string[]; others: number }>;
  for (const s of RSVP_STATUSES) {
    const names = rsvps
      .filter((r) => r.status === s)
      .map((r) => r.username)
      .sort((a, b) => a.localeCompare(b));
    out[s] = { names, others: Math.max(0, (counts?.[s] ?? 0) - names.length) };
  }
  return out;
}

// ---- data access --------------------------------------------------------------------------------------------------

const FEED =
  'id, starts_at, venue:venues(name), event:events(performer), creator:profiles!plans_creator_id_fkey(username)';

/** Upcoming plans I can see, soonest first, with my RSVP and whether I have a pending invite. */
export async function listPlans(client: Client, myId: string) {
  const [plans, mine, invites] = await Promise.all([
    client.from('plans').select(FEED).gte('starts_at', upcomingSince()).order('starts_at'),
    client.from('plan_rsvps').select('plan_id, status').eq('user_id', myId),
    client.from('plan_tags').select('plan_id').eq('tagged_user_id', myId).eq('status', 'pending'),
  ]);
  if (plans.error) throw plans.error;
  if (mine.error) throw mine.error;
  if (invites.error) throw invites.error;
  const rsvp = new Map(mine.data.map((r) => [r.plan_id, r.status]));
  const invited = new Set(invites.data.map((t) => t.plan_id));
  return plans.data.map((p) => ({ ...p, myRsvp: rsvp.get(p.id) ?? null, invited: invited.has(p.id) }));
}
export type FeedPlan = Awaited<ReturnType<typeof listPlans>>[number];

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/** The plan page, or null if it doesn't exist for me (a hidden plan looks exactly like a missing one). */
export async function getPlan(client: Client, id: string) {
  if (!UUID.test(id)) return null;
  const [plan, counts] = await Promise.all([
    client
      .from('plans')
      .select(
        `id, creator_id, venue_id, event_id, starts_at,
         venue:venues(name, address), event:events(performer),
         creator:profiles!plans_creator_id_fkey(username),
         rsvps:plan_rsvps(user_id, status, profile:profiles(username)),
         tags:plan_tags(tagged_user_id, status, profile:profiles!plan_tags_tagged_user_id_fkey(username)),
         hidden:plan_hidden_from(user_id)`,
      )
      .eq('id', id)
      .maybeSingle(),
    client.rpc('plan_rsvp_counts', { p_plan_id: id }),
  ]);
  if (plan.error) throw plan.error;
  if (counts.error) throw counts.error;
  if (!plan.data) return null;
  const c = counts.data[0];
  return {
    ...plan.data,
    counts: c ? { going: c.going_count, maybe: c.maybe_count, out: c.out_count } : null,
  };
}
export type PlanDetail = NonNullable<Awaited<ReturnType<typeof getPlan>>>;

/** Creates (id null) or edits a plan. Returns its id. */
export async function savePlan(client: Client, id: string | null, input: PlanInput): Promise<string> {
  const { data, error } = await client.rpc('save_plan', {
    // The generated types mark SQL args non-null; null is how save_plan tells "create" from "edit".
    p_id: id as string,
    p_venue_id: input.venueId,
    p_event_id: input.eventId as string,
    p_starts_at: input.startsAt,
    p_hidden: input.hidden,
    p_tagged: input.tagged,
  });
  if (error) throw error;
  return data;
}

export async function deletePlan(client: Client, id: string): Promise<void> {
  const { error } = await client.from('plans').delete().eq('id', id);
  if (error) throw error;
}

export async function setRsvp(client: Client, planId: string, userId: string, status: RsvpStatus) {
  const { error } = await client.from('plan_rsvps').upsert({ plan_id: planId, user_id: userId, status });
  if (error) throw error;
}

/** The tagged person accepts (status) or declines (delete). */
export async function answerTag(client: Client, planId: string, userId: string, accept: boolean) {
  const match = { plan_id: planId, tagged_user_id: userId };
  const { error } = accept
    ? await client.from('plan_tags').update({ status: 'accepted' }).match(match)
    : await client.from('plan_tags').delete().match(match);
  if (error) throw error;
}

/** Calls onChange whenever an RSVP or tag of this plan changes. Returns the unsubscribe function. */
export function subscribePlan(client: Client, planId: string, onChange: () => void): () => void {
  const filter = `plan_id=eq.${planId}`;
  // Realtime can't filter deletes, so they arrive for every plan; old holds the primary key, which has plan_id.
  const onEvent = (p: { new: object; old: object }) => {
    const row = ('plan_id' in p.new ? p.new : p.old) as { plan_id?: string };
    if (row.plan_id === planId) onChange();
  };
  const channel = client
    .channel(`plan:${planId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'plan_rsvps', filter }, onEvent)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'plan_tags', filter }, onEvent)
    .subscribe();
  return () => void client.removeChannel(channel);
}
