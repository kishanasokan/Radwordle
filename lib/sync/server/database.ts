import { supabase } from '@/lib/supabase';
import type { SavedGame, SavedProgress } from '../saved';
import type { GameRow, StartRow } from './read';

/**
 * The only way to the sync tables: the database functions of supabase/migrations/…_progress_sync.sql.
 * They are called with the site's public key, and take keys made by keys.ts.
 */

/** The answer of a function that doesn't give the progress itself. */
type Status = 'ok' | 'none' | 'taken' | 'deleted' | 'disconnected' | 'changed' | 'last';

/** This device isn't connected, or no longer: it was removed, or the profile was deleted. */
export class NotConnected extends Error {}

async function call(name: string, args: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(`sync_${name}`, args);
  // Not error.details: that can hold the whole row
  if (error) throw new Error(`sync_${name} failed: ${error.code} ${error.message}`);
  if (data.status === 'disconnected') throw new NotConnected();
  return data as { status: Status };
}

const time = (value: string) => Date.parse(value);
const optionalTime = (value: string | null) => (value === null ? null : time(value));
const toWins = (row: number[]) => Object.fromEntries(row.flatMap((wins, i) => (wins > 0 ? [[i + 1, wins]] : [])));

interface StateRow {
  rev: number;
  more: boolean;
  created_at: string;
  deleted_at: string | null;
  accounts: { id: string; hint: string }[];
  devices: { id: string; name: string; created_at: string; last_seen_at: string; is_this: boolean }[];
  sources: (StartRow & { id: string; connected_at: string })[];
  plays: (GameRow & { player_hash: string; before_start: boolean })[];
}

function toProgress(answer: { status: Status }): SavedProgress {
  const state = answer as unknown as StateRow;
  return {
    rev: state.rev,
    more: state.more,
    createdAt: time(state.created_at),
    deletedAt: optionalTime(state.deleted_at),
    accounts: state.accounts,
    devices: state.devices.map((device) => ({
      id: device.id,
      name: device.name,
      createdAt: time(device.created_at),
      lastSeenAt: time(device.last_seen_at),
      isThis: device.is_this,
    })),
    startingPoints: state.sources.map((source) => ({
      id: source.id,
      playerHash: source.player_hash,
      connectedAt: time(source.connected_at),
      daily: {
        gamesPlayed: source.daily_played,
        gamesWon: source.daily_won,
        currentStreak: source.daily_streak,
        maxStreak: source.daily_best_streak,
        guessDistribution: toWins(source.daily_wins),
        ...(source.daily_last_day !== null && { lastPlayedDay: source.daily_last_day }),
      },
      archive: { gamesPlayed: source.archive_played, gamesWon: source.archive_won, guessDistribution: toWins(source.archive_wins) },
      guessTime: { seconds: source.guess_seconds, guesses: source.guess_count },
    })),
    games: state.plays.map((play) => {
      const { mode, day, release_day, started_day } = play;
      return {
        playerHash: play.player_hash,
        beforeStart: play.before_start,
        finished: play.finished,
        won: play.won,
        guessCount: play.guess_count,
        guesses: play.guesses,
        results: play.results,
        hintsShown: play.hints_shown,
        seconds: play.seconds,
        finishedAt: optionalTime(play.finished_at),
        ...(mode === 'featured' ? { mode, caseNumber: day, releaseDay: release_day, startedDay: started_day } : { mode, day }),
      } as SavedGame;
    }),
  };
}

interface NewDevice {
  token: string;
  name: string;
  start: StartRow;
  games: GameRow[];
}
const deviceArgs = ({ token, name, start, games }: NewDevice) => ({ p_token: token, p_device: name, p_start: start, p_games: games });

/** What a Google account opens, one page at a time, or null when that is nothing. */
export async function look(key: string, after = 0): Promise<SavedProgress | null> {
  const answer = await call('look', { p_key: key, p_after: after });
  return answer.status === 'none' ? null : toProgress(answer);
}

/** A Google account, as readGoogleAccount() in google.ts gives it. */
export interface GoogleAccount {
  key: string;
  /** 'k•••@gmail.com' */
  hint: string;
}

/** 'taken' or 'deleted' when the account already opens another profile. With `startOver` a deleted one is left behind. */
export async function create(device: NewDevice, { key, hint }: GoogleAccount, startOver: boolean): Promise<SavedProgress | 'taken' | 'deleted'> {
  const answer = await call('create', { ...deviceArgs(device), p_key: key, p_hint: hint, p_start_over: startOver });
  return answer.status === 'ok' ? toProgress(answer) : (answer.status as 'taken' | 'deleted');
}

/** Null when the account opens nothing, and 'deleted' when the player has to say first that they want it back. */
export async function connect(device: NewDevice, key: string, restore: boolean): Promise<SavedProgress | 'deleted' | null> {
  const answer = await call('connect', { ...deviceArgs(device), p_key: key, p_restore: restore });
  if (answer.status === 'none') return null;
  return answer.status === 'deleted' ? 'deleted' : toProgress(answer);
}

export const fetchProgress = async (token: string, after = 0) => toProgress(await call('fetch', { p_token: token, p_after: after }));

export const send = async (token: string, games: GameRow[], time: { guess_seconds: number; guess_count: number }, after: number) =>
  toProgress(await call('send', { p_token: token, p_games: games, p_guess_seconds: time.guess_seconds, p_guess_count: time.guess_count, p_after: after }));

/** Without an ID it disconnects this device. */
export const removeDevice = (token: string, id?: string) => call('remove_device', { p_token: token, p_device: id ?? null });

export const deleteProfile = (token: string) => call('delete', { p_token: token });

/** Lets another Google account open this device's profile too. False when it opens another one, also a deleted one unless `startOver`. */
export const addAccount = async (token: string, { key, hint }: GoogleAccount, startOver: boolean) =>
  (await call('add_account', { p_token: token, p_key: key, p_hint: hint, p_start_over: startOver })).status === 'ok';

/** Takes one of the accounts off again. False when it is the only one. */
export const removeAccount = async (token: string, id: string) =>
  (await call('remove_account', { p_token: token, p_account: id })).status === 'ok';

export const combine = async (token: string, key: string, revs: { own: number; other: number }, streaks: { streak: number; best: number; last_day: number | null }[]) =>
  (await call('combine', { p_token: token, p_key: key, p_rev: revs.own, p_other_rev: revs.other, p_streaks: streaks })).status;

/** All pages of a profile together. */
export async function readAll<T extends SavedProgress | null>(readPage: (after: number) => Promise<T>): Promise<T> {
  const all = await readPage(0);
  while (all?.more) {
    const next = await readPage(all.rev);
    if (!next) return next;
    const isNew = new Set(next.startingPoints.map(({ id }) => id));
    all.startingPoints = [...all.startingPoints.filter(({ id }) => !isNew.has(id)), ...next.startingPoints];
    all.games.push(...next.games);
    [all.rev, all.more] = [next.rev, next.more];
  }
  return all;
}
