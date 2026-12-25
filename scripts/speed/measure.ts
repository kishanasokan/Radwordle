import type { Browser, BrowserContextOptions, Page } from '@playwright/test';

export const DESKTOP: BrowserContextOptions = { viewport: { width: 1280, height: 720 } };
export const PHONE: BrowserContextOptions = { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true };

async function openPage(browser: Browser, device: BrowserContextOptions): Promise<Page> {
  const page = await (await browser.newContext(device)).newPage();
  // tsx wraps named functions in this helper, which the page doesn't have
  await page.addInitScript('globalThis.__name = (f) => f');
  await page.addInitScript(() => localStorage.setItem('radiordle_cookie_consent', 'accepted'));
  return page;
}

const guessBox = (page: Page) => page.locator('input[placeholder="Diagnosis..."]:visible');

export interface Download {
  path: string;
  type: string;
  /** As sent, so compressed. */
  bytes: number;
}

/** Everything a first visit downloads until the page is quiet. */
export async function measureDownloads(browser: Browser, url: string, device: BrowserContextOptions): Promise<Download[]> {
  const page = await openPage(browser, device);
  const network = await page.context().newCDPSession(page);
  const downloads = new Map<string, Download>();
  await network.send('Network.enable');
  network.on('Network.responseReceived', ({ requestId, response, type }) => {
    const { pathname, search } = new URL(response.url);
    downloads.set(requestId, { path: pathname + search.replace(/_rsc=.*/, '_rsc'), type, bytes: 0 });
  });
  network.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
    const download = downloads.get(requestId);
    if (download) download.bytes = encodedDataLength;
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  await guessBox(page).waitFor();
  await page.waitForTimeout(1500);
  await page.context().close();
  return [...downloads.values()].filter(({ bytes }) => bytes > 0);
}

interface Shift {
  value: number;
  /** Within half a second of a tap or key press, which browsers leave out of the usual score. */
  afterInput: boolean;
  /** What moved, except the list of bubbles and what is in it. */
  outsideList: string[];
}

export interface Game {
  /** From the click on Submit until the screen shows the result, for each guess, in ms. */
  guessMs: number[];
  shifts: Shift[];
}

type Measured = Window & { shifts: Shift[]; guessShown: Promise<number> };

/** Plays one whole game with the mouse, or by touch, on a processor slowed down `slowdown` times. */
export async function measureGame(browser: Browser, url: string, device: BrowserContextOptions, guesses: string[], slowdown: number): Promise<Game> {
  const page = await openPage(browser, device);
  await page.addInitScript(() => {
    const shifts: Shift[] = [];
    (window as unknown as Measured).shifts = shifts;
    type ShiftEntry = PerformanceEntry & { value: number; hadRecentInput: boolean; sources: { node: Node | null }[] };
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as ShiftEntry[]) {
        const moved = entry.sources.map(({ node }) => (node instanceof Element ? node : node?.parentElement)).filter((e) => !!e);
        shifts.push({
          value: entry.value,
          afterInput: entry.hadRecentInput,
          outsideList: moved.filter((e) => !e.closest('ol')).map((e) => `${e.tagName.toLowerCase()}: ${(e.textContent || e.className).slice(0, 60)}`),
        });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  await guessBox(page).waitFor();
  const cpu = await page.context().newCDPSession(page);
  await cpu.send('Emulation.setCPUThrottlingRate', { rate: slowdown });

  const guessMs: number[] = [];
  for (const [i, guess] of guesses.entries()) {
    await guessBox(page).fill(guess);
    await page.locator('.overflow-y-auto button:visible', { hasText: guess }).first().click();
    await page.waitForTimeout(400);
    // Both versions show this together with the result. It is timed to the end of the frame that first has it.
    const nextText = i === guesses.length - 1 ? 'View Results' : `Guess ${i + 2} / 5`;
    await page.evaluate((text) => {
      const isShown = () => !!document.body.textContent?.includes(text);
      (window as unknown as Measured).guessShown = new Promise((resolve, reject) => {
        setTimeout(() => reject(new Error('The result of a guess never showed')), 10_000);
        document.addEventListener(
          'click',
          ({ timeStamp }) => {
            const look = () => {
              if (!isShown()) return void requestAnimationFrame(look);
              const channel = new MessageChannel();
              channel.port1.onmessage = () => resolve(performance.now() - timeStamp);
              channel.port2.postMessage(null);
            };
            requestAnimationFrame(look);
          },
          { capture: true, once: true }
        );
      });
    }, nextText);
    const submit = page.locator('button:has-text("Submit"):visible');
    await (device.hasTouch ? submit.tap() : submit.click());
    guessMs.push(await page.evaluate(() => (window as unknown as Measured).guessShown));
    await page.waitForTimeout(400);
  }
  // The results open, and the last guess's message goes
  await page.waitForTimeout(2500);
  const shifts = await page.evaluate(() => (window as unknown as Measured).shifts);
  await page.context().close();
  return { guessMs, shifts };
}
