-- Create-only: two views for Kishan to look at in Supabase. They only read featured_results.
-- No existing table, view, function, access rule or row is touched.

-- Like game_stats_overall. A player is a browser, so someone with two devices counts twice.
create view featured_stats_overall with (security_invoker = true) as
  select count(*) as total_games,
         count(*) filter (where won) as total_wins,
         round(100.0 * count(*) filter (where won) / nullif(count(*), 0), 1) as win_rate,
         round(avg(guess_count) filter (where won), 2) as avg_guesses,
         count(distinct player_hash) as unique_players
  from featured_results;

-- Like daily_activity, but with Eastern dates, because cases come out at midnight Eastern.
-- daily_activity has UTC dates, so its day starts four or five hours earlier.
create view featured_daily_activity with (security_invoker = true) as
  select (played_at at time zone 'America/New_York')::date as date,
         count(*) as games_played,
         count(distinct player_hash) as unique_players,
         round(100.0 * count(*) filter (where won) / count(*), 1) as win_rate
  from featured_results
  group by 1
  order by 1 desc;

comment on view featured_stats_overall is 'Private: the site''s keys can''t read it.';
comment on view featured_daily_activity is 'Private: the site''s keys can''t read it. Dates are Eastern.';

-- New views start readable by everyone on this project.
revoke all on featured_stats_overall, featured_daily_activity from public, anon, authenticated, service_role;
