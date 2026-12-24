-- Create-only: five tables and their functions, all named sync_*, and all empty (plan §9.4, §9.5, §9.9).
-- No existing table, view, function, access rule or row is touched.
--
-- Players and the website reach the tables only through the functions granted at the end. The website
-- sends every code, Google account and device as a keyed hash that only its server can make. It is
-- hashed once more here, so a copy of these tables can't be used to connect.

-- ── Tables ───────────────────────────────────────────────────────────────────

-- One per player who saves their progress
create table sync_profiles (
  id uuid primary key default gen_random_uuid(),
  rev bigint not null default 0,           -- goes up by 1 for each game and starting point saved
  created_at timestamptz not null default now(),
  deleted_at timestamptz,                  -- hidden from then on, and erased 30 days later
  combined_into uuid references sync_profiles on delete set null  -- hidden because this one has it all now
);
create index sync_profiles_deleted on sync_profiles (deleted_at) where deleted_at is not null;
create index sync_profiles_combined on sync_profiles (combined_into) where combined_into is not null;

-- What opens a profile. After two are combined, the codes and Google accounts of both open the one left.
create table sync_keys (
  key_hash bytea primary key check (octet_length(key_hash) = 32),
  profile_id uuid not null references sync_profiles on delete cascade,
  kind text not null check (kind in ('code', 'google')),
  label text not null,                     -- the chosen part of the code, or 'k•••@gmail.com'
  created_at timestamptz not null default now(),
  check (case kind when 'code' then label ~ '^[A-Z0-9][A-Z0-9-]{1,18}[A-Z0-9]$' else length(label) between 1 and 60 end)
);
create index sync_keys_profile on sync_keys (profile_id);

-- What a device had when it connected. One each time, also when the same device connects again.
create table sync_sources (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references sync_profiles on delete cascade,
  player_hash text not null check (player_hash ~ '^[A-Za-z0-9-]{1,50}$'),  -- a label, never a key
  connected_at timestamptz not null default now(),
  daily_played int not null check (daily_played between 0 and 100000),
  daily_won int not null check (daily_won between 0 and 100000),
  daily_wins int[] not null,               -- wins on guess 1 to 6
  daily_streak int not null check (daily_streak between 0 and 100000),
  daily_best_streak int not null check (daily_best_streak between 0 and 100000),
  daily_last_day int check (daily_last_day between 0 and 100000),
  archive_played int not null check (archive_played between 0 and 100000),
  archive_won int not null check (archive_won between 0 and 100000),
  archive_wins int[] not null,
  -- The only two that change: all the guess time this device has counted so far
  guess_seconds double precision not null check (guess_seconds between 0 and 1e9),
  guess_count int not null check (guess_count between 0 and 1000000),
  rev bigint not null,
  check (cardinality(daily_wins) = 6 and 0 <= all (daily_wins) and 100000 >= all (daily_wins)),
  check (cardinality(archive_wins) = 6 and 0 <= all (archive_wins) and 100000 >= all (archive_wins)),
  check (array_position(daily_wins, null) is null and array_position(archive_wins, null) is null)
);
create index sync_sources_new on sync_sources (profile_id, rev);

