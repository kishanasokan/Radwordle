import { test, expect, type Page } from '@playwright/test';
import { chooseSystem, getInput, getSubmitButton, systemField, waitForGameLoad } from '../fixtures/helpers';
import { FAKE_SUPABASE_URL } from '../fixtures/fakeSupabaseAddress';
import { dayKey, longTimePlayer, readPlayerData, savePlayerData, type PlayerData } from '../../__tests__/fixtures/playerData';
import { getDayNumber } from '../../lib/gameLogic';
import { ORGAN_SYSTEMS } from '../../lib/organSystems';

/** The random puzzle button and the organ systems of the archive (plan §10). */

const today = getDayNumber();

async function getDaysOf(system: string): Promise<number[]> {
  const rows: { day_number: number; system: string }[] = await (await fetch(`${FAKE_SUPABASE_URL}/rest/v1/rpc/archive_systems`)).json();
  return rows.filter((row) => row.system === system).map((row) => row.day_number);
}

/** Opens the archive as a long-time player. */
async function open(page: Page): Promise<PlayerData> {
  await page.goto('/favicon.png'); // same address as the site, without running its code
  const player = longTimePlayer(today);
  await page.evaluate(savePlayerData, player);
  await page.goto('/archive');
  await expect(page.locator('button[aria-label^="Endocrine, "]')).toBeEnabled();
  return player;
}

const button = (page: Page, name: string) => page.locator(`button:has-text("${name}"):visible`);
const dayOf = (page: Page) => Number(new URL(page.url()).pathname.match(/^\/archive\/(\d+)$/)?.[1]);

async function guess(page: Page, name: string) {
  await getInput(page).fill(name);
  await page.keyboard.press('Escape');
  await getSubmitButton(page).click();
}

for (const { device, viewport } of [
  { device: 'desktop', viewport: { width: 1280, height: 720 } },
  { device: 'phone', viewport: { width: 390, height: 844 } },
]) {
  test.describe(device, () => {
    test.use({ viewport });

    test('plays random puzzles of one system, which count as archive puzzles only', async ({ page }) => {
      const before = await open(page);
      const finishedBefore = new Set(Object.keys(before.localStorage));
      const cardiovascular = await getDaysOf('Cardiovascular');

      await chooseSystem(page, 'Cardiovascular');
      await button(page, 'Random cardiovascular puzzle').click();
      await page.waitForURL(/\/archive\/\d+$/);
      await waitForGameLoad(page);
      const first = dayOf(page);
      expect(cardiovascular).toContain(first);
      expect(finishedBefore).not.toContain(dayKey(first));

      // Nothing on the page gives the system away
      const text = await page.locator('body').innerText();
      for (const system of ORGAN_SYSTEMS) expect(text).not.toMatch(new RegExp(`\\b${system}\\b`));

      await guess(page, (await (await page.request.get(`/archive/${first}`)).text()).match(/\\"answer\\":\\"([^\\]+)/)![1]);
      await expect(page.getByRole('dialog', { name: 'Game results' })).toBeVisible();
      await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), dayKey(first))).toContain('isFirstSolver');

      const after: PlayerData = await page.evaluate(readPlayerData);
      expect(JSON.parse(after.localStorage.radiordle_archive_statistics)).toEqual({ gamesPlayed: 3, gamesWon: 2, guessDistribution: { 1: 1, 2: 1 } });
      // As on the live site, an archive guess adds to the average guess time. Nothing else of the daily's moves
      const daily = ({ localStorage }: PlayerData) => {
        const { totalGuessTime, totalGuessCount, ...rest } = JSON.parse(localStorage.radiordle_statistics);
        return { rest, hasTime: totalGuessTime > 0 && totalGuessCount > 0 };
      };
      expect(daily(after)).toEqual(daily(before));
      const allowed = ['radiordle_archive_statistics', 'radiordle_statistics', dayKey(first)];
      for (const key of new Set([...Object.keys(before.localStorage), ...Object.keys(after.localStorage)])) {
        if (!allowed.includes(key)) expect(after.localStorage[key], key).toBe(before.localStorage[key]);
      }

      // A double click still opens one puzzle, with a new game
      await button(page, 'Another cardiovascular puzzle').dblclick();
      await page.waitForURL((url) => url.pathname !== `/archive/${first}`);
      const second = dayOf(page);
      expect(cardiovascular).toContain(second);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.getByText('Guess 1 / 5').first()).toBeVisible();
      await guess(page, 'Femoral fracture');
      const saved = await page.evaluate((keys) => keys.map((key) => JSON.parse(localStorage.getItem(key)!).guesses.length), [dayKey(first), dayKey(second)]);
      expect(saved).toEqual([1, 1]);

      // On the way back it is still chosen
      await page.goBack();
      await page.waitForURL(`/archive/${first}`);
      await page.goBack();
      if (device === 'phone') {
        await expect(systemField(page)).toHaveText(/Cardiovascular$/);
        await systemField(page).click();
      }
      const option = page.locator('button[aria-label^="Cardiovascular, "]:visible');
      await expect(option).toHaveAttribute('aria-pressed', 'true');
      const finished = cardiovascular.filter((day) => day === first || JSON.parse(before.localStorage[dayKey(day)] ?? '{}').isComplete);
      await expect(option).toContainText(`${finished.length}/${cardiovascular.length}`);
    });
  });
}

test('the system of an unsolved puzzle is not in the page source', async ({ page, request }) => {
  await open(page);
  const [day] = (await getDaysOf('Endocrine')).slice(10);
  await expect(page.locator(`a[href="/archive/${day}"]`).first()).toHaveAttribute('aria-label', /, not played$/);

  expect(await (await request.get(`/archive/${day}`)).text()).not.toContain('Endocrine');
  // The archive has the ten names to choose from, once in the sidebar and once on phones, and that is all
  const source = await (await request.get('/archive')).text();
  expect(source.match(/Endocrine/g)?.length).toBe(await page.locator('button:has-text("Endocrine")').count() * 2);
  expect(source).not.toContain('archive_systems');
});
