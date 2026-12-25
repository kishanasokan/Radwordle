import { test, expect, type Page } from '@playwright/test';
import { FAKE_SUPABASE_URL } from '../fixtures/fakeSupabaseAddress';

/**
 * Coming back to a Featured Case (FEATURED_PLAN.md §3.5, §4.2): a refresh picks the game up where it was,
 * and a finished game is sent once. The streak rules are in __tests__/unit/featuredStorage.test.ts.
 */

const ANSWER = 'Invented diagnosis alpha';
const bubbles = (page: Page) => page.getByRole('list', { name: /^Clues and guesses/ }).locator('> li');
const input = (page: Page) => page.getByPlaceholder('Diagnosis...');
const results = (page: Page) => page.getByRole('dialog', { name: 'Featured Case results' });
const pictures = (page: Page) => page.getByRole('navigation', { name: 'Pictures' }).getByRole('button');
const stack = (page: Page) => page.getByRole('img', { name: /^CT Axial, image/ });

async function guess(page: Page, name: string) {
  await input(page).fill(name);
  await page.getByRole('button', { name: 'Submit' }).click();
}

/** Everything a refresh must bring back, as the player sees it. */
const onScreen = async (page: Page) => ({
  bubbles: await bubbles(page).allInnerTexts(),
  pictures: await pictures(page).allInnerTexts(),
  current: await page.locator('nav[aria-label="Pictures"]:visible [aria-current]').innerText(),
  picture: await page.locator('main [role="img"]').getAttribute('aria-label'),
  footer: await page.locator('footer').innerText(),
});

for (const { device, viewport } of [
  { device: 'desktop', viewport: { width: 1440, height: 900 } },
  { device: 'phone', viewport: { width: 390, height: 664 } },
]) {
  test.describe(`Coming back, ${device}`, () => {
    test.use({ viewport });

    /** The results sent to the database, and anything that broke. The page is first drawn without the saved game. */
    let sent: Record<string, unknown>[];
    let errors: string[];
    test.beforeEach(async ({ page }) => {
      sent = [];
      errors = [];
      page.on('request', (request) => {
        if (request.method() === 'POST' && request.url().startsWith(FAKE_SUPABASE_URL)) sent.push(request.postDataJSON());
      });
      page.on('console', (message) => {
        if (message.text().includes('Hydration failed')) errors.push(message.text());
      });
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(() => localStorage.setItem('radiordle_cookie_consent', 'accepted'));
      await page.goto('/featured');
      await expect(input(page)).toBeVisible();
    });
    test.afterEach(() => expect(errors).toEqual([]));

    test('a refresh in the middle of a game brings everything back, and nothing moves', async ({ page }) => {
      await stack(page).press('PageDown');
      await expect(stack(page)).toHaveAccessibleName(/image 51 of 120/);
      await guess(page, 'Femoral fracture');
      await guess(page, 'Invented diagnosis gamma');
      await expect(page.getByRole('img', { name: 'XR' })).toBeVisible();
      await pictures(page).first().click();
      await stack(page).press('PageUp');
      await stack(page).press('ArrowDown');
      await expect(stack(page)).toHaveAccessibleName(/image 42 of 120/);
      const before = await onScreen(page);
      expect(before.footer).toContain('Guess 3/6');

      await page.reload();
      await expect.poll(() => onScreen(page)).toEqual(before);
      expect(await page.locator('main .animate-nudge, main .animate-pop, main .animate-fill, main .animate-dot').count()).toBe(0);
      await expect(results(page)).toHaveCount(0);

      // The next guess goes on from there, and only what it changes moves
      await guess(page, 'Renal tumor');
      await expect(page.getByRole('img', { name: 'Pathology slide' })).toBeVisible();
      await expect(page.locator('main li.animate-nudge:visible')).toHaveCount(1);
      await expect(page.locator('main nav:visible .animate-dot')).toHaveCount(1);
      await page.reload();
      await expect(page.getByText('Guess 4/6')).toBeVisible();
      expect(sent).toEqual([]);
    });

    test('a refresh right after the last guess keeps the win, and it is sent once', async ({ page }) => {
      await guess(page, 'Femoral fracture');
      const request = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/rest/v1/featured_results'));
      await guess(page, ANSWER);
      await expect(page.getByText('Correct!')).toBeVisible();
      await (await request).response();

      await page.reload();
      await expect(results(page)).toContainText(/Solved in \d of 6/);
      await results(page).getByRole('button', { name: 'Close' }).click();
      await expect(page.getByText('Solved in 2.')).toBeVisible();
      await expect(input(page)).toHaveCount(0);
      const finished = await onScreen(page);
      expect(finished.bubbles.join()).toContain('Invented study description');

      // Also under the case's own address, and after a look around
      await pictures(page).nth(1).click();
      await expect(page.getByRole('img', { name: 'XR' })).toBeVisible();
      await page.goto('/featured/3');
      await expect(results(page)).toBeVisible();
      await results(page).getByRole('button', { name: 'Close' }).click();
      await expect(page.getByRole('img', { name: 'XR' })).toBeVisible();

      expect(sent).toEqual([
        {
          case_id: 'case-3',
          case_number: 3,
          won: true,
          guess_count: 2,
          stages_unlocked: 1,
          guesses: ['Femoral fracture', ANSWER],
          player_hash: expect.stringMatching(/^\w+-\w{10,}$/),
          played_live: true,
          is_first_solver: false,
          time_to_complete_seconds: expect.any(Number),
        },
      ]);
      const stats = await page.evaluate(() => JSON.parse(localStorage.getItem('radiordle_featured_statistics')!));
      expect(stats).toMatchObject({ played: 1, won: 1, distribution: [0, 1, 0, 0, 0, 0], weeklyStreak: 1, bestWeeklyStreak: 1 });
    });

    test('each case has its own game, and an older one doesn’t count for the streak', async ({ page }) => {
      await guess(page, 'Femoral fracture');
      await page.goto('/featured/1');
      await expect(page.getByText('Guess 1/6')).toBeVisible();
      await guess(page, ANSWER);
      await expect(results(page)).toBeVisible();
      await expect.poll(() => sent.length).toBe(1);
      expect(sent[0]).toMatchObject({ case_number: 1, won: true, played_live: false });
      const stats = await page.evaluate(() => JSON.parse(localStorage.getItem('radiordle_featured_statistics')!));
      expect(stats).toMatchObject({ played: 1, won: 1, weeklyStreak: 0 });
      await page.goto('/featured');
      await expect(page.getByText('Guess 2/6')).toBeVisible();
    });
  });
}
