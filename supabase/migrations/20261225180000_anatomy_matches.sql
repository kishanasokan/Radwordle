-- Create-only: one table and its functions, all named anatomy_match*, and empty (ANATOMY_PLAN.md §8).
-- No existing table, view, function, access rule or row is touched. It goes after 20261225120000_anatomy_tables.sql,
-- whose anatomy_is_site it calls.
--
-- A match is one row, which every function locks. So everything in a match happens in turn, and a structure
-- can only have one winner. Nothing runs by itself: each call first catches up with the clock.

create table anatomy_matches (
  code text primary key check (code ~ '^[2-9A-HJ-NP-Z]{6}$'),  -- without 0, 1, I and O
  address_hash text not null check (address_hash ~ '^[0-9a-f]{64}$'),  -- only to limit how many are made
  players text[] not null check (cardinality(players) between 1 and 2),  -- a hash of each player's key, the host first
  seen_at timestamptz[] not null,
  names text[] not null,  -- what each player wants to be called, or empty. Only the other player sees it
  is_ready boolean[] not null default '{false,false}',
  game text not null check (game in ('battle', 'blitz')),
  seconds int not null check (case game when 'battle' then seconds in (5, 7, 10) else seconds in (60, 90, 120, 180) end),
  marks text[] not null check (array_position(marks, null) is null),
  filters text not null check (filters ~ '^[a-z]{2,6}\.[a-z]{2,3}\.[012]$'),  -- body system, scan type and difficulty, only to show
  library text not null check (library ~ '^[0-9a-f]{12}$'),
  created_at timestamptz not null default now(),
  -- When the structure that is on now, or Blitz, began or will begin. Null until both are ready
  round_at timestamptz,
  is_longer boolean not null default false,  -- someone was still typing when the time was up
  -- Battle: the best right answer so far to the structure that is on
  claim_by int check (claim_by in (1, 2)),
  claim_ms int,
  claim_at timestamptz,
  winners int[] not null default '{}',     -- for each structure that is over: 1, 2, or 0 for nobody
  scores int[] not null default '{0,0}',   -- Blitz: how many each player has right
  misses int[] not null default '{0,0}',   -- wrong answers, which each take a point away
  is_done boolean[] not null default '{false,false}',
  next_code text,  -- the match of whoever pressed Play again first
  check (cardinality(seen_at) = cardinality(players) and cardinality(names) = cardinality(players)),
  check (array_position(names, null) is null and length(names[1]) <= 16 and (cardinality(names) = 1 or length(names[2]) <= 16)),
  check (case game when 'battle' then cardinality(marks) in (5, 10, 15, 20) else cardinality(marks) between 1 and 180 end)
);
create index anatomy_matches_created on anatomy_matches (created_at);
create index anatomy_matches_address on anatomy_matches (address_hash, created_at);

-- The off switch. Without it no match can be made or joined, and those that are on come to their end.
create function anatomy_friends_on() returns boolean language sql stable set search_path = '' as $$
  select coalesce((select friends_on from public.anatomy_library), false)
$$;

-- Catches up with the clock: gives the point once the other player had a third of a second to be faster, and
-- ends a structure when its time is over.
create function anatomy_match_catch_up(m anatomy_matches) returns anatomy_matches language plpgsql set search_path = '' as $$
declare
  v_over timestamptz;
begin
  while m.game = 'battle' and m.round_at is not null and cardinality(m.winners) < cardinality(m.marks) loop
    if m.claim_by is not null then
      v_over := m.claim_at + interval '333 milliseconds';
    else
      -- An answer from the last moment can still be on its way
      v_over := m.round_at + make_interval(secs => m.seconds + case when m.is_longer then 3 else 0 end) + interval '700 milliseconds';
    end if;
    exit when now() < v_over;
    m.winners := m.winners || coalesce(m.claim_by, 0);
    m.round_at := v_over + interval '2 seconds';
    m.claim_by := null;
    m.claim_ms := null;
    m.claim_at := null;
    m.is_longer := false;
  end loop;
  return m;
end $$;

