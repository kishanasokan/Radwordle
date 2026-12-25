import { BadReport, hashDevice, siteRoute } from '@/lib/anatomy/server/site';

/** A player says that something is wrong with a mark. */
export const POST = siteRoute('anatomy_report', ({ device, mark, reason, library, answer }) => {
  if (typeof device !== 'string' || !/^[\w-]{20,60}$/.test(device)) throw new BadReport();
  return { p_device: hashDevice(device), p_mark: mark, p_reason: reason, p_library: library, p_answer: typeof answer === 'string' && answer ? answer.slice(0, 80) : null };
});
