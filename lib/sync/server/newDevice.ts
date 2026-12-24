import type { NextRequest } from 'next/server';
import { getDeviceName } from './deviceName';
import { hashKey, makeToken } from './keys';
import { readGames, readStart } from './read';

/** A device about to connect: its new token, and what it brings. */
export function readNewDevice(request: NextRequest, body: Record<string, unknown>) {
  const { rows, refused } = readGames(body);
  const token = makeToken();
  return {
    token,
    refused,
    device: { token: hashKey('device', token), name: getDeviceName(request.headers.get('user-agent')), start: readStart(body.start), games: rows },
  };
}