create function anatomy_match_state(m anatomy_matches, p_me int) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'status', 'ok', 'code', m.code, 'game', m.game, 'seconds', m.seconds, 'marks', m.marks, 'filters', m.filters, 'library', m.library, 'me', p_me,
    'players', cardinality(m.players), 'names', m.names, 'is_ready', m.is_ready,
    'friend_left', cardinality(m.players) = 2 and m.seen_at[3 - p_me] < now() - interval '15 seconds',
    'starts_in', extract(epoch from m.round_at - now()) * 1000,
    'is_longer', m.is_longer,
    'winners', m.winners, 'scores', m.scores, 'misses', m.misses, 'is_done', m.is_done, 'next', m.next_code,
    'is_over', case m.game when 'battle' then cardinality(m.winners) = cardinality(m.marks)
               else coalesce(m.is_done = '{true,true}' or m.round_at + make_interval(secs => m.seconds + 10) < now(), false) end)
$$;

-- ── What the website can call, with the key that only its server has ─────────

-- p_after is the match that this player wants to play again. Whoever is second joins the match of the first.
create function anatomy_match_create(p_site_key text, p_player text, p_address text, p_game text, p_seconds int, p_marks text[], p_filters text, p_library text, p_after text default null, p_name text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c_letters constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  m public.anatomy_matches;
  v_next text;
  v_bytes bytea;
begin
  if public.anatomy_is_site(p_site_key) is not true then raise exception 'Only the site can do this' using errcode = '42501'; end if;
  -- Locked first, so that two who press at the same time end up in one match
  select next_code into v_next from public.anatomy_matches where code = p_after and p_player = any(players) for update;
  if v_next is not null then return public.anatomy_match_join(p_site_key, v_next, p_player, p_name); end if;
  if not public.anatomy_friends_on() then return '{"status": "off"}'; end if;
  delete from public.anatomy_matches where code in (
    select code from public.anatomy_matches where created_at < now() - interval '1 day' limit 50 for update skip locked);
  if (select count(*) from public.anatomy_matches where address_hash = p_address and created_at > now() - interval '10 minutes') >= 100 then
    return '{"status": "full"}';
  end if;
  for attempt in 1..20 loop
    v_bytes := uuid_send(gen_random_uuid());
    insert into public.anatomy_matches (code, address_hash, players, seen_at, names, game, seconds, marks, filters, library)
    values ((select string_agg(substr(c_letters, get_byte(v_bytes, i) % 32 + 1, 1), '') from generate_series(0, 5) i),
      p_address, array[p_player], array[now()], array[p_name], p_game, p_seconds, p_marks, p_filters, p_library)
    on conflict (code) do nothing returning * into m;
    if found then
      update public.anatomy_matches set next_code = m.code where code = p_after and p_player = any(players);
      return public.anatomy_match_state(m, 1);
    end if;
  end loop;
  raise exception 'No free code';
end $$;

-- 'none' when there is no such match, 'full' when two others are in it, and 'off' when friend matches are off. Joining again does nothing.
create function anatomy_match_join(p_site_key text, p_code text, p_player text, p_name text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.anatomy_matches;
begin
  if public.anatomy_is_site(p_site_key) is not true then raise exception 'Only the site can do this' using errcode = '42501'; end if;
  select * into m from public.anatomy_matches where code = p_code and created_at > now() - interval '1 day' for update;
  if not found then return '{"status": "none"}'; end if;
  if array_position(m.players, p_player) is null then
    if cardinality(m.players) = 2 then return '{"status": "full"}'; end if;
    if not public.anatomy_friends_on() then return '{"status": "off"}'; end if;
    update public.anatomy_matches set players = players || p_player, seen_at = seen_at || now(), names = names || p_name where code = p_code returning * into m;
  end if;
  return public.anatomy_match_state(m, array_position(m.players, p_player));
end $$;

-- One player's turn to say something, or only to ask how it stands. p_action is
--   ready:  this player is ready, or with a score of 0 not anymore. It begins 4 seconds after both are, once both are there
--   name:   what this player wants to be called
--   claim:  a right answer to p_mark, which is structure p_round, p_ms after its picture appeared on that device
--   typing: the time is nearly up and this player is still typing
--   miss:   Battle, how many wrong answers this player has given so far. All of them, so that saying it twice changes nothing
--   score:  Blitz, how many were right and how many wrong so far
--   done:   Blitz, the same at the end
create function anatomy_match_turn(p_site_key text, p_code text, p_player text, p_action text default null, p_round int default null, p_ms int default null, p_mark text default null, p_score int default null, p_misses int default null, p_name text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  m public.anatomy_matches;
  v_before public.anatomy_matches;
  v_me int;
  v_passed int;
  v_ms int;
  v_time int;
begin
  if public.anatomy_is_site(p_site_key) is not true then raise exception 'Only the site can do this' using errcode = '42501'; end if;
  select * into m from public.anatomy_matches where code = p_code and created_at > now() - interval '1 day' for update;
  v_me := array_position(m.players, p_player);
  if v_me is null then return '{"status": "none"}'; end if;
  v_before := m;
  m := public.anatomy_match_catch_up(m);
  v_passed := extract(epoch from now() - m.round_at) * 1000;

  if p_action = 'ready' and m.round_at is null then
    m.is_ready[v_me] := p_score is distinct from 0;
  elsif p_action = 'name' then
    m.names[v_me] := p_name;
  elsif p_action = 'miss' and m.game = 'battle' and m.round_at is not null and cardinality(m.winners) < cardinality(m.marks) then
    m.misses[v_me] := greatest(m.misses[v_me], least(p_misses, 999));
  elsif p_action = 'claim' and m.game = 'battle' and v_passed > 0 and p_round = cardinality(m.winners) + 1 and p_mark = m.marks[p_round] then
    -- The player's own time counts, but a slow connection explains at most half a second
    v_ms := greatest(p_ms, v_passed - 500);
    v_time := (m.seconds + case when m.is_longer then 3 else 0 end) * 1000;
    -- Nobody reads a scan and types a name in under half a second, or answers later than it is now
    if p_ms >= 500 and p_ms <= v_passed + 250 and v_ms <= v_time and (m.claim_by is null or v_ms < m.claim_ms) then
      m.claim_at := coalesce(m.claim_at, now());
      m.claim_by := v_me;
      m.claim_ms := v_ms;
    end if;
  elsif p_action = 'typing' and m.game = 'battle' and p_round = cardinality(m.winners) + 1 and v_passed between 0 and m.seconds * 1000 + 700 then
    m.is_longer := true;
  elsif p_action in ('score', 'done') and m.game = 'blitz' and v_passed between 0 and (m.seconds + 10) * 1000 and not m.is_done[v_me] then
    -- A late message, which knows of fewer answers, changes nothing. And a few are answered in a second at most
    if p_score >= 0 and p_misses >= 0 and p_score + p_misses >= m.scores[v_me] + m.misses[v_me] and p_score + p_misses <= cardinality(m.marks) then
      m.scores[v_me] := least(p_score, v_passed / 300);
      m.misses[v_me] := p_misses;
    end if;
    m.is_done[v_me] := p_action = 'done';
  end if;

  -- Also when a player who was ready before comes back
  if m.round_at is null and cardinality(m.players) = 2 and m.is_ready = '{true,true}' and m.seen_at[3 - v_me] >= now() - interval '15 seconds' then
    m.round_at := now() + interval '4 seconds';
  end if;

  -- Most turns only ask, every second or two, and change nothing. Then the row is written every 5 seconds at most,
  -- which is enough to know who is still there
  if m is distinct from v_before or m.seen_at[v_me] <= now() - interval '5 seconds' then
    m.seen_at[v_me] := now();
    update public.anatomy_matches set seen_at = m.seen_at, names = m.names, is_ready = m.is_ready, round_at = m.round_at, is_longer = m.is_longer, claim_by = m.claim_by, claim_ms = m.claim_ms,
      claim_at = m.claim_at, winners = m.winners, scores = m.scores, misses = m.misses, is_done = m.is_done where code = p_code;
  end if;
  return public.anatomy_match_state(m, v_me);
end $$;

-- ── Access ───────────────────────────────────────────────────────────────────

alter table anatomy_matches enable row level security;
revoke all on anatomy_matches from public, anon, authenticated, service_role;
revoke all on function anatomy_friends_on, anatomy_match_catch_up, anatomy_match_state, anatomy_match_create, anatomy_match_join, anatomy_match_turn
  from public, anon, authenticated, service_role;
grant execute on function anatomy_match_create, anatomy_match_join, anatomy_match_turn to anon;
