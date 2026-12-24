import { test, expect, type Page } from '@playwright/test';
import { longTimePlayer, savePlayerData, readPlayerData, PLAYER_HASH } from '../../__tests__/fixtures/playerData';
import { getDayNumber } from '../../lib/gameLogic';
import { countAsOwnVisitor } from '../fixtures/helpers';

/**
 * Lost Featured Cases come back from the results that were sent (FEATURED_PLAN.md C16), and the daily's own
 * recovery works as it did. The answers come from fakeSupabase.mjs, where this player has lost case 1 and
 * solved cases 2 and 3 in their own weeks.
 */

const PLAYER = 'returning-featured-player';
const FEATURED_RESTORED = 'Your Featured Case stats have been restored!';
const DAILY_RESTORED = 'Your statistics have been restored!';

const stats = (page: Page) => page.getByRole('dialog', { name: 'Your statistics' });
const number = (page: Page, label: string) => stats(page).getByText(label, { exact: true }).locator('xpath=preceding-sibling::*[1]');
const featuredKeys = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('radiordle_featured_')).sort());

for (const { device, viewport } of [
  { device: 'desktop', viewport: { width: 1440, height: 900 } },
  { device: 'phone', viewport: { width: 390, height: 844 } },
]) {
  test.describe(`Lost Featured Cases, ${device}`, () => {
    test.use({ viewport });

    let lookups: string[];
    test.beforeEach(async ({ page }) => {
      lookups = [];
      await countAsOwnVisitor(page);
      page.on('request', (request) => {
        if (/\/api\/(featured|player)-stats/.test(request.url())) lookups.push(new URL(request.url()).pathname);
      });
      await page.goto('/favicon.png'); // same address as the site, without running its code
    });

    test('come back on their own, and nothing of the daily changes', async ({ page }) => {
      const player = JSON.stringify(longTimePlayer(getDayNumber())).replaceAll(PLAYER_HASH, PLAYER);
      await page.evaluate(savePlayerData, JSON.parse(player));
      const before = await page.evaluate(readPlayerData);

      await page.goto('/');
      await expect(page.getByText(FEATURED_RESTORED)).toBeVisible();
      await expect(page.getByText(DAILY_RESTORED)).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Featured Case, new' })).toHaveCount(0);

      // The daily's numbers are the player's own, and the Featured Case has its own beside them
      if (device === 'phone') await page.getByRole('button', { name: 'Menu' }).click();
      await page.locator('button:has-text("Stats"):visible').first().click();
      await expect(number(page, 'Max Streak')).toHaveText('22');
      await stats(page).getByRole('button', { name: 'Featured Case' }).click();
      await expect(number(page, 'Played')).toHaveText('3');
      await expect(number(page, 'Win %')).toHaveText('67');
      await expect(number(page, 'Weekly streak')).toHaveText('2');
      await expect(number(page, 'Best streak')).toHaveText('2');

      // The game is over there, without the names of the guesses
      await page.goto('/featured');
      const results = page.getByRole('dialog', { name: 'Featured Case results' });
      await expect(results).toContainText(/Solved in \d of 6/);
      await results.getByRole('button', { name: 'Close' }).click();
      await expect(page.getByText('Solved in 3.')).toBeVisible();
      await expect(page.getByPlaceholder('Diagnosis...')).toHaveCount(0);

      expect(await page.evaluate(readPlayerData)).toEqual(before);
      expect(await featuredKeys(page)).toEqual([
        'radiordle_featured_case_1', 'radiordle_featured_case_2', 'radiordle_featured_case_3',
        'radiordle_featured_looked_up', 'radiordle_featured_statistics',
      ]);
      expect(lookups).toEqual(['/api/featured-stats']);
    });

    test('come back while their page is open', async ({ page }) => {
      await page.evaluate((hash) => {
        localStorage.setItem('radiordle_player_hash', hash);
        localStorage.setItem('radiordle_cookie_consent', 'accepted');
      }, PLAYER);
      let answer = () => {};
      const asked = new Promise<void>((resolve) => (answer = resolve));
      await page.route('**/api/featured-stats*', async (route) => {
        await asked;
        await route.fallback();
      });
      await page.goto('/featured');
      await expect(page.getByText('Guess 1/6')).toBeVisible();
      answer();
      await expect(page.getByText('Solved in 3.')).toBeVisible();
      await expect(page.getByPlaceholder('Diagnosis...')).toHaveCount(0);
    });

    test('come back together with the daily’s stats, from the cookie', async ({ page }) => {
      await page.evaluate((hash) => {
        document.cookie = `radiordle_pid=${hash}; path=/`;
      }, PLAYER);
      await page.route('**/api/player-stats*', (route) =>
        route.fulfill({
          json: {
            gamesPlayed: 4, gamesWon: 3, currentStreak: 2, maxStreak: 3, guessDistribution: { 2: 3 },
            lastPlayedDay: getDayNumber() - 1, gameStates: [],
          },
        })
      );
      await page.goto('/about');
      await expect(page.getByText(DAILY_RESTORED)).toBeVisible();
      // The two don't wait for each other, so the Featured Cases can come back a moment after the message
      const saved = () => page.evaluate(() => ({
        hash: localStorage.getItem('radiordle_player_hash'),
        daily: JSON.parse(localStorage.getItem('radiordle_statistics')!),
        featured: JSON.parse(localStorage.getItem('radiordle_featured_statistics')!),
      }));
      await expect.poll(saved).toMatchObject({
        hash: PLAYER,
        daily: { gamesPlayed: 4, maxStreak: 3 },
        featured: { played: 3, won: 2, weeklyStreak: 2 },
      });
      await expect(page.getByText(FEATURED_RESTORED)).toHaveCount(0); // one message is enough
      expect(lookups.sort()).toEqual(['/api/featured-stats', '/api/player-stats']);
    });
  });
}
