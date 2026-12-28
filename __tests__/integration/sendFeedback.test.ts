import fs from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'

/** The migration in a real Postgres: when send_feedback() saves a message, and when it stops. */
const db = new PGlite()
afterAll(() => db.close())

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create table feedback (id uuid primary key default gen_random_uuid(), category text not null, message text not null,
      page_context text, fingerprint text, created_at timestamptz default now());
    alter table feedback enable row level security;
  `)
  await db.exec(fs.readFileSync('supabase/migrations/20261228030000_send_feedback.sql', 'utf8'))
})
beforeEach(() => db.exec('reset role; truncate feedback; set role anon'))

const MESSAGE = 'A message that is long enough'
const send = async (visitor: string | null, { category = 'bug' as string | null, message = MESSAGE as string | null, page = null as string | null } = {}) =>
  (await db.query<{ outcome: string }>('select send_feedback($1, $2, $3, $4) as outcome', [category, message, page, visitor])).rows[0].outcome
const saved = async () => {
  await db.exec('reset role')
  const { rows } = await db.query<Record<string, unknown>>('select category, message, page_context, fingerprint from feedback')
  await db.exec('set role anon')
  return rows
}

it('saves the message', async () => {
  expect(await send('a', { page: 'about' })).toBe('saved')
  expect(await saved()).toEqual([{ category: 'bug', message: MESSAGE, page_context: 'about', fingerprint: 'a' }])
})

it('stops one visitor after 5 in 24 hours, and nobody else', async () => {
  for (let i = 0; i < 5; i++) expect(await send('a')).toBe('saved')
  expect(await send('a')).toBe('limit')
  expect(await send('b')).toBe('saved')
  expect(await saved()).toHaveLength(6)

  await db.exec(`reset role; update feedback set created_at = now() - interval '25 hours'; set role anon`)
  expect(await send('a')).toBe('saved')
})

it('stops everyone after 100 in 24 hours', async () => {
  await db.exec(`reset role; insert into feedback (category, message, fingerprint) select 'bug', 'x', 'v' || n from generate_series(1, 99) n; set role anon`)
  expect(await send('a')).toBe('saved')
  expect(await send('b')).toBe('limit')
})

it('refuses what the form can’t send', async () => {
  await expect(send('a', { category: 'spam' })).rejects.toThrow('invalid feedback')
  await expect(send('a', { category: null })).rejects.toThrow('invalid feedback')
  await expect(send('a', { message: 'short' })).rejects.toThrow('invalid feedback')
  await expect(send('a', { message: 'a'.repeat(1001) })).rejects.toThrow('invalid feedback')
  await expect(send('a', { message: null })).rejects.toThrow('invalid feedback')
  await expect(send('a', { page: 'a'.repeat(101) })).rejects.toThrow('invalid feedback')
  await expect(send(null)).rejects.toThrow('invalid feedback')
  expect(await saved()).toEqual([])
})
