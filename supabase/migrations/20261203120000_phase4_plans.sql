-- Phase 4: plans, RSVPs, tags, hiding. Contract: docs/CONTRACTS.md "Phase 4". Spec: supabase/tests/database/040-*.
-- A plan is visible to its creator and the creator's friends who are not hidden from it (can_see_plan). A hidden
-- friend can't read plan_hidden_from, and to them the plan doesn't exist.
-- Friendship checks either read public.friendships directly or call are_friends(caller, x), so they keep working
-- once are_friends answers only callers who are one of the pair (PR #13).

create type public.rsvp_status as enum ('going', 'maybe', 'out');
create type public.tag_status as enum ('pending', 'accepted');

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  venue_id uuid not null references public.venues (id) on delete restrict,
  event_id uuid references public.events (id) on delete set null,
  starts_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.plan_rsvps (
  plan_id uuid not null references public.plans (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status public.rsvp_status not null,
  updated_at timestamptz not null default now(),
  primary key (plan_id, user_id)
);

create table public.plan_tags (
  plan_id uuid not null references public.plans (id) on delete cascade,
  tagged_user_id uuid not null references public.profiles (id) on delete cascade,
  tagged_by uuid not null references public.profiles (id) on delete cascade,
  status public.tag_status not null default 'pending',
  created_at timestamptz not null default now(),
  primary key (plan_id, tagged_user_id)
);

create table public.plan_hidden_from (
  plan_id uuid not null references public.plans (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (plan_id, user_id)
);

-- The feed reads upcoming plans; the rest cover FKs that cascade when a profile is deleted.
create index plans_starts_at_idx on public.plans (starts_at);
create index plans_creator_idx on public.plans (creator_id);
create index plan_rsvps_user_idx on public.plan_rsvps (user_id);
create index plan_tags_tagged_user_idx on public.plan_tags (tagged_user_id);
create index plan_hidden_from_user_idx on public.plan_hidden_from (user_id);

-- Helpers --------------------------------------------------------------------------------------------------------
-- security definer: they read plan_hidden_from and friendships, which the caller's RLS hides. Each answers only
-- about the caller.

create function public.can_see_plan(p_plan_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.plans p
    where p.id = p_plan_id
      and (
        p.creator_id = (select auth.uid())
        or (
          exists (
            select 1
            from public.friendships f
            where f.status = 'accepted'
              and (
                (f.requester_id = p.creator_id and f.addressee_id = (select auth.uid()))
                or (f.addressee_id = p.creator_id and f.requester_id = (select auth.uid()))
              )
          )
          and not exists (
            select 1 from public.plan_hidden_from h where h.plan_id = p.id and h.user_id = (select auth.uid())
          )
        )
      )
  );
$$;

-- Counts every RSVP, including people the caller can't see (Q9). HAVING with no GROUP BY returns no row at all
-- when the caller can't see the plan, instead of a row of zeros.
create function public.plan_rsvp_counts(p_plan_id uuid)
returns table (going_count int, maybe_count int, out_count int)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (count(*) filter (where r.status = 'going'))::int,
    (count(*) filter (where r.status = 'maybe'))::int,
    (count(*) filter (where r.status = 'out'))::int
  from public.plan_rsvps r
  where r.plan_id = p_plan_id
  having public.can_see_plan(p_plan_id);
$$;

-- An accepted tag the caller may see as a third party: the plan is visible, and there is no block between the caller
-- and the tagged person in either direction. False is indistinguishable from "not tagged", so a blocked person
-- learns nothing (Q12).
create function public.can_see_tag(p_plan_id uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
      select 1 from public.plan_tags t
      where t.plan_id = p_plan_id and t.tagged_user_id = p_user and t.status = 'accepted'
    )
    and public.can_see_plan(p_plan_id)
    and not exists (
      select 1
      from public.friendships f
      where f.status = 'blocked'
        and least(f.requester_id, f.addressee_id) = least(p_user, (select auth.uid()))
        and greatest(f.requester_id, f.addressee_id) = greatest(p_user, (select auth.uid()))
    );
$$;

-- Triggers -------------------------------------------------------------------------------------------------------

-- security definer so the check sees the event whatever the caller can read.
create function public.plans_check_event_venue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.event_id is not null
     and not exists (select 1 from public.events e where e.id = new.event_id and e.venue_id = new.venue_id) then
    raise exception 'the event is at a different venue';
  end if;
  return new;
end;
$$;

create trigger plans_check_event_venue
  before insert or update of venue_id, event_id on public.plans
  for each row execute function public.plans_check_event_venue();

create function public.plan_rsvps_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger plan_rsvps_touch
  before update on public.plan_rsvps
  for each row execute function public.plan_rsvps_touch();

-- Hiding a plan from someone removes their tag and RSVP on it, so their own rows can't reveal the plan. security
-- definer because the creator can't delete other people's RSVPs through RLS.
create function public.plan_hidden_from_cleanup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.plan_tags where plan_id = new.plan_id and tagged_user_id = new.user_id;
  delete from public.plan_rsvps where plan_id = new.plan_id and user_id = new.user_id;
  return null;
end;
$$;

create trigger plan_hidden_from_cleanup
  after insert on public.plan_hidden_from
  for each row execute function public.plan_hidden_from_cleanup();

-- Only friends can be tagged, so a tag ends with the friendship (unfriend deletes the row, a block replaces it).
-- Otherwise a tagger would keep a tag row whose profile vanishes only after a block, which tells them about it (Q12).
create function public.friendships_end_tags()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'accepted' and (tg_op = 'DELETE' or new.status <> 'accepted') then
    delete from public.plan_tags t
    where (t.tagged_by = old.requester_id and t.tagged_user_id = old.addressee_id)
       or (t.tagged_by = old.addressee_id and t.tagged_user_id = old.requester_id);
  end if;
  return null;
end;
$$;

create trigger friendships_end_tags
  after update or delete on public.friendships
  for each row execute function public.friendships_end_tags();

-- Row Level Security and grants ----------------------------------------------------------------------------------
alter table public.plans enable row level security;
alter table public.plan_rsvps enable row level security;
alter table public.plan_tags enable row level security;
alter table public.plan_hidden_from enable row level security;

-- revoke all also drops Supabase's default TRUNCATE grant, which bypasses RLS.
revoke all on table public.plans, public.plan_rsvps, public.plan_tags, public.plan_hidden_from from anon, authenticated;
-- anon gets SELECT but no policy, so RLS returns 0 rows instead of a permission error.
grant select on table public.plans, public.plan_rsvps, public.plan_tags, public.plan_hidden_from to anon, authenticated;
grant insert, delete, update (venue_id, event_id, starts_at) on table public.plans to authenticated;
-- An upsert's ON CONFLICT DO UPDATE sets every column it sends; the policies pin plan_id and user_id.
grant insert, update (plan_id, user_id, status) on table public.plan_rsvps to authenticated;
grant insert, delete, update (status) on table public.plan_tags to authenticated;
grant insert, delete on table public.plan_hidden_from to authenticated;

-- The creator check is inline, not only inside can_see_plan: INSERT ... RETURNING checks this policy against the new
-- row, which can_see_plan (a stable function, reading the statement's snapshot) can't see yet.
create policy plans_select_visible on public.plans
  for select to authenticated using (creator_id = (select auth.uid()) or public.can_see_plan(id));
create policy plans_insert_own on public.plans
  for insert to authenticated with check (creator_id = (select auth.uid()));
create policy plans_update_creator on public.plans
  for update to authenticated
  using (creator_id = (select auth.uid())) with check (creator_id = (select auth.uid()));
create policy plans_delete_creator on public.plans
  for delete to authenticated using (creator_id = (select auth.uid()));

-- Q9: your own RSVP, the creator's and your friends', on a plan you can see. Everyone else only in the counts.
create policy plan_rsvps_select on public.plan_rsvps
  for select to authenticated
  using (
    public.can_see_plan(plan_id)
    and (
      user_id = (select auth.uid())
      or public.are_friends((select auth.uid()), user_id)
      or user_id = (select p.creator_id from public.plans p where p.id = plan_rsvps.plan_id)
    )
  );
create policy plan_rsvps_insert_own on public.plan_rsvps
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.can_see_plan(plan_id));
create policy plan_rsvps_update_own on public.plan_rsvps
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.can_see_plan(plan_id));

create policy plan_tags_select on public.plan_tags
  for select to authenticated
  using (
    tagged_by = (select auth.uid())
    or tagged_user_id = (select auth.uid())
    or public.can_see_tag(plan_id, tagged_user_id)
  );
-- Q10: only the creator tags, a friend the plan isn't hidden from, and always as pending.
create policy plan_tags_insert_creator on public.plan_tags
  for insert to authenticated
  with check (
    tagged_by = (select auth.uid())
    and status = 'pending'
    and exists (select 1 from public.plans p where p.id = plan_tags.plan_id and p.creator_id = (select auth.uid()))
    and public.are_friends((select auth.uid()), tagged_user_id)
    and not exists (
      select 1 from public.plan_hidden_from h
      where h.plan_id = plan_tags.plan_id and h.user_id = plan_tags.tagged_user_id
    )
  );
-- Only the tagged person accepts. Declining is a delete.
create policy plan_tags_update_tagged on public.plan_tags
  for update to authenticated
  using (tagged_user_id = (select auth.uid()))
  with check (tagged_user_id = (select auth.uid()) and status = 'accepted');
create policy plan_tags_delete_party on public.plan_tags
  for delete to authenticated
  using (tagged_user_id = (select auth.uid()) or tagged_by = (select auth.uid()));

create policy plan_hidden_from_creator on public.plan_hidden_from
  for all to authenticated
  using (exists (select 1 from public.plans p where p.id = plan_hidden_from.plan_id and p.creator_id = (select auth.uid())))
  with check (
    exists (select 1 from public.plans p where p.id = plan_hidden_from.plan_id and p.creator_id = (select auth.uid()))
  );

-- Q9: people with an accepted tag on a plan you can see are readable by username, even if they aren't your friends.
create policy profiles_select_tagged on public.profiles
  for select to authenticated
  using (
    exists (
      select 1 from public.plan_tags t
      where t.tagged_user_id = profiles.id and public.can_see_tag(t.plan_id, t.tagged_user_id)
    )
  );

-- save_plan: creates (p_id null) or edits a plan with its hidden list and tags in one transaction, so a failed tag
-- can never leave a plan visible to someone it should be hidden from. security invoker: every write goes through
-- the caller's RLS above. Hidden rows are written before tags, and their trigger removes tags of newly hidden friends.
create function public.save_plan(
  p_id uuid,
  p_venue_id uuid,
  p_event_id uuid,
  p_starts_at timestamptz,
  p_hidden uuid[],
  p_tagged uuid[]
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_hidden uuid[] := coalesce(p_hidden, '{}');
  v_tagged uuid[] := coalesce(p_tagged, '{}');
begin
  if v_id is null then
    insert into public.plans (venue_id, event_id, starts_at)
    values (p_venue_id, p_event_id, p_starts_at)
    returning id into v_id;
  else
    update public.plans set venue_id = p_venue_id, event_id = p_event_id, starts_at = p_starts_at where id = v_id;
    if not found then
      raise exception 'plan not found';
    end if;
  end if;

  delete from public.plan_hidden_from h where h.plan_id = v_id and not (h.user_id = any (v_hidden));
  insert into public.plan_hidden_from (plan_id, user_id)
  select v_id, u from unnest(v_hidden) u
  on conflict do nothing;

  delete from public.plan_tags t where t.plan_id = v_id and not (t.tagged_user_id = any (v_tagged));
  insert into public.plan_tags (plan_id, tagged_user_id, tagged_by)
  select v_id, u, (select auth.uid()) from unnest(v_tagged) u
  on conflict do nothing;

  return v_id;
end;
$$;

-- Execute grants: signed-in users only --------------------------------------------------------------------------
revoke execute on function
  public.can_see_plan(uuid),
  public.plan_rsvp_counts(uuid),
  public.can_see_tag(uuid, uuid),
  public.save_plan(uuid, uuid, uuid, timestamptz, uuid[], uuid[])
from public, anon;
grant execute on function
  public.can_see_plan(uuid),
  public.plan_rsvp_counts(uuid),
  public.can_see_tag(uuid, uuid),
  public.save_plan(uuid, uuid, uuid, timestamptz, uuid[], uuid[])
to authenticated, service_role;
-- Trigger functions are never called directly.
revoke execute on function
  public.plans_check_event_venue(),
  public.plan_rsvps_touch(),
  public.plan_hidden_from_cleanup(),
  public.friendships_end_tags()
from public, anon, authenticated;

-- Realtime: the live "who's coming" list. Realtime applies RLS to each subscriber for inserts and updates. Deletes
-- reach every subscriber with only the primary key (a Supabase Realtime limitation), which is a known gap.
alter publication supabase_realtime add table public.plan_rsvps, public.plan_tags;