create table sync_devices (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references sync_profiles on delete cascade,
  source_id uuid not null references sync_sources on delete cascade,
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  name text not null check (length(name) between 1 and 60),  -- 'iPhone, Safari'
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index sync_devices_profile on sync_devices (profile_id);
create index sync_devices_source on sync_devices (source_id);

create table sync_plays (
  profile_id uuid not null references sync_profiles on delete cascade,
  player_hash text not null check (player_hash ~ '^[A-Za-z0-9-]{1,50}$'),
  mode text not null check (mode in ('daily', 'archive', 'featured', 'unknown')),
  day int not null check (day >= 0),       -- for a Featured Case, its number
  finished boolean not null,
  won boolean not null check (finished or not won),
  guess_count int not null,
  guesses text[] not null,                 -- empty when only their number is known
  results text[] not null,
  hints_shown int not null check (hints_shown between 0 and 5),
  seconds int check (seconds between 0 and 100000000),
  finished_at timestamptz check (finished or finished_at is null),
  before_start boolean not null,           -- sent along with a starting point, so finished before it
  release_day int,                         -- these two for a Featured Case only
  started_day int,
  rev bigint not null,
  -- 0 while playing, then the number of guesses of a win, or 7 for a loss. A browser that was cleared
  -- can finish the same game again. Then both results are kept, and the site counts the better one.
  result int not null generated always as (case when not finished then 0 when won then guess_count else 7 end) stored,
  primary key (profile_id, player_hash, mode, day, result),
  check (guess_count between 1 and case mode when 'featured' then 6 else 5 end),
  check (cardinality(guesses) in (0, guess_count) and cardinality(results) in (0, guess_count)),
  check (array_position(guesses, null) is null and octet_length(guesses::text) <= 1500),
  check (results <@ array['correct', 'partial', 'incorrect']),
  check (case mode when 'featured' then day >= 1 and release_day % 7 = 6 and started_day >= release_day
         else num_nonnulls(release_day, started_day) = 0 end),
  check (mode <> 'featured' or num_nulls(release_day, started_day) = 0)
);
create index sync_plays_new on sync_plays (profile_id, rev);

-- ── Nothing saved is ever changed or lost ────────────────────────────────────

create function sync_refuse() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Saved progress can’t be changed or removed (% on %)', tg_op, tg_table_name;
end $$;

-- A game that isn't finished can only move forward
create trigger only_move_forward before update on sync_plays for each row
  when (old.finished or not (new.finished or new.guess_count > old.guess_count)
        or (new.profile_id, new.player_hash, new.mode, new.day) is distinct from (old.profile_id, old.player_hash, old.mode, old.day))
  execute function sync_refuse();
create trigger only_guess_time_changes before update on sync_sources for each row
  when (to_jsonb(new) - '{guess_seconds,guess_count,rev}'::text[] is distinct from to_jsonb(old) - '{guess_seconds,guess_count,rev}'::text[]
        or new.guess_count < old.guess_count)
  execute function sync_refuse();

-- A profile can only be erased 30 days after it was deleted, or combined into another one
create trigger keep_30_days before delete on sync_profiles for each row
  when (old.deleted_at is null or old.deleted_at > now() - interval '30 days')
  execute function sync_refuse();

-- Its games and starting points go with it, and never on their own
create function sync_refuse_while_kept() returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.sync_profiles where id = old.profile_id) then
    raise exception 'Saved progress can’t be changed or removed (% on %)', tg_op, tg_table_name;
  end if;
  return old;
end $$;
create trigger keep_with_profile before delete on sync_sources for each row execute function sync_refuse_while_kept();
create trigger keep_with_profile before delete on sync_plays for each row execute function sync_refuse_while_kept();

create trigger never_truncate before truncate on sync_profiles for each statement execute function sync_refuse();
create trigger never_truncate before truncate on sync_sources for each statement execute function sync_refuse();
create trigger never_truncate before truncate on sync_plays for each statement execute function sync_refuse();

-- ── Parts of the functions below ─────────────────────────────────────────────

-- How a key is stored. Null for anything that isn't a hash made by the website.
create function sync_hash(p_key text) returns bytea language sql immutable set search_path = '' as $$
  select case when p_key ~ '^[0-9a-f]{64}$' then sha256(decode(p_key, 'hex')) end
$$;

-- The device with this token, or null when it isn't connected. This and sync_find lock the profile until
-- the function that called them is done, so everything that happens to one profile happens in turn.
create function sync_open(p_token text) returns sync_devices language plpgsql set search_path = '' as $$
declare v_device public.sync_devices;
begin
  loop
    select * into v_device from public.sync_devices where token_hash = public.sync_hash(p_token);
    if not found then return null; end if;
    perform 1 from public.sync_profiles where id = v_device.profile_id for update;
    -- While this waited, the device can have been removed, or its profile combined into another
    if exists (select 1 from public.sync_devices where id = v_device.id and profile_id = v_device.profile_id) then
      return v_device;
    end if;
  end loop;
end $$;

-- The profile that a code or Google account opens, also when it was deleted, or null.
create function sync_find(p_key text) returns sync_profiles language plpgsql set search_path = '' as $$
declare
  v_id uuid;
  v_profile public.sync_profiles;
begin
  loop
    select profile_id into v_id from public.sync_keys where key_hash = public.sync_hash(p_key);
    if not found then return null; end if;
    select * into v_profile from public.sync_profiles where id = v_id for update;
    if exists (select 1 from public.sync_keys where key_hash = public.sync_hash(p_key) and profile_id = v_id) then
      return case when v_profile.deleted_at <= now() - interval '30 days' then null else v_profile end;
    end if;
  end loop;
end $$;

