import { addToUnsent, getDeviceCode, getUnsent, removeFromUnsent, type Totals } from './storage';

/** What helps to find bad marks: reports, and how often each mark is answered right (ANATOMY_PLAN.md §7). */

export type Reason = 'highlight' | 'name' | 'answer' | 'other';

interface Report {
  mark: string;
  reason: Reason;
  /** The library's version. */
  library: string;
  /** What the player typed. */
  answer?: string;
}

async function post(path: string, body: object): Promise<number> {
  try {
    const response = await fetch(`/api/anatomy/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true, // also when the page is being closed
    });
    return response.status;
  } catch {
    return 0;
  }
}

/** Whether it arrived. */
export const sendReport = async (report: Report) => (await post('report', { ...report, device: getDeviceCode() })) === 200;

/** At most this many of one mark at once, which is what the database takes. */
const MOST = 99;
let isSending = false;

/** Counts an answer, to be sent when the session ends. */
export const noteAnswer = (mark: string, isRight: boolean) => addToUnsent(mark, isRight);

/** Sends the answers counted since the last time. What doesn't arrive waits for the next time. */
export async function sendTotals() {
  const totals: Totals = Object.fromEntries(Object.entries(getUnsent()).map(([mark, [right, wrong]]) => [mark, [Math.min(right, MOST), Math.min(wrong, MOST)]]));
  if (isSending || Object.keys(totals).length === 0) return;
  isSending = true;
  const status = await post('totals', { totals });
  // Never taken, so asking again is no use
  if (status === 200 || status === 400) removeFromUnsent(totals);
  isSending = false;
}
