import { callAsSite, siteRoute } from '@/lib/anatomy/server/site';

/** How often marks were answered right and wrong in one session, without who answered. */
export const POST = siteRoute(async ({ totals }) => callAsSite('anatomy_add_totals', { p_totals: totals ?? null }));