-- Everything the website needs to know about a profile, with the games and starting points saved after
-- p_after. When there is more, the website asks again with the rev it got.
create function sync_state(p_profile uuid, p_device uuid, p_after bigint) returns jsonb
language sql stable set search_path = '' as $$
  with plays as (
    select * from public.sync_plays where profile_id = p_profile and rev > p_after order by rev limit 2000
  ), page as (
    select count(*) = 2000 as is_full, max(rev) as last_rev from plays
  )
  select jsonb_build_object(
    'status', case when p.deleted_at is null then 'ok' else 'deleted' end,
    'deleted_at', p.deleted_at,
    'created_at', p.created_at,
    'rev', case when page.is_full then page.last_rev else p.rev end,
    'more', page.is_full,
    'code_name', (select label from public.sync_keys where profile_id = p.id and kind = 'code' order by created_at desc limit 1),
    'google_hint', (select label from public.sync_keys where profile_id = p.id and kind = 'google' order by created_at desc limit 1),
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'created_at', d.created_at,
                  'last_seen_at', d.last_seen_at, 'is_this', d.id is not distinct from p_device) order by d.last_seen_at desc), '[]')
                from public.sync_devices d where d.profile_id = p.id),
    'sources', (select coalesce(jsonb_agg(to_jsonb(s) - 'profile_id' order by s.rev), '[]')
                from public.sync_sources s where s.profile_id = p.id and s.rev > p_after),
    'plays', (select coalesce(jsonb_agg(to_jsonb(plays) - '{profile_id,result}'::text[] order by plays.rev), '[]') from plays)
  )
  from public.sync_profiles p, page where p.id = p_profile
$$;

-- Saves one game, and tells whether that changed anything. Sending a game again never does.
create function sync_save_play(x sync_plays) returns boolean language plpgsql set search_path = '' as $$
begin
  update public.sync_plays s
  set finished = x.finished, won = x.won, guess_count = x.guess_count, guesses = x.guesses, results = x.results,
      hints_shown = x.hints_shown, seconds = x.seconds, finished_at = x.finished_at, before_start = x.before_start,
      release_day = x.release_day, started_day = x.started_day, rev = x.rev
  where s.profile_id = x.profile_id and s.player_hash = x.player_hash and s.mode = x.mode and s.day = x.day
    and not s.finished and (x.finished or x.guess_count > s.guess_count);
  if found then return true; end if;

  -- What is saved is as far as this one, or finished
  if not x.finished and exists (select 1 from public.sync_plays s where s.profile_id = x.profile_id
                                and s.player_hash = x.player_hash and s.mode = x.mode and s.day = x.day) then
    return false;
  end if;

  insert into public.sync_plays (profile_id, player_hash, mode, day, finished, won, guess_count, guesses, results,
    hints_shown, seconds, finished_at, before_start, release_day, started_day, rev)
  values (x.profile_id, x.player_hash, x.mode, x.day, x.finished, x.won, x.guess_count, x.guesses, x.results,
    x.hints_shown, x.seconds, x.finished_at, x.before_start, x.release_day, x.started_day, x.rev)
  on conflict do nothing;
  return found;
end $$;

