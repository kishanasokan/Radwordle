import { test, expect, type Page } from '@playwright/test';
import { getDayNumber } from '../../lib/gameLogic';
import {
  acceptCookieConsent,
  clearAllStorage,
  waitForGameLoad,
  extractCorrectAnswer,
  submitGuess,
  mockSupabaseClientCalls,
} from '../fixtures/helpers';

test.describe('Stats Recovery', () => {
  test.beforeEach(async ({ page, context }) => {
    await context.clearCookies();
    await page.goto('/');
    await clearAllStorage(page);
    await page.reload();
    await acceptCookieConsent(page);
  });

  test('should recover stats when localStorage cleared but cookie persists', async ({ page }) => {
    await mockSupabaseClientCalls(page);
    await waitForGameLoad(page);

    const correctAnswer = await extractCorrectAnswer(page);

    // Win a game to establish stats
    await submitGuess(page, correctAnswer);
    await expect(page.getByText('🎉 Congratulations!')).toBeVisible({ timeout: 3000 });

    // Verify stats were saved
    const statsBeforeClear = await page.evaluate(() => {
      return JSON.parse(localStorage.getItem('radiordle_statistics') || '{}');
    });
    expect(statsBeforeClear.gamesPlayed).toBe(1);

    // Get the player hash
    const playerHash = await page.evaluate(() =>
      localStorage.getItem('radiordle_player_hash')
    );

    // Now clear localStorage but keep cookies (simulating browser clear)
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });

    // Verify localStorage is cleared
    const statsAfterClear = await page.evaluate(() =>
      localStorage.getItem('radiordle_statistics')
    );
    expect(statsAfterClear).toBeNull();

    // Set up mock for the recovery API to return stats
    await page.route('**/api/player-stats*', (route) => {
      const url = new URL(route.request().url());
      const hash = url.searchParams.get('hash');

      if (hash) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            gamesPlayed: 1,
            gamesWon: 1,
            currentStreak: 1,
            maxStreak: 1,
            guessDistribution: { 1: 1 },
            lastPlayedDay: null,
            gameStates: [],
          }),
        });
      }

      return route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Not found' }),
      });
    });

    // Reload the page - StatsRecoveryProvider should attempt recovery
    await page.reload();

    // Wait for recovery notification
    const notification = page.getByText('Your statistics have been restored!');
    await expect(notification).toBeVisible({ timeout: 5000 });

    // Verify stats were restored
    const recoveredStats = await page.evaluate(() => {
      return JSON.parse(localStorage.getItem('radiordle_statistics') || '{}');
    });
    expect(recoveredStats.gamesPlayed).toBe(1);
    expect(recoveredStats.gamesWon).toBe(1);
    expect(await page.evaluate(() => localStorage.getItem('radiordle_player_hash'))).toBe(playerHash);
  });

  test('should show recovery notification briefly then auto-dismiss', async ({ page }) => {
    // Set up a scenario where recovery will trigger
    // First, set a player hash in cookie
    await page.evaluate(() => {
      document.cookie = 'radiordle_pid=test-hash-123; path=/; max-age=31536000';
    });

    // Mock the recovery API
    await page.route('**/api/player-stats*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          gamesPlayed: 5,
          gamesWon: 3,
          currentStreak: 2,
          maxStreak: 3,
          guessDistribution: { 1: 1, 2: 1, 3: 1 },
          lastPlayedDay: null,
          gameStates: [],
        }),
      })
    );

    // Reload with empty localStorage
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.reload();

    // Look for recovery notification
    const notification = page.getByText('Your statistics have been restored!');
    await expect(notification).toBeVisible({ timeout: 5000 });

    // Notification should auto-dismiss after 4 seconds
    await expect(notification).not.toBeVisible({ timeout: 6000 });
  });

  test('should not attempt recovery when stats already exist', async ({ page }) => {
    await mockSupabaseClientCalls(page);
    await waitForGameLoad(page);

    // Set up existing stats in localStorage
    await page.evaluate(() => {
      localStorage.setItem(
        'radiordle_statistics',
        JSON.stringify({
          gamesPlayed: 3,
          gamesWon: 2,
          currentStreak: 1,
          maxStreak: 2,
          guessDistribution: { 1: 1, 2: 1 },
        })
      );
    });

    // Track if the recovery API is called
    let recoveryCalled = false;
    await page.route('**/api/player-stats*', (route) => {
      recoveryCalled = true;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          gamesPlayed: 3,
          gamesWon: 2,
          currentStreak: 1,
          maxStreak: 2,
          guessDistribution: { 1: 1, 2: 1 },
          lastPlayedDay: null,
          gameStates: [],
        }),
      });
    });

    // Reload
    await page.reload();
    await page.waitForTimeout(3000);

    // Recovery API should NOT have been called since stats already exist
    expect(recoveryCalled).toBe(false);
  });
});

