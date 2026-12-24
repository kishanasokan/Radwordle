import { test, expect, type Page } from '@playwright/test';
import { extractCorrectAnswer, getGuessCount, submitGuess, waitForGameLoad } from '../fixtures/helpers';

/** The daily game from 640px up (FEATURED_PLAN.md §11.4). */

const WRONG = ['Femoral fracture', 'Renal tumor', 'Tibial edema', 'Pleural hernia', 'Hepatic abscess'];
/** Shares words with every answer in fakeSupabase.mjs, so one of the two is always a close guess. */
const closeTo = (answer: string) => (answer.endsWith('alpha') ? 'Invented diagnosis gamma' : 'Invented diagnosis alpha');

const bubbles = (page: Page) => page.getByRole('list', { name: 'Your guesses and hints' }).getByRole('listitem');
const results = (page: Page) => page.getByRole('dialog', { name: 'Game results' });
const savedStats = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('radiordle_statistics') ?? 'null'));

/** Opens a page as a player who has already accepted the notice. Returns the answer. */
async function open(page: Page, path = '/') {
  await page.addInitScript(() => localStorage.setItem('radiordle_cookie_consent', 'accepted'));
  await page.goto(path);
  await waitForGameLoad(page);
  return extractCorrectAnswer(page);
}

/** Where everything that must stay still is. */
const layout = (page: Page) =>
  page.evaluate(() => {
    const box = (selector: string) => {
      const { x, y, width, height } = document.querySelector(selector)!.getBoundingClientRect();
      return [x, y, width, height].map(Math.round);
    };
    return {
      picture: box('[aria-label="Click to zoom image"]'),
      title: box('h2'),
      bubbles: box('ol'),
      pageHeight: document.documentElement.scrollHeight,
      scrolled: window.scrollY,
    };
  });

