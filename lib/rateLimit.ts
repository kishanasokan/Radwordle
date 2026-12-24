import crypto from 'crypto';

/** Visitors remembered before the ones whose time is over are cleared out. */
const MAX_REMEMBERED = 10_000;

/** The visitor's address, scrambled. The address itself isn't kept. */
function visitorOf(request: Request): string {
  const address =
    request.headers.get('x-forwarded-for')?.split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown';
  return crypto.createHash('sha256').update(`${address}radiordle-rate-limit`).digest('hex').slice(0, 16);
}

/**
 * Limits how often one visitor can use a server route. Make one for each route, outside its handler.
 *
 * The returned function counts a request. It gives null when that is allowed, or else the seconds to
 * wait. The counts are in memory: every copy of the server has its own, and they start again with it.
 */
export function createRateLimit({ requests, perMs }: { requests: number; perMs: number }) {
  const visitors = new Map<string, { count: number; resetAt: number }>();

  return (request: Request): number | null => {
    const now = Date.now();
    if (visitors.size > MAX_REMEMBERED) {
      for (const [visitor, { resetAt }] of visitors) if (now >= resetAt) visitors.delete(visitor);
    }

    const visitor = visitorOf(request);
    const entry = visitors.get(visitor);
    if (!entry || now >= entry.resetAt) {
      visitors.set(visitor, { count: 1, resetAt: now + perMs });
      return null;
    }
    if (entry.count >= requests) return Math.ceil((entry.resetAt - now) / 1000);
    entry.count += 1;
    return null;
  };
}
