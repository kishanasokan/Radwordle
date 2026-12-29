-- Create-only: four tables and their functions, all named anatomy_*, and all empty (ANATOMY_PLAN.md §7).
-- No existing table, view, function, access rule or row is touched. The sync tables are only read, through
-- sync_open, so this file goes after 20261224120000_progress_sync.sql.
--
-- Players and the website reach the tables only through the functions granted at the end. The site's public
-- key can call those, so the two that write for players without saved progress also ask for a key that only
-- the site's server has. Otherwise anyone could make up reports and get good marks taken out.

-- ── Tables ───────────────────────────────────────────────────────────────────

-- Which library the site uses. At most one row, and without it the site has no Learn Anatomy.
create table anatomy_library (
  only_row boolean primary key default true check (only_row),
  path text not null check (path ~ '^anatomy/library/[0-9a-f]{12}\.json$'),
  taken_out text[] not null default '{}' check (array_position(taken_out, null) is null),  -- marks taken out by hand
  site_key_hash bytea not null check (octet_length(site_key_hash) = 32),
  friends_on boolean not null default true,  -- false turns off playing a friend, and nothing else
  updated_at timestamptz not null default now()
);

-- What one device of a player who saves their progress has counted. The total is the sum of the devices.
-- The profile is not a foreign key, because that would put a trigger on an existing table.
create table anatomy_progress (
  profile_id uuid not null,
  player_hash text not null check (player_hash ~ '^[A-Za-z0-9-]{1,50}$'),  -- the same label as in sync_sources
  counts jsonb not null,                   -- {"structure": [asked, right]}
  bests jsonb not null,                    -- {"streak.all.any.1": 12}
  updated_at timestamptz not null default now(),
  primary key (profile_id, player_hash)
);

-- How often each mark was answered right and wrong, without any player
create table anatomy_mark_totals (
  mark text primary key check (mark ~ '^[A-Za-z0-9._-]{1,80}$'),
  answered_right bigint not null default 0 check (answered_right >= 0),
  answered_wrong bigint not null default 0 check (answered_wrong >= 0)
);

-- A player says that something is wrong with a mark. One device counts once for each mark.
create table anatomy_reports (
  mark text not null check (mark ~ '^[A-Za-z0-9._-]{1,80}$'),
  device_hash text not null check (device_hash ~ '^[0-9a-f]{64}$'),
  reason text not null check (reason in ('highlight', 'name', 'answer', 'other')),
  library text not null check (library ~ '^[0-9a-f]{12}$'),
  answer text check (length(answer) between 1 and 80),
  created_at timestamptz not null default now(),
  settled_at timestamptz,                  -- when Kishan looked at it
  primary key (mark, device_hash)
);
create index anatomy_reports_open on anatomy_reports (mark) where settled_at is null and reason in ('highlight', 'name');
create index anatomy_reports_device on anatomy_reports (device_hash, created_at);
create index anatomy_reports_time on anatomy_reports (created_at);

-- ── Parts of the functions below ─────────────────────────────────────────────

create function anatomy_is_site(p_site_key text) returns boolean language sql stable set search_path = '' as $$
  select p_site_key ~ '^[0-9a-f]{64}$' and exists (
    select 1 from public.anatomy_library where site_key_hash = sha256(decode(p_site_key, 'hex')))
$$;

-- Whether p_value can be saved as counts or as bests
create function anatomy_check_counts(p_value jsonb) returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_value) is distinct from 'object' or octet_length(p_value::text) > 200000 then false
    else not exists (
      select 1 from jsonb_each(p_value) as x (id, pair)
      where not (id ~ '^[A-Za-z0-9._-]{1,80}$' and pair::text ~ '^\[\d{1,6}, \d{1,6}\]$'
                 and case when pair::text ~ '^\[\d{1,6}, \d{1,6}\]$' then (pair->>1)::int <= (pair->>0)::int else false end))
    end
