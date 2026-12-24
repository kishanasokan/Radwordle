import { test, expect, type Page } from '@playwright/test';
import { dayKey, longTimePlayer, PLAYER_HASH, savePlayerData } from '../../__tests__/fixtures/playerData';
import { getDayNumber } from '../../lib/gameLogic';
import { extractCorrectAnswer, submitGuess, waitForGameLoad } from '../fixtures/helpers';
import { closeDevices, connect, devicesOf, LAPTOP, openDevice, PHONE, saveProgress, waitAMinute } from '../fixtures/syncDevices';

/**
 * One player with a laptop and a phone (FEATURED_PLAN.md S03). The site saves to a real Postgres inside
 * fakeSupabase.mjs. The page that connects them has its own tests in save-progress.spec.ts.
 */

const WRONG = ['Femoral fracture', 'Tibial fracture', 'Renal abscess', 'Hepatic tumor', 'Cardiac edema'];

// Two browsers each, and the pages are only built when they are first opened
test.describe.configure({ timeout: 90_000 });
test.afterEach(closeDevices);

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
  await connect(phone, await saveProgress(laptop), null);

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
  await laptop.goto('/sync');
  await laptop.getByRole('button', { name: 'Stop syncing this device' }).click();
  await laptop.getByRole('button', { name: 'Stop syncing', exact: true }).click();
  await expect(laptop.getByRole('heading', { name: 'Save your progress' })).toBeVisible();
  await laptop.goto('/');
  await expectNumbers(laptop, '40', '17');
});

test('a game started on the phone goes on where it was on the open page of the laptop', async ({ browser }) => {
  const today = getDayNumber();
  const [phone, laptop] = [await openDevice(browser, PHONE), await openDevice(browser, LAPTOP)];
  await connect(laptop, await saveProgress(phone), null);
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
  await connect(laptop, await saveProgress(phone), null);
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

test('a browser that Safari cleared syncs again by itself, with a game it hadn’t sent yet', async ({ browser }) => {
  const today = getDayNumber();
  const { localStorage: saved } = longTimePlayer(today);
  const phone = await openDevice(browser, PHONE, saved);
  await saveProgress(phone);
  await phone.route('**/api/sync/**', (route) => route.fulfill({ status: 502, body: '<html>Bad gateway</html>' }));
  await phone.goto('/');
  await waitForGameLoad(phone);
  const answer = await extractCorrectAnswer(phone);
  await submitGuess(phone, answer);
  await expectNumbers(phone, '41', '18');
  expect(await unsent(phone)).toBe(1);

  // Safari clears everything but the cookies of a site that wasn't visited for a week. The site had sent the result
  await phone.goto('/favicon.png');
  await phone.evaluate(async () => {
    localStorage.clear();
    sessionStorage.clear();
    await new Promise((resolve) => (indexedDB.deleteDatabase('radiordle_identity').onsuccess = resolve));
    localStorage.setItem('radiordle_cookie_consent', 'accepted');
  });
  await phone.unroute('**/api/sync/**');
  const row = { puzzle_number: today + 1, won: true, guess_count: 1, guesses: [answer], played_at: new Date().toISOString() };
  await phone.route('**/rest/v1/game_results?*', (route) => (route.request().method() === 'GET' ? route.fulfill({ json: [row] }) : route.fallback()));
  // The daily's own recovery runs at the same time. It knows that game too, and may not count it again
  const gameStates = [{ dayNumber: today, puzzleNumber: today + 1, won: true, guessCount: 1 }];
  await phone.route('**/api/player-stats*', (route) =>
    route.fulfill({ json: { gamesPlayed: 30, gamesWon: 30, currentStreak: 18, maxStreak: 18, guessDistribution: { 1: 30 }, lastPlayedDay: today, gameStates } })
  );

  await phone.goto('/');
  await expectNumbers(phone, '41', '18');
  await expect(phone.getByText(/Sync is off/)).toHaveCount(0);
  await expect.poll(() => unsent(phone)).toBe(0);
  expect((await readStats(phone))[0]).toContain('"gamesPlayed":30');
  expect(await readDay(phone, today)).toMatchObject({ isComplete: true, isWon: true });
  expect(await readDay(phone, today - 1)).toMatchObject({ isComplete: true });
  await phone.goto('/sync');
  await expect(phone.getByRole('heading', { name: 'Your progress is saved' })).toBeVisible();
  await expect(devicesOf(phone)).toHaveCount(1); // still the same device
});

test('a cleared browser that got its stats back connects again, and nothing counts twice', async ({ browser }) => {
  const today = getDayNumber();
  const { localStorage: saved, indexedDB } = longTimePlayer(today);
  const laptop = await openDevice(browser, LAPTOP, saved);
  await laptop.evaluate(savePlayerData, { localStorage: {}, sessionStorage: {}, cookie: PLAYER_HASH, indexedDB });
  const account = await saveProgress(laptop);

  // The site brings back the ID and the daily stats. The 20 oldest results are from before it saved the ID
  await laptop.route('**/api/player-stats*', (route) =>
    route.fulfill({ json: { found: true, gamesPlayed: 20, gamesWon: 20, currentStreak: 17, maxStreak: 17, guessDistribution: { 1: 10, 2: 10 }, lastPlayedDay: today - 1, avgGuessTime: 0 } })
  );
  await laptop.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('radiordle_cookie_consent', 'accepted');
  });
  // With these it would sync again by itself, as in the test before this one
  await laptop.context().clearCookies({ name: /^radiordle_(sync|connected)$/ });
  await laptop.goto('/about');
  await expect(laptop.getByText('Your statistics have been restored!')).toBeVisible();
  const recovered = await readStats(laptop);
  expect(recovered[0]).toContain('"gamesPlayed":20');

  await connect(laptop, account);
  expect(await readStats(laptop)).toEqual(recovered);
  await laptop.goto('/');
  await waitForGameLoad(laptop);
  await submitGuess(laptop, await extractCorrectAnswer(laptop));
  await expectNumbers(laptop, '41', '18');
  expect(await readDay(laptop, today - 1)).toMatchObject({ isComplete: true });
});

