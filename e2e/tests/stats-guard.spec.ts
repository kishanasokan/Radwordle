import { test, expect, type Page } from '@playwright/test';
import { answerRight, box, openAnatomy, startGame, startSet } from '../fixtures/anatomy';
import { countAsOwnVisitor, extractCorrectAnswer, getInput, getSubmitButton, waitForGameLoad } from '../fixtures/helpers';
import { FAKE_SUPABASE_URL } from '../fixtures/fakeSupabaseAddress';
import {
  ARCHIVE_LOST_DAY,
  ARCHIVE_WON_DAY,
  PLAYER_HASH,
  dayKey,
  longTimePlayer,
  readPlayerData,
  savePlayerData,
  type PlayerData,
} from '../../__tests__/fixtures/playerData';
import { getDayNumber } from '../../lib/gameLogic';

/**
 * The stats guard in a real browser: a long-time player uses the whole site, and every key they
 * already had must stay the same, byte for byte, unless that step is the daily or archive game that
 * updates it. __tests__/statsGuard.test.tsx checks the exact new values.
 */

const PAGES = ['/', '/archive', '/featured', '/featured/1', '/about', '/privacy', '/install'];

const statistics = (player: PlayerData) => JSON.parse(player.localStorage.radiordle_statistics);

/** The player's data without the keys that this step is allowed to change. */
function without(player: PlayerData, ...keys: string[]): PlayerData {
  const localStorage = { ...player.localStorage };
  for (const key of keys) delete localStorage[key];
  return { ...player, localStorage };
}

async function expectUnchanged(page: Page, expected: PlayerData) {
  expect(await page.evaluate(readPlayerData)).toEqual(expected);
}

/** Opens a page and waits until it has gone quiet, so anything it saves on load has been saved. */
async function visit(page: Page, path: string) {
  await page.goto(path, { waitUntil: 'networkidle' });
}

async function guess(page: Page, name: string) {
  await getInput(page).fill(name);
  await page.keyboard.press('Escape');
  await getSubmitButton(page).click();
}

async function openAndClosePopups(page: Page, isPhone: boolean) {
  const closePopup = async (title: string, button: string) => {
    const dialog = page.getByRole('dialog', { name: title });
    await dialog.getByRole('button', { name: button, exact: true }).click();
    await expect(dialog).toBeHidden();
  };
  const openFromBar = async (name: string) => {
    if (isPhone) await page.getByRole('button', { name: 'Menu' }).click();
    await page.locator(`button:has-text("${name}"):visible, button[aria-label="${name}"]:visible`).first().click();
  };

  await openFromBar('Stats');
  await closePopup('Your statistics', 'Close');
  await openFromBar('Feedback');
  await closePopup('Send feedback', 'Cancel');
  await page.getByRole('button', { name: 'Click to zoom image' }).click();
  await closePopup('Zoomed image view', 'Close');
}

