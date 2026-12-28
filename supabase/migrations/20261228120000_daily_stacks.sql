-- Create-only: one empty table, for the scans that players scroll through on the daily puzzle.
-- No existing table, view, function, access rule or row is touched.

create table daily_stacks (
  puzzle_number int primary key,           -- puzzles.puzzle_number. No foreign key, so puzzles stays untouched
  stack jsonb not null check (jsonb_typeof(stack) = 'object')  -- lib/dailyStack.ts describes it
);

-- A scan can be read from the day its puzzle is the daily, never before.
alter table daily_stacks enable row level security;
create policy read_released on daily_stacks for select to anon, authenticated using (
  exists (
    select 1
    from public.puzzle_schedule s
    join public.puzzles p on p.id = s.puzzle_id
    where p.puzzle_number = daily_stacks.puzzle_number and s.day_number <= public.featured_today()
  )
);

-- The live project gives anon, authenticated and service_role every right on each new table, so take
-- everything away first, then write out every grant.
revoke all on daily_stacks from anon, authenticated, service_role;
grant select on daily_stacks to anon, authenticated;
grant select, insert, update, delete on daily_stacks to service_role;
