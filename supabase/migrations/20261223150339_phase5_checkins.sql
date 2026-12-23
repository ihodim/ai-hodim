-- Phase 5: verified check-ins. Contract: docs/CONTRACTS.md "Phase 5". Spec: supabase/tests/database/050-*.
-- Only the verify-checkin Edge Function (service role) writes check-ins and photos. Raw coordinates are never stored.

create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  venue_id uuid not null references public.venues (id) on delete restrict,
  created_at timestamptz not null default now(),
  night_date date not null,
  distance_m integer not null,
  accuracy_m integer not null,
  photo_path text not null,
  -- Q15: one per venue per night. Also decides the race between two simultaneous requests.
  unique (user_id, venue_id, night_date)
);

create index checkins_venue_idx on public.checkins (venue_id);
-- The photo policy below looks a check-in up by its photo.
create index checkins_photo_path_idx on public.checkins (photo_path);

-- The Sofia date on which the venue's window containing p_ts started, or null outside the window (Q14, Q16).
-- Start inclusive, end exclusive. security invoker: anyone who can read the venue can already see its window.
create function public.checkin_night(p_venue_id uuid, p_ts timestamptz)
returns date
language sql
stable
security invoker
set search_path = ''
as $$
  select case
    when v.checkin_window_start <= v.checkin_window_end then
      case when l.ts::time >= v.checkin_window_start and l.ts::time < v.checkin_window_end then l.ts::date end
    when l.ts::time >= v.checkin_window_start then l.ts::date
    when l.ts::time < v.checkin_window_end then l.ts::date - 1
  end
  from public.venues v
  cross join (select p_ts at time zone 'Europe/Sofia' as ts) l
  where v.id = p_venue_id;
$$;

revoke execute on function public.checkin_night(uuid, timestamptz) from public, anon;
grant execute on function public.checkin_night(uuid, timestamptz) to authenticated, service_role;

alter table public.checkins enable row level security;
revoke all on table public.checkins from anon, authenticated;
-- anon gets SELECT but no policy, so RLS returns 0 rows instead of a permission error.
grant select on table public.checkins to anon, authenticated;
grant delete on table public.checkins to authenticated;

create policy checkins_select on public.checkins
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or public.are_friends((select auth.uid()), user_id)
    or (select public.is_admin())
  );
create policy checkins_delete_admin on public.checkins
  for delete to authenticated using ((select public.is_admin()));

-- Rate limit: one row per user, a fixed one-minute window. Service role only (RLS on, no policy, no grants).
create table public.checkin_rate (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  window_start timestamptz not null default now(),
  hits integer not null default 1
);
alter table public.checkin_rate enable row level security;
revoke all on table public.checkin_rate from anon, authenticated;

-- Counts this request and says whether it is allowed. The upsert locks the row, so parallel requests all count.
create function public.checkin_rate_ok(p_user_id uuid)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  insert into public.checkin_rate as r (user_id) values (p_user_id)
  on conflict (user_id) do update set
    hits = case when r.window_start > now() - interval '1 minute' then r.hits + 1 else 1 end,
    window_start = case when r.window_start > now() - interval '1 minute' then r.window_start else now() end
  returning hits <= 20;
$$;

revoke execute on function public.checkin_rate_ok(uuid) from public, anon, authenticated;
grant execute on function public.checkin_rate_ok(uuid) to service_role;

-- Photos: private bucket, {user_id}/{checkin_id}.jpg. No insert, update or delete policy, so no client writes.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('checkin-photos', 'checkin-photos', false, 2097152, '{image/jpeg}');

create policy checkin_photos_select_owner on storage.objects
  for select to authenticated
  using (bucket_id = 'checkin-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Friends for 24 hours. are_friends is repeated because checkins RLS also lets admins read, and an admin who isn't
-- a friend has no right to the photo.
create policy checkin_photos_select_friend on storage.objects
  for select to authenticated
  using (
    bucket_id = 'checkin-photos'
    and exists (
      select 1
      from public.checkins c
      where c.photo_path = objects.name
        and c.created_at > now() - interval '24 hours'
        and public.are_friends((select auth.uid()), c.user_id)
    )
  );
