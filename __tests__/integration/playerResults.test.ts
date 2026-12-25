import fs from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, expect, it } from 'vitest'

/** The migration in a real Postgres: what the site's public key gets from player_results(). */
const db = new PGlite()
afterAll(() => db.close())

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create table game_results (id serial primary key, puzzle_number int not null, won boolean not null, guess_count int not null,
      player_hash text, guesses text[] default '{}', played_at timestamptz not null);
    alter table game_results enable row level security;
    grant select, insert on game_results to anon;
    insert into game_results (puzzle_number, won, guess_count, player_hash, guesses, played_at)
      select n, n % 2 = 0, 1 + n % 5, 'player-a', array['x'], timestamptz '2026-01-01' + (1300 - n) * interval '1 hour' from generate_series(1, 1200) n;
    insert into game_results (puzzle_number, won, guess_count, player_hash, played_at)
      values (1, true, 1, 'player-b', now()), (2, true, 1, null, now());
  `)
  await db.exec(fs.readFileSync('supabase/migrations/20261226000000_player_results.sql', 'utf8'))
  await db.exec('set role anon')
})

const read = async (hash: string | null) => (await db.query<{ games: Record<string, unknown>[] }>('select player_results($1) as games', [hash])).rows[0].games

it('returns every game of one player, oldest first', async () => {
  const games = await read('player-a')
  expect(games).toHaveLength(1200)
  expect(games.map((game) => game.puzzle_number)).toEqual(Array.from({ length: 1200 }, (_, i) => 1200 - i))
  expect(games[0]).toMatchObject({ puzzle_number: 1200, won: true, guess_count: 1, guesses: ['x'] })
  expect(games[0]).not.toHaveProperty('player_hash')
})

it('returns nothing for an unknown player, or without one', async () => {
  expect(await read('nobody')).toEqual([])
  expect(await read(null)).toEqual([])
})

it('works when the public key can’t read the table', async () => {
  expect((await db.query('select * from game_results')).rows).toEqual([])
  expect(await read('player-b')).toHaveLength(1)
})
