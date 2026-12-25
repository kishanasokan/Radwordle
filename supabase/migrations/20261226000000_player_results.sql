-- Create-only: one function that reads the games of one player.
-- No existing table, view, function, access rule or row is touched.

-- One value and not a list of rows, because the API returns at most 1,000 rows. Oldest first.
create function player_results(p_hash text) returns json
language sql stable security definer set search_path = '' as $$
  select coalesce(json_agg(r order by r.played_at, r.id), '[]')
  from (
    select id, puzzle_number, won, guess_count, guesses, played_at
    from public.game_results
    where player_hash = p_hash
  ) r
$$;

revoke all on function player_results(text) from public, anon, authenticated, service_role;
grant execute on function player_results(text) to anon, authenticated;
