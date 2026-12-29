import fs from 'node:fs'
import { describe, it, expect } from 'vitest'
import { checkMigration } from '@/scripts/check-migrations.mjs'

const messages = (sql: string) => checkMigration(sql).map((problem) => problem.message)

const OWN_TABLES = 'create table sync_a (id int primary key); create table sync_b (id int);'

describe('check-migrations', () => {
  it('accepts the Featured Case schema', () => {
    expect(checkMigration(fs.readFileSync('design-reference/featured/featured_schema.sql', 'utf8'))).toEqual([])
  })

  it.each([
    'alter table sync_a enable row level security;',
    'alter table public.sync_a add column note text, drop column id, alter column note set not null;',
    'ALTER TABLE featured_cases ADD COLUMN note text;',
    'insert into conditions (name) values (\'New name\') on conflict (name) do nothing;',
    'insert into sync_a as a (id) values (1) on conflict (id) do update set id = excluded.id;',
    'merge into sync_a a using sync_b b on a.id = b.id when matched then update set id = 1;',
    'create table sync_c (a int references sync_a on delete cascade on update set null);',
    'create policy own on sync_a for update using (true);',
    'create trigger t before update or delete on sync_a for each row execute function sync_f(); create function sync_f() returns trigger language plpgsql as $$ begin return new; end $$;',
    'create function sync_f() returns void language sql as $$ update public.sync_a set id = 1; delete from sync_b $$;',
    'create function sync_f(a int) returns void language sql as $$ select 1 from sync_a for update $$; revoke execute on function sync_f(int) from public;',
    'grant select, insert, update, delete on sync_a, public.sync_b to service_role;',
    'drop table sync_b; truncate sync_a;',
    'create index concurrently idx_results_guess_count on public.game_results (guess_count, won);',
    '-- update conditions set name = 1\n/* drop table /* nested */ puzzles; */ select 1;',
    "comment on table sync_a is 'never delete from puzzles; it''s live';",
  ])('accepts %s', (sql) => {
    expect(messages(`${OWN_TABLES}\n${sql}`)).toEqual([])
  })

  it.each([
    ['UPDATE conditions SET name = trim(name);', 'UPDATE conditions'],
    ['update only public."conditions" c set name = 1;', 'UPDATE conditions'],
    ['with x as (select 1) update puzzles set answer = 1 from x;', 'UPDATE puzzles'],
    ['Delete From game_results where true;', 'DELETE game_results'],
    ['truncate table sync_a, game_results;', 'TRUNCATE game_results'],
    ['alter table if exists only puzzles add column x int;', 'ALTER TABLE puzzles'],
    ['alter table auth.users disable row level security;', 'ALTER TABLE auth.users'],
    ['ALTER VIEW game_stats_overall RENAME TO x;', 'ALTER VIEW game_stats_overall'],
    ['alter policy p on game_results using (true);', 'ALTER POLICY on game_results'],
    ['drop table sync_a, puzzle_schedule cascade;', 'DROP TABLE puzzle_schedule'],
    ['drop view if exists game_stats_by_puzzle;', 'DROP VIEW game_stats_by_puzzle'],
    ['drop table featured_cases;', 'DROP TABLE featured_cases'],
    ['drop policy if exists p on puzzles;', 'DROP POLICY on puzzles'],
    ['create or replace view game_stats_overall as select 1;', 'CREATE OR REPLACE game_stats_overall'],
    ['create table if not exists puzzles (id int); alter table puzzles add x int;', 'ALTER TABLE puzzles'],
    ['create trigger t after insert on game_results for each row execute function f();', 'CREATE TRIGGER on game_results'],
    ['create policy p on game_results for delete using (true);', 'CREATE POLICY on game_results'],
    ['create rule r as on insert to game_results do instead nothing;', 'CREATE RULE on game_results'],
    ['create index concurrently on game_results (player_hash);', 'CREATE INDEX on game_results'],
    ['create index idx_other on game_results (guess_count);', 'CREATE INDEX on game_results'],
    ['create index idx_results_guess_count on puzzles (answer);', 'CREATE INDEX on puzzles'],
    ['create unique index idx_results_guess_count on game_results (guess_count);', 'CREATE INDEX on game_results'],
    ['create table sync_c (p uuid references puzzles);', 'A foreign key to puzzles'],
    ['alter table sync_a add foreign key (id) references puzzles;', 'A foreign key to puzzles'],
    ['insert into game_results (won) values (true);', 'INSERT INTO game_results'],
    ["insert into conditions (name) values ('x') on conflict (name) do update set name = 'y';", 'UPDATE on conditions'],
    ['merge into conditions c using sync_a a on true when matched then delete;', 'MERGE INTO conditions'],
    ['revoke select on game_results from anon;', 'REVOKE game_results'],
    ['create function sync_f() returns void language sql as $body$ delete from public.puzzles $body$;', 'DELETE puzzles'],
    ["create function sync_f() returns void language sql as 'update puzzles set answer = ''x''';", 'UPDATE puzzles'],
    ['do $$ begin if true then update puzzle_schedule set day_number = 1; end if; end $$;', 'UPDATE puzzle_schedule'],
  ])('rejects %s', (sql, start) => {
    expect(messages(`${OWN_TABLES}\n${sql}`)).toContainEqual(expect.stringMatching(new RegExp(`^${start.replaceAll('.', '\\.')}, which this file`)))
  })

  it.each([
    'alter default privileges in schema public revoke all on tables from anon;',
    'grant all on all tables in schema public to anon;',
    "do $$ begin execute 'drop table ' || 'puzzles'; end $$;",
    'do $$ begin grant all on game_results to anon; end $$;',
    'alter system set wal_level = minimal;',
    'delete;',
  ])('rejects what it can’t follow: %s', (sql) => {
    expect(messages(sql)).not.toEqual([])
  })

  it('reports the line, also inside a function body', () => {
    const sql = 'create function f() returns void\nlanguage sql as $$\n  select 1;\n  update conditions set name = 1\n$$;'
    expect(checkMigration(sql)).toEqual([{ line: 4, message: 'UPDATE conditions, which this file doesn’t create' }])
  })
})
