-- are_friends answered about any two users, so any signed-in user could read other people's friendships over
-- /rest/v1/rpc/are_friends (risk R6). Friendships are visible only to the two people in them (friendships RLS), so
-- answer only a caller who is one of them. Fails closed: no auth.uid() means false.
--
-- This replaces the Phase 2 note that later policies need to ask about a third person. Plan, RSVP, tag and check-in
-- rules all compare the caller with someone else. A security definer function that needs a pair without the caller
-- (Phase 6 top_friends, when a friend views the stats) must read public.friendships itself.
--
-- create or replace keeps the existing execute grants (authenticated and service_role only).
create or replace function public.are_friends(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
      select 1
      from public.friendships f
      where (select auth.uid()) in (a, b)
        and f.status = 'accepted'
        and ((f.requester_id = a and f.addressee_id = b) or (f.requester_id = b and f.addressee_id = a))
    );
$$;

comment on function public.are_friends(uuid, uuid) is
  'True if a and b are friends and the caller is a or b. False for any other caller.';
