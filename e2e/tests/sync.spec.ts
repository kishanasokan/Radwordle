import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { dayKey, longTimePlayer, PLAYER_HASH, savePlayerData } from '../../__tests__/fixtures/playerData';
import { getDayNumber } from '../../lib/gameLogic';
import { countAsOwnVisitor, extractCorrectAnswer, submitGuess, waitForGameLoad } from '../fixtures/helpers';

/**
 * One player with a laptop and a phone (FEATURED_PLAN.md S03). The site saves to a real Postgres inside
 * fakeSupabase.mjs. /dev/sync connects them until the real page is there.
 */

const LAPTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const WRONG = ['Femoral fracture', 'Tibial fracture', 'Renal abscess', 'Hepatic tumor', 'Cardiac edema'];

// Two browsers each, and the pages are only built when they are first opened
test.describe.configure({ timeout: 90_000 });

const contexts: BrowserContext[] = [];
test.afterEach(async () => {
  for (const context of contexts.splice(0)) await context.close();
});

/** A browser of its own, with what an earlier visit saved. */
async function openDevice(browser: Browser, viewport: typeof LAPTOP, saved: Record<string, string> = {}): Promise<Page> {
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

async function createCode(page: Page): Promise<string> {
  await page.goto('/dev/sync');
  await page.getByRole('button', { name: 'Save my progress under a new code' }).click();
  await expect(page.getByTestId('status')).toHaveText('This device is connected');
  return page.getByLabel('Code').inputValue();
}
async function connect(page: Page, code: string, choice = 'Combine them') {
  await page.goto('/dev/sync');
  await page.getByLabel('Code').fill(code);
  await page.getByRole('button', { name: choice }).click();
  await expect(page.getByTestId('status')).toHaveText('This device is connected');
}
/** The site asks for news at most once a minute. This makes the last time longer ago. */
const waitAMinute = (page: Page) =>
  page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('radiordle_sync_state')!);
    localStorage.setItem('radiordle_sync_state', JSON.stringify({ ...state, syncedAt: state.syncedAt - 61_000 }));
  });
const unsent = (page: Page) =>
  page.evaluate(() => {
    const { saved, playerHash, settled } = JSON.parse(localStorage.getItem('radiordle_sync_state')!);
    const log: { mode: string; day: number }[] = JSON.parse(localStorage.getItem('radiordle_play_log') ?? '[]');
    const has = (entry: { mode: string; day: number }) =>
      saved.games.some((game: { playerHash: string; mode: string; day: number; caseNumber: number; finished: boolean }) =>
        game.playerHash === playerHash && game.mode === entry.mode && (game.caseNumber ?? game.day) === entry.day && game.finished);
    return log.filter((entry) => !has(entry)).length - settled.length;
  });
const readStats = (page: Page) => page.evaluate(() => [localStorage.getItem('radiordle_statistics'), localStorage.getItem('radiordle_archive_statistics')]);
const readDay = (page: Page, day: number) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), dayKey(day));

const results = (page: Page) => page.getByRole('dialog', { name: 'Game results' });
const guesses = (page: Page) => page.getByRole('list', { name: 'Your guesses and hints' }).getByText(/^You guessed /);
async function expectNumbers(page: Page, played: string, streak: string) {
  const number = (label: string) => results(page).getByText(label, { exact: true }).locator('xpath=preceding-sibling::*[1]');
  await expect(number('Played')).toHaveText(played);
  await expect(number('Streak')).toHaveText(streak);
}

test('a win on the phone is on the laptop, and a day shows its combined numbers everywhere', async ({ browser }) => {
  const today = getDayNumber();
  const laptop = await openDevice(browser, LAPTOP, longTimePlayer(today).localStorage);
  const before = await readStats(laptop);
  const phone = await openDevice(browser, PHONE);
  await connect(phone, await createCode(laptop));

  await phone.goto('/');
  await waitForGameLoad(phone);
  await submitGuess(phone, WRONG[0]);
  await submitGuess(phone, await extractCorrectAnswer(phone));
  // 40 on the laptop and this one
  await expectNumbers(phone, '41', '18');
  await expect.poll(() => unsent(phone)).toBe(0);

  await waitAMinute(laptop);
  await laptop.goto('/');
  await expect(results(laptop)).toContainText('Congratulations');
  await expectNumbers(laptop, '41', '18');
  await results(laptop).getByRole('button', { name: 'Close' }).click();
  await expect(guesses(laptop)).toHaveCount(2);
  await laptop.locator('button:has-text("Stats"):visible').first().click();
  await expect(laptop.getByRole('dialog', { name: 'Your statistics' })).toContainText('41');

  // The laptop's own numbers are as they were, and the phone has the laptop's old days in its archive
  expect(await readStats(laptop)).toEqual(before);
  expect(await readDay(laptop, today)).toMatchObject({ isWon: true, fromOtherDevice: true });
  await phone.goto('/archive');
  await expect(phone.getByRole('link', { name: new RegExp(`^Day ${today}, .*, won`) })).toBeVisible();
  expect(await readDay(phone, today - 1)).toMatchObject({ isWon: true, fromOtherDevice: true });

  // Disconnected, each has its own again
  await laptop.goto('/dev/sync');
  await laptop.getByRole('button', { name: 'Disconnect' }).click();
  await expect(laptop.getByTestId('status')).toHaveText('This device isn’t connected');
  await laptop.goto('/');
  await expectNumbers(laptop, '40', '17');
});