for (const { device, viewport } of [
  { device: 'desktop', viewport: { width: 1280, height: 720 } },
  { device: 'phone', viewport: { width: 390, height: 844 } },
]) {
  test.describe(`Stats guard, ${device}`, () => {
    test.use({ viewport });

    test('a long-time player keeps everything', async ({ page }) => {
      // It opens every page twice and waits for all their pictures, which the dev server draws one by one.
      // On a slow GitHub runner that alone can take 2 minutes.
      test.setTimeout(240_000);
      const isPhone = device === 'phone';
      const today = getDayNumber();
      const seeded = longTimePlayer(today);

      // Whatever the site sends to the database. Only a finished game may be sent.
      const writes: { url: string; body: Record<string, unknown> }[] = [];
      page.on('request', (request) => {
        // This player hasn't connected their devices, so nothing goes to sync
        if (request.url().includes('/api/sync')) writes.push({ url: request.url(), body: {} });
        if (request.url().startsWith(FAKE_SUPABASE_URL) && !['GET', 'HEAD', 'OPTIONS'].includes(request.method())) {
          writes.push({ url: request.url(), body: request.postDataJSON() });
        }
      });

      await countAsOwnVisitor(page);
      await test.step('save the earlier history', async () => {
        await page.goto('/favicon.png'); // same address as the site, without running its code
        await page.evaluate(savePlayerData, seeded);
        await expectUnchanged(page, seeded);
      });

      await test.step('visiting every page and popup changes nothing', async () => {
        for (const path of PAGES) await visit(page, path);
        await page.goto('/');
        await waitForGameLoad(page);
        // Proof that the site is running on the made-up data, not on a real database.
        expect(await extractCorrectAnswer(page)).toMatch(/^Invented diagnosis/);
        await openAndClosePopups(page, isPhone);

        for (const day of [ARCHIVE_WON_DAY, ARCHIVE_LOST_DAY]) {
          await page.goto(`/archive/${day}`);
          const results = page.getByRole('dialog', { name: 'Game results' });
          await results.getByRole('button', { name: 'Close' }).click();
          await page.locator('button:has-text("View Results"):visible').click();
          await expect(results).toBeVisible();
        }

        await page.goto('/about');
        for (const name of ['Privacy Policy', 'Terms of Service']) {
          await page.getByRole('button', { name }).click();
          await page.getByRole('button', { name: 'Close' }).click();
        }
        await expectUnchanged(page, seeded);
        expect(writes).toEqual([]);
      });

      const afterDaily = await test.step("winning today's daily changes only today and the daily stats", async () => {
        await page.goto('/');
        await waitForGameLoad(page);
        const answer = await extractCorrectAnswer(page);
        await guess(page, 'Femoral fracture');
        await guess(page, answer);
        await expect(page.getByRole('dialog', { name: 'Game results' })).toBeVisible();
        await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), dayKey(today))).toContain('isFirstSolver');

        const player: PlayerData = await page.evaluate(readPlayerData);
        expect(without(player, 'radiordle_statistics', dayKey(today))).toEqual(without(seeded, 'radiordle_statistics'));
        expect(statistics(player)).toEqual({
          gamesPlayed: 41,
          gamesWon: 40,
          currentStreak: 18,
          maxStreak: 22,
          guessDistribution: { 1: 10, 2: 10, 3: 10, 4: 5, 5: 5 },
          lastPlayedDay: today,
          totalGuessTime: expect.any(Number),
          totalGuessCount: 119,
        });
        expect(statistics(player).totalGuessTime).toBeGreaterThan(statistics(seeded).totalGuessTime);

        expect(writes).toHaveLength(1);
        expect(new URL(writes[0].url).pathname).toBe('/rest/v1/game_results');
        expect(writes[0].body).toMatchObject({
          puzzle_number: today + 1,
          won: true,
          guess_count: 2,
          hints_used: 1,
          player_hash: PLAYER_HASH,
        });
        return player;
      });

      await test.step('the popup about the Featured Case, after the results, changes nothing the daily has', async () => {
        await page.getByRole('dialog', { name: 'Game results' }).getByRole('button', { name: 'Close' }).click();
        const popup = page.getByRole('dialog', { name: 'Radiopaedia Featured Case' });
        await popup.getByRole('button', { name: 'Not now' }).click();
        await expect(popup).toBeHidden();
        await expectUnchanged(page, afterDaily);
        expect(writes).toHaveLength(1);
      });

      const afterArchive = await test.step('winning an archive day changes only that day, the archive stats and the guess time', async () => {
        const day = 9;
        await page.goto(`/archive/${day}`);
        await waitForGameLoad(page);
        await guess(page, await extractCorrectAnswer(page));
        await expect(page.getByRole('dialog', { name: 'Game results' })).toBeVisible();
        await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), dayKey(day))).toContain('isFirstSolver');

        const player: PlayerData = await page.evaluate(readPlayerData);
        const mayChange = ['radiordle_statistics', 'radiordle_archive_statistics'];
        expect(without(player, ...mayChange, dayKey(day))).toEqual(without(afterDaily, ...mayChange));
        expect(player.localStorage.radiordle_archive_statistics).toBe(
          '{"gamesPlayed":3,"gamesWon":2,"guessDistribution":{"1":1,"2":1}}'
        );
        // The live site adds archive guesses to the average guess time. Nothing else here may move.
        expect(statistics(player)).toEqual({
          ...statistics(afterDaily),
          totalGuessTime: expect.any(Number),
          totalGuessCount: 120,
        });
        expect(writes).toHaveLength(2);
        return player;
      });

      await test.step('going to the Featured Case from the results card and finishing it changes nothing the daily has', async () => {
        await page.goto('/');
        await page.getByRole('dialog', { name: 'Game results' }).getByRole('link', { name: 'Featured Case' }).click();
        await expect(page).toHaveURL('/featured');
        await guess(page, 'Femoral fracture');
        await guess(page, 'Invented diagnosis alpha');
        await expect(page.getByRole('dialog', { name: 'Featured Case results' })).toBeVisible();
        await expect.poll(() => writes.length).toBe(3);

        await expectUnchanged(page, afterArchive);
        const ownKeys = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('radiordle_featured_')));
        expect(ownKeys.sort()).toEqual([
          'radiordle_featured_case_3', 'radiordle_featured_looked_up', 'radiordle_featured_prompts', 'radiordle_featured_statistics',
        ]);
        expect(new URL(writes[2].url).pathname).toBe('/rest/v1/featured_results');
        expect(writes[2].body).toMatchObject({ case_number: 3, won: true, guess_count: 2, player_hash: PLAYER_HASH });
      });

      await test.step('playing Learn Anatomy only writes its own keys, and sends nothing', async () => {
        await openAnatomy(page);
        await startSet(page, 'Upper abdomen');
        await answerRight(page);
        await box(page).fill('xqzw jjk');
        await box(page).press('Enter');
        await page.getByRole('button', { name: 'Next', exact: true }).click();
        await page.getByRole('button', { name: 'Highlight' }).click();
        await page.getByRole('button', { name: /^End/ }).click();
        await expect(page.getByRole('heading', { name: 'Nice session!' })).toBeVisible();
        await page.getByRole('button', { name: 'Anatomy menu' }).click();
        await startGame(page, 'Streak');
        await answerRight(page);
        await page.getByRole('button', { name: 'Stop and go back' }).click();
        await expect(page.getByRole('heading', { name: 'Streak over' })).toBeVisible();

        await expectUnchanged(page, afterArchive);
        const ownKeys = await page.evaluate(() => Object.keys(localStorage).filter((key) => /anatomy/i.test(key)));
        expect(ownKeys.sort()).toEqual(['radiordle_anatomy_bests', 'radiordle_anatomy_counts', 'radiordle_anatomy_settings']);
        expect(writes).toHaveLength(3);
      });

      await test.step('visiting every page and popup again changes nothing', async () => {
        for (const path of PAGES) await visit(page, path);
        await page.goto('/');
        await page.getByRole('dialog', { name: 'Game results' }).getByRole('button', { name: 'Close' }).click();
        await openAndClosePopups(page, isPhone);
        await expectUnchanged(page, afterArchive);
        expect(writes).toHaveLength(3);
      });
    });
  });
}
