import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { savePlayerData } from '../../__tests__/fixtures/playerData';
import { countAsOwnVisitor } from './helpers';

/** The devices of one player, each a browser of its own, connected on the real Save progress page. */

export const LAPTOP = { width: 1440, height: 900 };
export const PHONE = { width: 390, height: 844 };

const contexts: BrowserContext[] = [];
export async function closeDevices() {
  for (const context of contexts.splice(0)) await context.close();
}

/** A browser with what an earlier visit saved. */
export async function openDevice(browser: Browser, viewport: typeof LAPTOP, saved: Record<string, string> = {}): Promise<Page> {
  const context = await browser.newContext({ viewport });
  contexts.push(context);
  const page = await context.newPage();
  await countAsOwnVisitor(page);
  await page.goto('/favicon.png'); // same address as the site, without running its code
  await page.evaluate(savePlayerData, {
    localStorage: {
      radiordle_cookie_consent: 'accepted',
      // The popups about the Featured Case have tests of their own
      radiordle_featured_prompts: JSON.stringify({ featureSeen: true, remindersOff: true }),
      ...saved,
    },
    sessionStorage: {},
    cookie: null,
    indexedDB: {},
  });
  return page;
}

const isConnected = (page: Page) => expect(page.getByRole('heading', { name: 'Your progress is saved' })).toBeVisible();

let accounts = 0;
/** The database stays from one test to the next, so each player needs an account of their own. */
export const newAccount = () => `player-${Date.now()}-${++accounts}@example.com`;
/** As the page shows it. */
export const HINT = 'p•••@example.com';

/** "Continue with Google", up to the site's own page again. Null cancels. */
export async function goToGoogle(page: Page, account: string | null) {
  await button(page, 'Continue with Google').click();
  await page.waitForURL(/\/google\/auth\?/);
  const url = new URL(page.url());
  url.searchParams.set('account', account ?? '');
  await page.goto(url.toString());
}
/** A device with games of its own then shows both sides if the account has any, and nothing is connected yet. */
export async function signIn(page: Page, account: string | null) {
  await page.goto('/sync');
  await goToGoogle(page, account);
}

/** Saves this device's progress with a new account. */
export async function saveProgress(page: Page): Promise<string> {
  const account = newAccount();
  await signIn(page, account);
  await button(page, 'Save this progress').click();
  await isConnected(page);
  return account;
}

/** Null for a device without any games, which has nothing to choose. */
export async function connect(page: Page, account: string, choice: 'Combine them' | 'Use only my saved progress' | null = 'Combine them') {
  await signIn(page, account);
  if (choice) await button(page, choice).click();
  await isConnected(page);
}

/** The site asks for news at most once a minute. This makes the last time longer ago. */
export const waitAMinute = (page: Page) =>
  page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('radiordle_sync_state')!);
    localStorage.setItem('radiordle_sync_state', JSON.stringify({ ...state, syncedAt: state.syncedAt - 61_000 }));
  });

// ── The Save progress page ───────────────────────────────────────────────────

/** 5 dailies, all won, on days that longTimePlayer() doesn't have. */
export const otherPlayer = () => ({
  radiordle_player_hash: 'other-player',
  radiordle_statistics: '{"gamesPlayed":5,"gamesWon":5,"currentStreak":5,"maxStreak":5,"guessDistribution":{"1":5},"lastPlayedDay":200}',
});

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const title = (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name });
/** The list of synced devices. */
export const devicesOf = (page: Page) => page.getByRole('heading', { name: 'Your devices' }).locator('xpath=..').getByRole('listitem');
/** The numbers in the box with this heading. */
export const numbers = (page: Page, heading: string) =>
  page.getByRole('heading', { name: heading, exact: true }).locator('xpath=following-sibling::div[1]').locator('p.font-extrabold').allTextContents();
/** The archive games and Featured Cases under them. */
export const otherGames = (page: Page, heading: string) =>
  page.getByRole('heading', { name: heading, exact: true }).locator('xpath=following-sibling::div[2]');

/** Everything that was on the device before. The two left out are worked out again on every visit. */
export const readOwn = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(Object.entries(localStorage).filter(([key]) => !/sync|play_log|featured_(statistics|looked_up)/.test(key)))
  );

/** The step on the screen fits at every width, and its buttons are high enough for a finger. */
export async function checkLayout(page: Page, step: string) {
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const problems = await page.evaluate(() => {
      const main = document.querySelector('main')!;
      const box = main.getBoundingClientRect();
      const small = [...main.querySelectorAll('button, input')].filter((control) => control.getBoundingClientRect().height < 43.5);
      const wide = [...main.querySelectorAll('*')].filter((part) => part.getClientRects().length > 0 && !part.closest('.sr-only') && (part.getBoundingClientRect().right > box.right + 1 || part.scrollWidth > part.clientWidth + 1 && part.clientWidth > 0));
      return [
        ...(document.documentElement.scrollWidth > innerWidth ? ['the page scrolls sideways'] : []),
        ...(box.width > 561 ? [`the column is ${box.width}px`] : []),
        ...small.map((control) => `${control.textContent} is too low`),
        ...wide.map((part) => `${part.tagName} is too wide: ${part.textContent}`),
      ];
    });
    expect(problems, `${step} at ${width}px`).toEqual([]);
  }
}