test('a game started on the phone goes on where it was on the open page of the laptop', async ({ browser }) => {
  const today = getDayNumber();
  const [phone, laptop] = [await openDevice(browser, PHONE), await openDevice(browser, LAPTOP)];
  await connect(laptop, await createCode(phone));
  await phone.goto('/');
  await waitForGameLoad(phone);
  await submitGuess(phone, WRONG[0]);
  await submitGuess(phone, WRONG[1]);
  await expect.poll(() => phone.evaluate(() => JSON.parse(localStorage.getItem('radiordle_sync_state')!).saved.games.length)).toBe(1);

  // The laptop's page is already there when the answer comes
  let answer = () => {};
  await laptop.route('**/api/sync/progress*', async (route) => {
    await new Promise<void>((resolve) => (answer = resolve));
    await route.continue();
  });
  await waitAMinute(laptop);
  await laptop.goto('/');
  await waitForGameLoad(laptop);
  await expect(guesses(laptop)).toHaveCount(0);
  answer();
  await expect(guesses(laptop)).toHaveCount(2);
  // It is simply there: nothing moves, and nothing is read out as if it had just happened
  await expect(laptop.locator('main p[aria-live="polite"]')).toHaveText('');
  await laptop.unroute('**/api/sync/progress*');

  await submitGuess(laptop, await extractCorrectAnswer(laptop));
  await expectNumbers(laptop, '1', '1');
  await expect(results(laptop)).toContainText('3');
  await expect.poll(() => unsent(laptop)).toBe(0);
  await waitAMinute(phone);
  await phone.reload();
  await expectNumbers(phone, '1', '1');
  expect(await readDay(phone, today)).toMatchObject({ isWon: true, guesses: { length: 3 }, fromOtherDevice: true });
  expect(await readStats(phone)).toEqual([expect.stringContaining('"gamesPlayed":0'), null]);
});

test('both offline on the same day: one game, with the better result', async ({ browser }) => {
  const [phone, laptop] = [await openDevice(browser, PHONE), await openDevice(browser, LAPTOP)];
  await connect(laptop, await createCode(phone));
  for (const page of [phone, laptop]) {
    await page.goto('/');
    await waitForGameLoad(page);
    await page.context().setOffline(true);
  }
  for (const name of WRONG) await submitGuess(phone, name);
  await expectNumbers(phone, '1', '0');
  await submitGuess(laptop, WRONG[0]);
  await submitGuess(laptop, await extractCorrectAnswer(laptop));
  await expectNumbers(laptop, '1', '1');

  for (const page of [phone, laptop]) {
    await page.context().setOffline(false);
    await expect.poll(() => unsent(page)).toBe(0);
  }
  await waitAMinute(phone);
  await phone.reload();
  // What the phone played stays there, and the numbers have the win
  await expect(results(phone)).toContainText('Game Over');
  await expectNumbers(phone, '1', '1');
});