test.describe('Desktop', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test('a win on the first guess', async ({ page }) => {
    const answer = await open(page);
    await expect(bubbles(page)).toHaveText([/Make your first guess from the image/, /not reached/, /not reached/, /not reached/, /not reached/]);

    await submitGuess(page, answer);
    // Everything is saved at once. The results card waits for the bubble to land.
    expect(await savedStats(page)).toMatchObject({ gamesPlayed: 1, gamesWon: 1, guessDistribution: { 1: 1 } });
    await expect(results(page)).toBeHidden();
    await expect(bubbles(page).first()).toHaveText(new RegExp(`First guess, from the image.*You guessed ${answer}.*Correct`));
    await expect(page.getByText('Solved in 1.')).toBeVisible();

    await expect(results(page)).toBeVisible();
    // The hints that weren't needed can be read now
    await expect(bubbles(page).filter({ hasText: 'Invented hint' })).toHaveCount(4);
  });

  test('a win on the third guess, with a close guess, and nothing on the page moves', async ({ page }) => {
    const answer = await open(page);
    const before = await layout(page);
    expect(before.pageHeight).toBe(720);

    await submitGuess(page, WRONG[0]);
    await expect(bubbles(page).nth(0)).toHaveText(/You guessed Femoral fracture.*Incorrect/);
    await expect(bubbles(page).nth(1)).toHaveText(/Hint 1:.*Invented hint 1/);
    expect(await layout(page)).toEqual(before);

    await submitGuess(page, closeTo(answer));
    await expect(bubbles(page).nth(1)).toHaveText(/Invented hint 1.*You guessed Invented.*Close/);
    expect(await layout(page)).toEqual(before);

    await submitGuess(page, answer);
    await expect(bubbles(page).nth(2)).toHaveText(/Invented hint 2.*You guessed Invented.*Correct/);
    await expect(page.getByText('Solved in 3.')).toBeVisible();
    expect(await layout(page)).toEqual(before);
    await expect(results(page)).toBeVisible();
  });

  test('a loss', async ({ page }) => {
    const answer = await open(page);
    for (const name of WRONG) await submitGuess(page, name);

    await expect(page.getByText(`The answer was ${answer}.`)).toBeVisible();
    await expect(bubbles(page).filter({ hasText: 'Incorrect' })).toHaveCount(5);
    await expect(results(page)).toBeVisible();
    expect(await savedStats(page)).toMatchObject({ gamesPlayed: 1, gamesWon: 0, currentStreak: 0 });
  });

  test('a refresh in the middle of a game', async ({ page }) => {
    const answer = await open(page);
    await submitGuess(page, WRONG[0]);
    await submitGuess(page, closeTo(answer));
    await expect(bubbles(page).nth(2)).toHaveText(/Invented hint 2/);
    const before = await bubbles(page).allTextContents();

    await page.reload();
    await waitForGameLoad(page);
    await expect(bubbles(page)).toHaveText(before);
    expect(await getGuessCount(page)).toEqual({ current: 3, max: 5 });
    await expect(page.locator('ol [class*="animate-"]')).toHaveCount(0);
  });

  test('a refresh while the results card is on its way', async ({ page }) => {
    const sent: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().includes('/game_results')) sent.push(request.postData() ?? '');
    });
    const answer = await open(page);
    await submitGuess(page, answer);
    await expect.poll(() => sent.length).toBe(1);
    const before = await savedStats(page);
    expect(await results(page).count()).toBe(0);

    await page.reload();
    await expect(results(page)).toBeVisible();
    await expect(page.getByText('Solved in 1.')).toBeVisible();
    expect(await savedStats(page)).toEqual(before);
    expect(sent).toHaveLength(1);
  });

  test('View Results works during the wait, and the card opens only once', async ({ page }) => {
    const answer = await open(page);
    await submitGuess(page, answer);
    await page.getByRole('button', { name: 'View Results' }).click();
    await results(page).getByRole('button', { name: 'Close' }).click();
    await page.waitForTimeout(1100);
    await expect(results(page)).toBeHidden();
  });

  test('long hints scroll inside the list, with the newest in view', async ({ page }) => {
    await open(page, '/archive/20');
    const before = await layout(page);
    for (const name of WRONG.slice(0, 4)) await submitGuess(page, name);
    const newest = bubbles(page).nth(4);
    await expect(newest).toHaveText(/Invented hint 4/);
    await expect(newest).toBeInViewport({ ratio: 0.99 });
    expect(await layout(page)).toEqual(before);
    expect(await bubbles(page).evaluateAll((all) => all.every((b) => b.scrollHeight <= b.clientHeight))).toBe(true);
  });
});

for (const [width, height] of [[1024, 768], [1280, 720], [1440, 789], [1920, 1080]]) {
  test(`the game fits a ${width} × ${height} window`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, '/archive/12');
    const { picture, title, pageHeight } = await layout(page);
    expect(pageHeight).toBe(height);
    expect(picture[2]).toBe(picture[3]);
    // The guess bar ends where the picture does
    const bar = (await page.locator('button:has-text("Submit"):visible').boundingBox())!;
    expect(title[1]).toBeGreaterThanOrEqual(picture[1] - 1);
    expect(bar.y + bar.height).toBeLessThanOrEqual(picture[1] + picture[3]);

    // The scan layer only has room on wider windows
    const scan = page.getByTestId('scan-layer');
    if (width < 1330) await expect(scan).toBeHidden();
    else await expect(scan.getByText('Day 13')).toBeVisible();
  });
}

test('a tablet shows only the bubbles reached so far, and the newest stays in view', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await open(page);
  await expect(bubbles(page)).toHaveCount(1);

  for (const [i, name] of WRONG.slice(0, 4).entries()) {
    await submitGuess(page, name);
    await expect(bubbles(page)).toHaveCount(i + 2);
    const newest = (await bubbles(page).last().boundingBox())!;
    const label = (await page.getByText(`Guess ${i + 2} / 5`).first().boundingBox())!;
    expect(newest.y + newest.height).toBeLessThanOrEqual(label.y);
  }
});