$$;
create function anatomy_check_bests(p_value jsonb) returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_value) is distinct from 'object' or octet_length(p_value::text) > 50000 then false
    else not exists (
      select 1 from jsonb_each(p_value) as x (id, best)
      where not (id ~ '^[A-Za-z0-9._-]{1,80}$' and best::text ~ '^\d{1,6}$'))
    end
$$;

-- The higher of both for each structure, and for each of its two numbers. So sending twice, sending late or
-- a browser that was cleared never makes a number lower.
create function anatomy_highest_counts(a jsonb, b jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(id, pair), '{}') from (
    select id, jsonb_build_array(max((pair->>0)::int), max((pair->>1)::int)) as pair
    from (select * from jsonb_each(a) union all select * from jsonb_each(b)) as x (id, pair) group by id) as y
$$;
create function anatomy_highest_bests(a jsonb, b jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(id, best), '{}') from (
    select id, max(best::text::int) as best
    from (select * from jsonb_each(a) union all select * from jsonb_each(b)) as x (id, best) group by id) as y
$$;

create function anatomy_keep(p_profile uuid, p_hash text, p_counts jsonb, p_bests jsonb) returns void
language sql set search_path = '' as $$
  insert into public.anatomy_progress as a (profile_id, player_hash, counts, bests) values (p_profile, p_hash, p_counts, p_bests)
  on conflict (profile_id, player_hash) do update
    set counts = public.anatomy_highest_counts(a.counts, excluded.counts),
        bests = public.anatomy_highest_bests(a.bests, excluded.bests), updated_at = now()
    -- A page sends all it has each time it is opened, often with nothing new
    where a.counts is distinct from public.anatomy_highest_counts(a.counts, excluded.counts)
       or a.bests is distinct from public.anatomy_highest_bests(a.bests, excluded.bests)
$$;

-- When two profiles were combined, this moves what the other one had. p_profile is locked by sync_open.
create function anatomy_follow_combined(p_profile uuid) returns void language plpgsql set search_path = '' as $$
declare x public.anatomy_progress;
begin
  for x in
    with recursive others as (
      select id from public.sync_profiles where combined_into = p_profile
      union
      select p.id from public.sync_profiles p join others o on p.combined_into = o.id
    )
    delete from public.anatomy_progress where profile_id in (select id from others) returning *
  loop
    perform public.anatomy_keep(p_profile, x.player_hash, x.counts, x.bests);
  end loop;
end $$;

-- Erases what belonged to a profile that is erased by now, a few at a time. A profile that was combined into
-- another one is kept for 30 days, and the site moves its counts at the moment of combining.
create function anatomy_erase_orphans() returns void language sql set search_path = '' as $$
  delete from public.anatomy_progress where (profile_id, player_hash) in (
    select profile_id, player_hash from public.anatomy_progress a
    where not exists (select 1 from public.sync_profiles where id = a.profile_id) limit 20 for update skip locked)
$$;

create function anatomy_progress_of(p_profile uuid, p_hash text) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('status', 'ok', 'devices', coalesce(jsonb_agg(
    jsonb_build_object('is_this', player_hash = p_hash, 'counts', counts, 'bests', bests) order by player_hash), '[]'))
  from public.anatomy_progress where profile_id = p_profile
$$;

-- ── What the website can call ────────────────────────────────────────────────

-- The library in use and the marks taken out of it, or null. A mark also goes out by itself when 5 devices say
-- that its highlight or name is wrong, until Kishan has looked. At most 20 can be out that way.
create function anatomy_current() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('path', path, 'friends_on', friends_on, 'taken_out', to_jsonb(taken_out || array(
    select mark from public.anatomy_reports where settled_at is null and reason in ('highlight', 'name')
    group by mark having count(*) >= 5 order by max(created_at), mark limit 20)))
  from public.anatomy_library
$$;