// Whichever page a player opens first after the loss. The game pages also need the player's ID
for (const path of ['/', '/archive/3', '/archive', '/about', '/featured']) {
  test(`stats come back when ${path} is opened first`, async ({ page, context, baseURL }) => {
    const lookups = await loseEverythingButTheCookie(page);
    await context.addCookies([{ name: 'radiordle_pid', value: 'cleared-player', url: baseURL }]);
    await page.goto(path);
    await expect(page.getByText('Your statistics have been restored!')).toBeVisible();
    expect(await savedStats(page)).toEqual(LOST_STATS);
    expect(await page.evaluate(() => localStorage.getItem('radiordle_player_hash'))).toBe('cleared-player');

    await page.goto('/about');
    await page.goto(path, { waitUntil: 'networkidle' });
    expect(lookups).toEqual(['cleared-player']);
  });
}

test('a daily won before the lost stats arrive is added to them', async ({ page, context, baseURL }) => {
  const today = getDayNumber();
  let answer = () => {};
  const asked = new Promise<void>((resolve) => (answer = resolve));
  await loseEverythingButTheCookie(page, asked);
  await context.addCookies([{ name: 'radiordle_pid', value: 'cleared-player', url: baseURL }]);
  await page.goto('/');
  await acceptCookieConsent(page);
  await waitForGameLoad(page);
  await submitGuess(page, await extractCorrectAnswer(page));
  const results = page.getByRole('dialog', { name: 'Game results' });
  await expect(results).toBeVisible();
  expect(await savedStats(page)).toMatchObject({ gamesPlayed: 1, currentStreak: 1 });

  answer();
  await expect.poll(() => savedStats(page)).toMatchObject({
    gamesPlayed: 41, gamesWon: 40, currentStreak: 18, maxStreak: 22, guessDistribution: { 1: 11, 2: 29 }, lastPlayedDay: today,
  });
  // The open page shows them too
  await results.getByRole('button', { name: 'Close' }).click();
  await page.locator('button:has-text("Stats"):visible').first().click();
  const played = page.getByRole('dialog', { name: 'Your statistics' }).getByText('Played', { exact: true });
  await expect(played.locator('xpath=preceding-sibling::*[1]')).toHaveText('41');
});

const LOST_STATS = {
  gamesPlayed: 40, gamesWon: 39, currentStreak: 17, maxStreak: 22, guessDistribution: { 1: 10, 2: 29 }, lastPlayedDay: 300,
};
const savedStats = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('radiordle_statistics') ?? 'null'));

/** The server still has the player's stats. Returns the IDs it was asked for. */
async function loseEverythingButTheCookie(page: Page, beforeAnswer?: Promise<void>): Promise<string[]> {
  const lookups: string[] = [];
  await page.route('**/api/player-stats*', async (route) => {
    lookups.push(new URL(route.request().url()).searchParams.get('hash')!);
    await beforeAnswer;
    await route.fulfill({ json: { ...LOST_STATS, gameStates: [] } });
  });
  return lookups;
}
