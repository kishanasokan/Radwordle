import { siteRoute } from '@/lib/anatomy/server/site';

/** How often marks were answered right and wrong in one session, without who answered. */
export const POST = siteRoute('anatomy_add_totals', ({ totals }) => ({ p_totals: totals ?? null }));