create function anatomy_fetch_progress(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_device public.sync_devices := public.sync_open(p_token);
begin
  if v_device.id is null then return '{"status": "disconnected"}'; end if;
  perform public.anatomy_follow_combined(v_device.profile_id);
  return public.anatomy_progress_of(v_device.profile_id, (select player_hash from public.sync_sources where id = v_device.source_id));
end $$;

-- Saves all that this device has counted so far, and answers as anatomy_fetch_progress
create function anatomy_save_progress(p_token text, p_counts jsonb, p_bests jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_device public.sync_devices := public.sync_open(p_token);
begin
  if v_device.id is null then return '{"status": "disconnected"}'; end if;
  if not (public.anatomy_check_counts(p_counts) and public.anatomy_check_bests(p_bests)) then
    raise exception 'These aren’t counts and bests' using errcode = '22023';
  end if;
  perform public.anatomy_keep(v_device.profile_id, s.player_hash, p_counts, p_bests)
  from public.sync_sources s where s.id = v_device.source_id;
  -- Together at most twice what one device can send
  if (select octet_length(counts::text) + octet_length(bests::text) from public.anatomy_progress a
      join public.sync_sources s using (player_hash) where s.id = v_device.source_id and a.profile_id = v_device.profile_id) > 250000 then
    raise exception 'Too many structures' using errcode = '22023';
  end if;
  perform public.anatomy_erase_orphans();
  return public.anatomy_fetch_progress(p_token);
end $$;

-- Adds the answers of one session: {"mark": [right, wrong]}
create function anatomy_add_totals(p_site_key text, p_totals jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if public.anatomy_is_site(p_site_key) is not true then raise exception 'Only the site can do this' using errcode = '42501'; end if;
  if jsonb_typeof(p_totals) is distinct from 'object' or octet_length(p_totals::text) > 50000 or exists (
    select 1 from jsonb_each(p_totals) as x (mark, pair) where not (mark ~ '^[A-Za-z0-9._-]{1,80}$' and pair::text ~ '^\[\d{1,2}, \d{1,2}\]$')) then
    raise exception 'These aren’t totals' using errcode = '22023';
  end if;
  -- In one fixed order, so that two sessions never wait for each other
  insert into public.anatomy_mark_totals as t (mark, answered_right, answered_wrong)
  select mark, (pair->>0)::int, (pair->>1)::int from jsonb_each(p_totals) as x (mark, pair) order by mark
  on conflict (mark) do update set answered_right = t.answered_right + excluded.answered_right,
                                   answered_wrong = t.answered_wrong + excluded.answered_wrong;
  return '{"status": "ok"}';
end $$;

-- 'full' after 20 reports of one device in a day, or 1,000 of all
create function anatomy_report(p_site_key text, p_device text, p_mark text, p_reason text, p_library text, p_answer text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if public.anatomy_is_site(p_site_key) is not true then raise exception 'Only the site can do this' using errcode = '42501'; end if;
  if (select count(*) from public.anatomy_reports where device_hash = p_device and created_at > now() - interval '1 day') >= 20
     or (select count(*) from public.anatomy_reports where created_at > now() - interval '1 day') >= 1000 then
    return '{"status": "full"}';
  end if;
  insert into public.anatomy_reports (mark, device_hash, reason, library, answer) values (p_mark, p_device, p_reason, p_library, p_answer)
  on conflict do nothing;
  return '{"status": "ok"}';
end $$;

-- ── Access ───────────────────────────────────────────────────────────────────

-- No policies, and no rights for anyone on the tables. The live project gives anon, authenticated and
-- service_role every right on each new table and function, so take everything away first.
alter table anatomy_library enable row level security;
alter table anatomy_progress enable row level security;
alter table anatomy_mark_totals enable row level security;
alter table anatomy_reports enable row level security;
revoke all on anatomy_library, anatomy_progress, anatomy_mark_totals, anatomy_reports from public, anon, authenticated, service_role;
revoke all on function anatomy_is_site, anatomy_check_counts, anatomy_check_bests, anatomy_highest_counts, anatomy_highest_bests,
  anatomy_keep, anatomy_follow_combined, anatomy_erase_orphans, anatomy_progress_of, anatomy_current, anatomy_fetch_progress,
  anatomy_save_progress, anatomy_add_totals, anatomy_report
  from public, anon, authenticated, service_role;
grant execute on function anatomy_current, anatomy_fetch_progress, anatomy_save_progress, anatomy_add_totals, anatomy_report to anon;