-- Saves the games of one device
create function sync_save_games(p_profile uuid, p_hash text, p_before_start boolean, p_games jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  x public.sync_plays;
  v_rev bigint := (select rev from public.sync_profiles where id = p_profile);
  -- A minute early, because the website's clock can be ahead of this one at midnight
  v_today int := ((now() + interval '1 minute') at time zone 'America/New_York')::date - date '2025-12-29';
begin
  for x in select * from jsonb_populate_recordset(null::public.sync_plays, p_games) loop
    if greatest(x.day, x.release_day, x.started_day) > v_today then
      raise exception 'Day % hasn’t come yet', greatest(x.day, x.release_day, x.started_day) using errcode = '22023';
    end if;
    x.profile_id := p_profile;
    x.player_hash := p_hash;
    x.before_start := p_before_start;
    -- Nothing was finished later than now. Only games from before the site had sync have no time
    if x.finished_at > now() or (x.finished_at is null and x.finished and not p_before_start) then
      x.finished_at := now();
    end if;
    x.rev := v_rev + 1;
    if public.sync_save_play(x) then v_rev := v_rev + 1; end if;
  end loop;
  update public.sync_profiles set rev = v_rev where id = p_profile and rev <> v_rev;
end $$;

-- A profile has at most 20 devices. The one not seen for the longest makes room, rather than refusing the
-- new one: a player whose browser is cleared often would otherwise be locked out by devices long gone.
create function sync_limit_devices(p_profile uuid) returns void language sql set search_path = '' as $$
  delete from public.sync_devices where id in (
    select id from public.sync_devices where profile_id = p_profile order by last_seen_at desc, created_at desc offset 20)
$$;

-- Connects a device: its starting point and the games finished before that, in one step
create function sync_add_device(p_profile uuid, p_token text, p_device text, p_start jsonb, p_games jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  s public.sync_sources := jsonb_populate_record(null::public.sync_sources, p_start);
  v_id uuid;
begin
  perform public.sync_save_games(p_profile, s.player_hash, true, p_games);
  update public.sync_profiles set rev = rev + 1 where id = p_profile returning rev into s.rev;
  insert into public.sync_sources (profile_id, player_hash, daily_played, daily_won, daily_wins, daily_streak, daily_best_streak,
    daily_last_day, archive_played, archive_won, archive_wins, guess_seconds, guess_count, rev)
  values (p_profile, s.player_hash, s.daily_played, s.daily_won, s.daily_wins, s.daily_streak, s.daily_best_streak,
    s.daily_last_day, s.archive_played, s.archive_won, s.archive_wins, s.guess_seconds, s.guess_count, s.rev)
  returning id into v_id;
  insert into public.sync_devices (profile_id, source_id, token_hash, name)
  values (p_profile, v_id, public.sync_hash(p_token), p_device) returning id into v_id;
  perform public.sync_limit_devices(p_profile);
  return v_id;
end $$;

-- Erases what was deleted or combined over 30 days ago, a few at a time so that no player has to wait for it
create function sync_erase_expired() returns void language sql set search_path = '' as $$
  delete from public.sync_profiles where id in (
    select id from public.sync_profiles where deleted_at <= now() - interval '30 days'
    order by deleted_at limit 5 for update skip locked)
$$;

-- Whether p_profile may have this code or Google account: 'taken' when it opens another profile, or
-- 'deleted' when that one was deleted. With p_start_over the player leaves that one deleted.
create function sync_check_key(p_key text, p_profile uuid, p_start_over boolean) returns text
language plpgsql set search_path = '' as $$
declare v_other public.sync_profiles := public.sync_find(p_key);
begin
  if v_other.id is null or v_other.id = p_profile then return 'ok'; end if;
  if v_other.deleted_at is null then return 'taken'; end if;
  return case when p_start_over then 'ok' else 'deleted' end;
end $$;

-- Two devices can start with the same Google account at the same moment. Only the first gets it, and all
-- that the second one did is undone, so that no profile is left that nothing opens.
create function sync_save_key(p_key text, p_profile uuid, p_kind text, p_label text) returns void
language plpgsql set search_path = '' as $$
begin
  insert into public.sync_keys as k (key_hash, profile_id, kind, label) values (public.sync_hash(p_key), p_profile, p_kind, p_label)
  on conflict (key_hash) do update set profile_id = excluded.profile_id, label = excluded.label
    where k.profile_id = excluded.profile_id
      or exists (select 1 from public.sync_profiles where id = k.profile_id and deleted_at is not null);
  if not found then raise exception 'Another profile has this code or account by now'; end if;
end $$;

-- ── What the website can call ────────────────────────────────────────────────

-- What a code or Google account opens, to show both sides before anything is combined (plan §9.3)
create function sync_look(p_key text, p_after bigint default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_profile public.sync_profiles := public.sync_find(p_key);
begin
  if v_profile.id is null then return '{"status": "none"}'; end if;
  return public.sync_state(v_profile.id, null, p_after);
end $$;

create function sync_create(p_token text, p_device text, p_kind text, p_key text, p_label text, p_start jsonb, p_games jsonb,
  p_start_over boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_status text := public.sync_check_key(p_key, null, p_start_over);
  v_profile uuid;
  v_device uuid;
begin
  if v_status <> 'ok' then return jsonb_build_object('status', v_status); end if;
  insert into public.sync_profiles default values returning id into v_profile;
  perform public.sync_save_key(p_key, v_profile, p_kind, p_label);
  v_device := public.sync_add_device(v_profile, p_token, p_device, p_start, p_games);
  perform public.sync_erase_expired();
  return public.sync_state(v_profile, v_device, 0);
end $$;

-- Connects a device to the profile that a code or Google account opens. A deleted one only with p_restore.
create function sync_connect(p_token text, p_device text, p_key text, p_start jsonb, p_games jsonb, p_restore boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_profile public.sync_profiles := public.sync_find(p_key);
  v_device uuid;
begin
  if v_profile.id is null then return '{"status": "none"}'; end if;
  if v_profile.deleted_at is not null then
    if not p_restore then return jsonb_build_object('status', 'deleted', 'deleted_at', v_profile.deleted_at); end if;
    update public.sync_profiles set deleted_at = null where id = v_profile.id;
  end if;
  v_device := public.sync_add_device(v_profile.id, p_token, p_device, p_start, p_games);
  perform public.sync_erase_expired();
  return public.sync_state(v_profile.id, v_device, 0);
end $$;

create function sync_fetch(p_token text, p_after bigint default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_device public.sync_devices := public.sync_open(p_token);
begin
  if v_device.id is null then return '{"status": "disconnected"}'; end if;
  update public.sync_devices set last_seen_at = now() where id = v_device.id;
  return public.sync_state(v_device.profile_id, v_device.id, p_after);
end $$;

-- Saves games finished or played on since the device connected, and its guess time. Answers as sync_fetch.
create function sync_send(p_token text, p_games jsonb, p_guess_seconds double precision, p_guess_count int, p_after bigint default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_device public.sync_devices := public.sync_open(p_token);
begin
  if v_device.id is null then return '{"status": "disconnected"}'; end if;
  perform public.sync_save_games(v_device.profile_id, s.player_hash, false, p_games)
  from public.sync_sources s where s.id = v_device.source_id;

  -- A cleared browser starts again from 0, and then the higher one stays
  update public.sync_sources set guess_seconds = p_guess_seconds, guess_count = p_guess_count,
    rev = (select rev + 1 from public.sync_profiles where id = v_device.profile_id)
  where id = v_device.source_id
    and (p_guess_count > guess_count or (p_guess_count = guess_count and p_guess_seconds > guess_seconds));
  if found then update public.sync_profiles set rev = rev + 1 where id = v_device.profile_id; end if;
  return public.sync_fetch(p_token, p_after);
end $$;

-- Changes the chosen part of the code, or with p_key the whole code. The old code then stops working.
create function sync_set_code(p_token text, p_label text, p_key text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_device public.sync_devices := public.sync_open(p_token);
begin
  if v_device.id is null then return '{"status": "disconnected"}'; end if;
  if p_key is null then
    update public.sync_keys set label = p_label where profile_id = v_device.profile_id and kind = 'code';
    return jsonb_build_object('status', case when found then 'ok' else 'none' end);
  end if;
  delete from public.sync_keys where profile_id = v_device.profile_id and kind = 'code';
  perform public.sync_save_key(p_key, v_device.profile_id, 'code', p_label);
  return '{"status": "ok"}';
end $$;

-- Disconnects another device of the same profile, or without p_device this one. What it saved stays.
create function sync_remove_device(p_token text, p_device uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_device public.sync_devices := public.sync_open(p_token);
begin
  if v_device.id is null then return '{"status": "disconnected"}'; end if;
  delete from public.sync_devices where id = coalesce(p_device, v_device.id) and profile_id = v_device.profile_id;
  return '{"status": "ok"}';
end $$;

-- Hides the profile and disconnects its devices. For 30 days sync_connect can bring it back.
create function sync_delete(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_device public.sync_devices := public.sync_open(p_token);
begin
  if v_device.id is null then return '{"status": "disconnected"}'; end if;
  update public.sync_profiles set deleted_at = now() where id = v_device.profile_id;
  delete from public.sync_devices where profile_id = v_device.profile_id;
  perform public.sync_erase_expired();
  return '{"status": "ok"}';
end $$;

-- Lets a Google account open this device's profile as well (S05)
create function sync_add_google(p_token text, p_key text, p_label text, p_start_over boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_device public.sync_devices := public.sync_open(p_token);
  v_status text;
begin
  if v_device.id is null then return '{"status": "disconnected"}'; end if;
  v_status := public.sync_check_key(p_key, v_device.profile_id, p_start_over);
  if v_status = 'ok' then perform public.sync_save_key(p_key, v_device.profile_id, 'google', p_label); end if;
  return jsonb_build_object('status', v_status);
end $$;

-- Combines the profile that p_key opens into the one of this device (S05). All or nothing: if anything is
-- missing at the end, neither profile has changed.
--
-- p_streaks has the streaks both showed until now, as [{"streak", "best", "last_day"}]. They are kept as
-- starting points without games, so that a game of one profile from before today never ends the streak of
-- the other. The website works them out from what it read, so p_rev and p_other_rev must still be right.
create function sync_combine(p_token text, p_key text, p_rev bigint, p_other_rev bigint, p_streaks jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_device public.sync_devices := public.sync_open(p_token);
  v_into uuid := v_device.profile_id;
  v_other public.sync_profiles;
  v_rev bigint;
  v_source uuid;
  s public.sync_sources;
  x public.sync_plays;
begin
  if v_device.id is null then return '{"status": "disconnected"}'; end if;
  v_other := public.sync_find(p_key);
  if v_other.id is null then return '{"status": "none"}'; end if;
  if v_other.id = v_into then return '{"status": "ok"}'; end if;
  v_rev := (select rev from public.sync_profiles where id = v_into);
  if v_rev <> p_rev or v_other.rev <> p_other_rev then return '{"status": "changed"}'; end if;

  for x in select * from public.sync_plays where profile_id = v_other.id order by rev loop
    x.profile_id := v_into;
    x.rev := v_rev + 1;
    if public.sync_save_play(x) then v_rev := v_rev + 1; end if;
  end loop;

  for s in select * from public.sync_sources where profile_id = v_other.id order by rev loop
    v_rev := v_rev + 1;
    insert into public.sync_sources (profile_id, player_hash, connected_at, daily_played, daily_won, daily_wins, daily_streak,
      daily_best_streak, daily_last_day, archive_played, archive_won, archive_wins, guess_seconds, guess_count, rev)
    values (v_into, s.player_hash, s.connected_at, s.daily_played, s.daily_won, s.daily_wins, s.daily_streak,
      s.daily_best_streak, s.daily_last_day, s.archive_played, s.archive_won, s.archive_wins, s.guess_seconds, s.guess_count, v_rev)
    returning id into v_source;
    update public.sync_devices set profile_id = v_into, source_id = v_source where source_id = s.id;
  end loop;

  -- "except", because "not exists" took seconds for a big profile that the database has no statistics on yet
  if (select count(*) from public.sync_sources where profile_id = v_other.id)
       <> (select count(*) from public.sync_sources where profile_id = v_into and rev > p_rev)
     or exists (select player_hash, mode, day from public.sync_plays where profile_id = v_other.id
                except select player_hash, mode, day from public.sync_plays where profile_id = v_into)
     or exists (select player_hash, mode, day, result from public.sync_plays where profile_id = v_other.id and finished
                except select player_hash, mode, day, result from public.sync_plays where profile_id = v_into)
  then
    raise exception 'Not everything was copied';
  end if;

  insert into public.sync_sources (profile_id, player_hash, daily_played, daily_won, daily_wins, daily_streak, daily_best_streak,
    daily_last_day, archive_played, archive_won, archive_wins, guess_seconds, guess_count, rev)
  select v_into, 'combined', 0, 0, '{0,0,0,0,0,0}', streak, best, last_day, 0, 0, '{0,0,0,0,0,0}', 0, 0, v_rev + row_number() over ()
  from jsonb_to_recordset(p_streaks) as streaks (streak int, best int, last_day int);

  update public.sync_profiles set rev = v_rev + jsonb_array_length(p_streaks) where id = v_into;
  update public.sync_keys set profile_id = v_into where profile_id = v_other.id;
  update public.sync_profiles set deleted_at = now(), combined_into = v_into where id = v_other.id;
  perform public.sync_limit_devices(v_into);
  return '{"status": "ok"}';
end $$;

-- ── Access ───────────────────────────────────────────────────────────────────

-- No policies, and no rights for anyone on the tables. The live project gives anon, authenticated and
-- service_role every right on each new table and function, so take everything away first.
alter table sync_profiles enable row level security;
alter table sync_keys enable row level security;
alter table sync_sources enable row level security;
alter table sync_devices enable row level security;
alter table sync_plays enable row level security;
revoke all on sync_profiles, sync_keys, sync_sources, sync_devices, sync_plays from public, anon, authenticated, service_role;
revoke all on function sync_refuse, sync_refuse_while_kept, sync_hash, sync_open, sync_find, sync_state, sync_save_play,
  sync_save_games, sync_limit_devices, sync_add_device, sync_erase_expired, sync_check_key, sync_save_key, sync_look,
  sync_create, sync_connect, sync_fetch, sync_send, sync_set_code, sync_remove_device, sync_delete, sync_add_google, sync_combine
  from public, anon, authenticated, service_role;
grant execute on function sync_look, sync_create, sync_connect, sync_fetch, sync_send, sync_set_code, sync_remove_device,
  sync_delete, sync_add_google, sync_combine to anon;
