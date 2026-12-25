import { expect, test, type Page } from '@playwright/test';
import { inventedLibrary } from '../../__tests__/fixtures/anatomy/inventedLibrary';
import { anatomyData, openAnatomy, startGame, structureOnScreen } from '../fixtures/anatomy';

/** Blitz, on invented scans (ANATOMY_PLAN.md §3). */

const choices = (page: Page) => page.getByRole('region', { name: 'Answer' }).getByRole('button');
const score = (page: Page) => page.getByRole('banner').getByText(/correct$/);

test.beforeEach(({ page }) => page.addInitScript(() => localStorage.setItem('radiordle_cookie_consent', 'accepted')));

async function start(page: Page) {
  await openAnatomy(page);
  await startGame(page, 'Blitz');
  await expect(page.getByText('Ready', { exact: true })).toBeVisible();
  await expect(page.getByText(/^(Ready|Set|Go!)$/)).toHaveCount(0);
  await expect(choices(page)).toHaveCount(4);
}

/** The name on a choice. */
const nameOf = (page: Page, i: number) => choices(page).nth(i).locator('span').nth(1).innerText();

/** Taps the right choice, or a wrong one, and waits for the next question. */
async function take(page: Page, isRight: boolean, withKey = false) {
  const before = await structureOnScreen(page);
  const shown = await Promise.all([0, 1, 2, 3].map((i) => nameOf(page, i)));
  const i = shown.findIndex((name) => (name === before.name) === isRight);
  if (withKey) await page.keyboard.press(String(i + 1));
  else await choices(page).nth(i).click();
  await expect(choices(page).nth(shown.indexOf(before.name))).toHaveAttribute('data-state', 'right');
  if (!isRight) await expect(choices(page).nth(i)).toHaveAttribute('data-state', 'wrong');
  await expect.poll(async () => (await structureOnScreen(page)).id).not.toBe(before.id);
  return before;
}

test('60 seconds of taps and keys: wrong ones go on, right ones add up', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.install();
  await start(page);
  await take(page, true);
  await take(page, true, true);
  await take(page, true);
  await expect(page.getByRole('heading', { name: '3 in a row!' })).toBeVisible();
  const missed = await take(page, false, true);
  await expect(page.getByRole('heading', { name: 'What’s highlighted?' })).toBeVisible();
  await take(page, true);
  await expect(score(page)).toContainText('4');
  await expect(page.getByRole('timer')).toHaveText(/^0:[0-5]\d$/);

  await page.clock.fastForward(60_000);
  await expect(page.getByRole('heading', { name: 'Time’s up!' })).toBeVisible();
  await expect(page.getByText('correct in 1 minute. Best 4')).toBeVisible();
  await expect(page.getByText(missed.name, { exact: true })).toBeVisible();
  expect(await anatomyData(page, 'bests')).toEqual({ 'blitz.all.any.1': 4 });
});

test('a second tap on the same question changes nothing', async ({ page }) => {
  await start(page);
  const { name } = await structureOnScreen(page);
  const shown = await Promise.all([0, 1, 2, 3].map((i) => nameOf(page, i)));
  const right = choices(page).nth(shown.indexOf(name));
  const wrong = choices(page).nth(shown.findIndex((other) => other !== name));
  await right.click();
  await wrong.click({ force: true, noWaitAfter: true });
  await expect(score(page)).toContainText('1');
  expect(Object.values(await anatomyData(page, 'counts'))).toEqual([[1, 1]]);
});

test('the next picture is here before the answer has finished showing', async ({ page }) => {
  await start(page);
  await expect(page.getByTestId('highlight')).toBeVisible();
  await page.waitForLoadState('networkidle');
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await take(page, true);
  await expect(page.getByTestId('highlight')).toBeVisible({ timeout: 150 });
  const next = await structureOnScreen(page);
  const { file } = inventedLibrary.marks.find(({ structure }) => structure === next.id)!;
  expect(asked.filter((url) => url.includes(file))).toEqual([]);
});

for (const [width, height] of [[320, 568], [390, 664], [390, 844], [768, 1024], [1100, 720], [1920, 1080]]) {
  test(`Blitz fits at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await start(page);
    const main = page.getByRole('main');
    expect(await main.evaluate((element) => [element.scrollWidth - element.clientWidth, element.scrollHeight - element.clientHeight])).toEqual([0, 0]);
    for (const box of await Promise.all((await choices(page).all()).map((choice) => choice.boundingBox()))) {
      expect(box!.height).toBeGreaterThanOrEqual(43.5);
      expect(box!.y + box!.height).toBeLessThanOrEqual(height);
    }
  });
}
