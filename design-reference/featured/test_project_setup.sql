-- Test project only. Run once in the SQL editor of a NEW, EMPTY Supabase project.
-- Never run this on the live database. It stops if the daily tables already exist.
-- It rebuilds the structure of the daily tables from the site's code and CSV exports, adds two
-- invented daily puzzles, and holds no player data.
do $$ begin
  if to_regclass('public.game_results') is not null or to_regclass('public.puzzles') is not null then
    raise exception 'The daily tables already exist here. This file is only for a new, empty test project.';
  end if;
end $$;

create table conditions (
  id uuid primary key default gen_random_uuid(),
  name text unique not null,
  created_at timestamptz default now()
);
create table puzzles (
  id uuid primary key default gen_random_uuid(),
  puzzle_number int unique not null,
  image_url text, answer text not null, difficulty text, is_active boolean default true,
  created_at timestamptz default now(), status text default 'active', last_shown_day int default -1,
  hint_1 text, hint_2 text, hint_3 text, hint_4 text, learn_link text, citation text,
  annotated_image_url text, condition_description text, repeat_of int, description_sources text,
  case_link text, case_note text, comments text
);
create table puzzle_schedule (
  id uuid primary key default gen_random_uuid(),
  day_number int unique not null,
  puzzle_id uuid references puzzles,
  is_manual boolean default false,
  created_at timestamptz default now()
);
create table game_results (
  id uuid primary key default gen_random_uuid(),
  puzzle_number int, won boolean, guess_count int, hints_used int, time_to_complete_seconds int,
  player_hash text, guesses text[], is_first_solver boolean default false,
  played_at timestamptz default now()
);

create view game_stats_overall as
  select count(*) total_games, count(*) filter (where won) total_wins,
         round(100.0 * count(*) filter (where won) / nullif(count(*), 0), 1) win_rate,
         round(avg(guess_count) filter (where won), 2) avg_guesses,
         count(distinct player_hash) unique_players
  from game_results;
create view game_stats_by_puzzle as
  select puzzle_number, count(*) times_played, count(*) filter (where won) wins,
         round(100.0 * count(*) filter (where won) / nullif(count(*), 0), 1) win_rate,
         round(avg(guess_count) filter (where won), 2) avg_guesses
  from game_results group by puzzle_number;
create view game_stats_guess_distribution as
  select guess_count, count(*) total_games, count(*) filter (where won) wins,
         round(100.0 * count(*) filter (where won) / nullif(count(*), 0), 1) win_percentage
  from game_results group by guess_count;
create view game_stats_guess_distribution_by_puzzle as
  select puzzle_number, guess_count, count(*) total_games, count(*) filter (where won) wins
  from game_results group by puzzle_number, guess_count;

insert into puzzles (puzzle_number, image_url, answer, difficulty, hint_1, hint_2, hint_3, hint_4, citation) values
  (1, '/placeholder-xray.png', 'Test diagnosis one', 'Easy', 'Test hint 1', 'Test hint 2', 'Test hint 3', 'Test hint 4', 'Test image'),
  (2, '/placeholder-ct.png', 'Test diagnosis two', 'Easy', 'Test hint 1', 'Test hint 2', 'Test hint 3', 'Test hint 4', 'Test image');
insert into conditions (name) values ('Test diagnosis one'), ('Test diagnosis two');

-- The test site reads and writes these tables with the public key.
grant select on conditions, puzzles, puzzle_schedule, game_results, game_stats_overall, game_stats_by_puzzle,
  game_stats_guess_distribution, game_stats_guess_distribution_by_puzzle to anon, authenticated;
grant insert on game_results, puzzle_schedule to anon, authenticated;
grant update on puzzles to anon, authenticated;
grant all on conditions, puzzles, puzzle_schedule, game_results to service_role;

-- Next: Table Editor > conditions > Insert > Import data from CSV, using an export of the live
-- conditions table. Then run the featured migration from supabase/migrations/.