test('an old result opened from the archive adds nothing', async ({ browser }) => {
  const laptop = await openDevice(browser, LAPTOP, longTimePlayer(getDayNumber()).localStorage);
  await saveProgress(laptop);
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
  await connect(phone, await saveProgress(laptop), null);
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
  await connect(laptop, await saveProgress(phone), null);
  await laptop.goto('/featured');
  await submitGuess(laptop, WRONG[0]);
  await submitGuess(laptop, 'Invented diagnosis alpha');
  const card = (page: Page) => page.getByRole('dialog', { name: 'Featured Case results' });
  await expect(card(laptop)).toContainText('Solved in 2 of 6');
  await expect.poll(() => unsent(laptop)).toBe(0);

  await waitAMinute(phone);
  await phone.goto('/featured');
  await expect(card(phone)).toContainText('Solved in 2 of 6');
  await expect(card(phone).getByText('Weekly streak', { exact: true }).locator('xpath=preceding-sibling::*[1]')).toHaveText('1');
  expect(await phone.evaluate(() => localStorage.getItem('radiordle_featured_statistics'))).not.toContain('"played":1');
});

test('a device that was removed says so once, and keeps its own numbers', async ({ browser }) => {
  const laptop = await openDevice(browser, LAPTOP, longTimePlayer(getDayNumber()).localStorage);
  await saveProgress(laptop);
  await laptop.route('**/api/sync/progress*', (route) => route.fulfill({ status: 401, json: { error: 'This device isn’t connected.' } }));
  await waitAMinute(laptop);
  await laptop.goto('/about');
  await expect(laptop.getByText('Sync is off on this device')).toBeVisible();
  await expect(laptop.getByText('Sync is off on this device')).toBeHidden({ timeout: 8000 });
  await laptop.goto(`/archive/${getDayNumber() - 3}`);
  await expectNumbers(laptop, '40', '17');
  await expect(laptop.getByText('Sync is off on this device')).toHaveCount(0);
});