test('a cleared browser that got its stats back connects again, and nothing counts twice', async ({ browser }) => {
  const today = getDayNumber();
  const { localStorage: saved, indexedDB } = longTimePlayer(today);
  const laptop = await openDevice(browser, LAPTOP, saved);
  await laptop.evaluate(savePlayerData, { localStorage: {}, sessionStorage: {}, cookie: PLAYER_HASH, indexedDB });
  const code = await createCode(laptop);

  // The site brings back the ID and the daily stats. The 20 oldest results are from before it saved the ID
  await laptop.route('**/api/player-stats*', (route) =>
    route.fulfill({ json: { found: true, gamesPlayed: 20, gamesWon: 20, currentStreak: 17, maxStreak: 17, guessDistribution: { 1: 10, 2: 10 }, lastPlayedDay: today - 1, avgGuessTime: 0 } })
  );
  await laptop.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('radiordle_cookie_consent', 'accepted');
  });
  await laptop.goto('/about');
  await expect(laptop.getByText('Your statistics have been restored!')).toBeVisible();
  const recovered = await readStats(laptop);
  expect(recovered[0]).toContain('"gamesPlayed":20');

  await connect(laptop, code);
  expect(await readStats(laptop)).toEqual(recovered);
  await laptop.goto('/');
  await waitForGameLoad(laptop);
  await submitGuess(laptop, await extractCorrectAnswer(laptop));
  await expectNumbers(laptop, '41', '18');
  expect(await readDay(laptop, today - 1)).toMatchObject({ isComplete: true });
});

test('an old result opened from the archive adds nothing', async ({ browser }) => {
  const laptop = await openDevice(browser, LAPTOP, longTimePlayer(getDayNumber()).localStorage);
  await createCode(laptop);
  const sent: string[] = [];
  laptop.on('request', (request) => {
    if (request.url().includes('/api/sync/') && request.method() === 'POST') sent.push(request.url());
  });
  await laptop.goto('/archive/5');
  await expect(results(laptop)).toBeVisible();
  await laptop.goto(`/archive/${getDayNumber() - 3}`);
  await expectNumbers(laptop, '40', '17');
  await laptop.waitForTimeout(1500);
  expect(await laptop.evaluate(() => localStorage.getItem('radiordle_play_log'))).toBeNull();
  expect(sent).toEqual([]);
});

test('with the server down the game plays as always, and catches up later', async ({ browser }) => {
  const [phone, laptop] = [await openDevice(browser, PHONE), await openDevice(browser, LAPTOP)];
  await connect(phone, await createCode(laptop));
  await phone.route('**/api/sync/**', (route) => route.fulfill({ status: 502, body: '<html>Bad gateway</html>' }));
  await phone.goto('/');
  await waitForGameLoad(phone);
  await submitGuess(phone, WRONG[0]);
  await submitGuess(phone, await extractCorrectAnswer(phone));
  await expectNumbers(phone, '1', '1');
  expect(await unsent(phone)).toBe(1);

  await phone.unroute('**/api/sync/**');
  await phone.reload();
  await expect.poll(() => unsent(phone)).toBe(0);
  await waitAMinute(laptop);
  await laptop.goto('/');
  await expectNumbers(laptop, '1', '1');
});

test('a Featured Case solved on the laptop is solved on the phone', async ({ browser }) => {
  const [phone, laptop] = [await openDevice(browser, PHONE), await openDevice(browser, LAPTOP)];
  await connect(laptop, await createCode(phone));
  await laptop.goto('/featured');
  await submitGuess(laptop, WRONG[0]);
  await submitGuess(laptop, 'Invented diagnosis alpha');
  const card = (page: Page) => page.getByRole('dialog', { name: 'Featured Case results' });
  await expect(card(laptop)).toContainText('Congratulations');
  await expect.poll(() => unsent(laptop)).toBe(0);

  await waitAMinute(phone);
  await phone.goto('/featured');
  await expect(card(phone)).toContainText('Congratulations');
  await expect(card(phone).getByText('Weekly streak', { exact: true }).locator('xpath=preceding-sibling::*[1]')).toHaveText('1');
  expect(await phone.evaluate(() => localStorage.getItem('radiordle_featured_statistics'))).not.toContain('"played":1');
});

test('a device that was removed says so once, and keeps its own numbers', async ({ browser }) => {
  const laptop = await openDevice(browser, LAPTOP, longTimePlayer(getDayNumber()).localStorage);
  await createCode(laptop);
  await laptop.route('**/api/sync/progress*', (route) => route.fulfill({ status: 401, json: { error: 'This device isn’t connected.' } }));
  await waitAMinute(laptop);
  await laptop.goto('/about');
  await expect(laptop.getByText('Sync is off on this device')).toBeVisible();
  await expect(laptop.getByText('Sync is off on this device')).toBeHidden({ timeout: 8000 });
  await laptop.goto(`/archive/${getDayNumber() - 3}`);
  await expectNumbers(laptop, '40', '17');
  await expect(laptop.getByText('Sync is off on this device')).toHaveCount(0);
});
