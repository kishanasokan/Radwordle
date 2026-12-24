-- Create-only: one empty table and one function, for the organ systems in the archive (plan §10.2).
-- No existing table, view, function, access rule or row is touched.

create table puzzle_systems (
  puzzle_number int not null,              -- puzzles.puzzle_number. No foreign key, so puzzles stays untouched
  system text not null check (system in
    ('Chest','Cardiovascular','Neuro','Head and neck','GI','GU','OB/GYN','Breast','MSK','Endocrine')),
  primary key (puzzle_number, system)
);

-- No policies: the table also covers puzzles that haven't been the daily yet, so players never read it.
alter table puzzle_systems enable row level security;

-- One row per past day and system. Today and later days are left out, because a system is a hint.
create function archive_systems()
returns table (day_number int, puzzle_number int, system text)
language sql stable security definer set search_path = '' as $$
  select s.day_number, p.puzzle_number, o.system
  from public.puzzle_schedule s
  join public.puzzles p on p.id = s.puzzle_id
  join public.puzzle_systems o on o.puzzle_number = p.puzzle_number
  where s.day_number >= 0 and s.day_number < public.featured_today()
  order by s.day_number, o.system
$$;

-- The live project gives anon, authenticated and service_role every right on each new table, so take
-- everything away first, then write out every grant.
revoke all on puzzle_systems from anon, authenticated, service_role;
grant select, insert, delete on puzzle_systems to service_role;
revoke all on function archive_systems() from public, anon, authenticated, service_role;
grant execute on function archive_systems() to anon, authenticated;
