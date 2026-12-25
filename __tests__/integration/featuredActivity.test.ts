import fs from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, expect, it } from 'vitest'

/** Kishan's private views of the Featured Case results, in a real Postgres with both real migrations. */
const db = new PGlite()
afterAll(() => db.close())

const migrate = (file: string) => db.exec(fs.readFileSync(`supabase/migrations/${file}`, 'utf8'))
const rows = async (sql: string) => (await db.query(sql)).rows

beforeAll(async () => {
  await db.exec(`
    set time zone 'UTC';
    create role anon; create role authenticated; create role service_role bypassrls;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  `)
  await migrate('20261223230000_featured_case_tables.sql')
  await migrate('20261226010000_featured_activity.sql')
})

it('shows zeros before the first game', async () => {
  expect(await rows('select * from featured_stats_overall')).toEqual([
    { total_games: 0, total_wins: 0, win_rate: null, avg_guesses: null, unique_players: 0 },
  ])
  expect(await rows('select * from featured_daily_activity')).toEqual([])
})

it('counts games, wins and players, by Eastern day', async () => {
  // The foreign key is off, because the cases themselves don't matter here.
  await db.exec(`
    set session_replication_role = replica;
    insert into featured_results (case_id, case_number, won, guess_count, stages_unlocked, guesses, player_hash, played_live, played_at)
    select gen_random_uuid(), n, won, guesses, 0, '{}', player, true, at::timestamptz from (values
      (1, true,  2, 'a',  '2027-01-04 04:59:59Z'), -- still Sunday in New York
      (1, false, 6, 'b',  '2027-01-03 05:00:00Z'), -- midnight there: the first second of the case
      (1, true,  5, null, '2027-01-03 12:00:00Z'), -- a browser without an ID
      (2, true,  1, 'a',  '2027-01-10 15:00:00Z'),
      (1, false, 6, 'a',  '2027-01-10 16:00:00Z')
    ) games(n, won, guesses, player, at);
    set session_replication_role = origin;
  `)
  expect(await rows('select * from featured_stats_overall')).toEqual([
    { total_games: 5, total_wins: 3, win_rate: '60.0', avg_guesses: '2.67', unique_players: 2 },
  ])
  expect(await rows('select date::text, games_played, unique_players, win_rate from featured_daily_activity')).toEqual([
    { date: '2027-01-10', games_played: 2, unique_players: 1, win_rate: '50.0' },
    { date: '2027-01-03', games_played: 3, unique_players: 2, win_rate: '66.7' },
  ])
})

it.each(['anon', 'authenticated', 'service_role'])('can’t be read by %s', async (role) => {
  await db.exec(`set role ${role}`)
  try {
    for (const view of ['featured_stats_overall', 'featured_daily_activity']) {
      await expect(db.query(`select * from ${view}`)).rejects.toThrow(`permission denied for view ${view}`)
    }
  } finally {
    await db.exec('reset role')
  }
})
