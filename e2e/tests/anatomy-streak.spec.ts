import { expect, test, type Page } from '@playwright/test';
import { inventedLibrary } from '../../__tests__/fixtures/anatomy/inventedLibrary';
import { anatomyData, answerRight, box, openAnatomy, startGame, structureOnScreen } from '../fixtures/anatomy';

/** Streak, on invented scans (ANATOMY_PLAN.md §3). */

const header = (page: Page) => page.getByRole('banner');

test.beforeEach(({ page }) => page.addInitScript(() => localStorage.setItem('radiordle_cookie_consent', 'accepted')));

test('a run ends at the first wrong answer, and the best is kept for these filters', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAnatomy(page);
  await expect(page.getByRole('button', { name: 'Streak Keep it going Best 0' })).toBeVisible();
  await startGame(page, 'Streak');
  await expect(page.getByRole('button', { name: 'Show the answer' })).toHaveCount(0);
  for (let i = 0; i < 3; i++) await answerRight(page);
  await expect(header(page)).toContainText('New best!');
  await expect(page.getByRole('complementary', { name: 'Beat your best' })).toContainText('New best!');
  await expect(page.getByRole('complementary', { name: 'Beat your best' })).toContainText('Taller than a fridge');

  // Saved already, in case the page closes
  expect(await anatomyData(page, 'bests')).toEqual({ 'streak.all.any.0': 3 });
  await box(page).fill('xqzw jjk');
  await box(page).press('Enter');
  await expect(page.getByText(/It’s the/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Streak over' })).toBeVisible();
  await expect(page.getByText('in a row. Best 3')).toBeVisible();

  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(header(page)).toContainText('Best 3');
  await expect(page.getByText('4 more to beat 3')).toBeVisible();
  await answerRight(page);
  await page.getByRole('button', { name: 'Stop and go back' }).click();
  await expect(page.getByText('in a row. Best 3')).toBeVisible();
  await page.getByRole('button', { name: 'Anatomy menu' }).click();
  await expect(page.getByRole('button', { name: 'Streak Keep it going Best 3' })).toBeVisible();
  await page.getByRole('button', { name: 'Hard', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Streak Keep it going Best 0' })).toBeVisible();
});

test('Enter goes on at once, but not when it is pressed twice by accident', async ({ page }) => {
  await openAnatomy(page);
  await startGame(page, 'Streak');
  await box(page).fill('xqzw jjk');
  await box(page).press('Enter');
  await box(page).press('Enter');
  await expect(page.getByText(/It’s the/)).toBeVisible();
  await page.waitForTimeout(350);
  await expect(page.getByText(/It’s the/)).toBeVisible();
  await box(page).press('Enter');
  await expect(page.getByRole('heading', { name: 'Streak over' })).toBeVisible({ timeout: 700 });
});

test('Learn Anatomy in the Mode menu goes from the score back to the menu', async ({ page }) => {
  await openAnatomy(page);
  await startGame(page, 'Streak');
  await answerRight(page);
  await page.getByRole('button', { name: 'Stop and go back' }).click();
  await expect(page.getByText('in a row. Best 1')).toBeVisible();
  await page.getByRole('button', { name: /^Mode/ }).click();
  await page.getByRole('link', { name: 'Learn Anatomy' }).click();
  await expect(page.getByRole('heading', { name: /^Learn Anatomy/ })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Modes' })).toHaveCount(0);
});

for (const width of [360, 1366]) test(`yellow never ends a run, however often, at ${width}px`, async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width, height: 768 });
  await openAnatomy(page);
  await startGame(page, 'Streak');
  let score = 0;
  let closeOnes = 0;
  // Every structure with a close list gets each of its close names first
  while (closeOnes < 5) {
    const { close } = await structureOnScreen(page);
    const { y } = (await box(page).boundingBox())!;
    for (const [id, why] of close) {
      await box(page).fill(inventedLibrary.structures.find((structure) => structure.id === id)!.name);
      await box(page).press('Enter');
      await expect(page.getByRole('status').getByText({ broad: /^Too broad/, part: /^(Too narrow|Right spot)/, near: /^(Nearby|Almost|Close)/ }[why])).toBeVisible();
      // The message has room, so nothing below it moves
      expect(Math.abs((await box(page).boundingBox())!.y - y)).toBeLessThan(1);
      closeOnes++;
    }
    await answerRight(page);
    score++;
    await expect(header(page)).toContainText(`${score}in a row`);
  }
});

for (const [width, height] of [[320, 568], [390, 844], [390, 460], [768, 1024], [1100, 720], [1920, 1080]]) {
  test(`Streak fits at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openAnatomy(page);
    await startGame(page, 'Streak');
    await expect(page.getByTestId('arrow')).toBeVisible();
    const main = page.getByRole('main');
    expect(await main.evaluate((element) => [element.scrollWidth - element.clientWidth, element.scrollHeight - element.clientHeight])).toEqual([0, 0]);
    const buttons = await page.getByRole('button', { name: /^(Enter|Stop and go back|Highlight.*)$/ }).evaluateAll((all) => all.map((one) => one.getBoundingClientRect().height));
    expect(Math.min(...buttons)).toBeGreaterThanOrEqual(43.5);
  });
}
