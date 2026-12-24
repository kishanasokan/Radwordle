import { test, expect, type Page } from '@playwright/test';
import { longTimePlayer, readPlayerData, savePlayerData } from '../../__tests__/fixtures/playerData';
import { getDayNumber, weekStart } from '../../lib/gameLogic';
import { chooseSystem, countAsOwnVisitor, systemField } from '../fixtures/helpers';

/** The archive page (plan §6.11). The made-up data has three Featured Cases: this week's is #3. */

const today = getDayNumber();
const thisWeek = weekStart(today);

const finishedCase = (releaseDay: number, guesses: number, won: boolean) =>
  JSON.stringify({
    releaseDay,
    guesses: Array.from({ length: guesses }, (_, i) => ({ name: `Guess ${i}`, result: won && i === guesses - 1 ? 'correct' : 'incorrect' })),
    startedAt: 0,
    startedDay: releaseDay,
    finished: true,
    won,
    slices: {},
  });

/** Opens the archive as a long-time player who solved case 2 and missed case 1. */
async function open(page: Page) {
  await countAsOwnVisitor(page);
  await page.goto('/favicon.png'); // same address as the site, without running its code
  await page.evaluate(savePlayerData, longTimePlayer(today));
  await page.evaluate(
    ([two, one, stats]) => {
      localStorage.setItem('radiordle_featured_case_2', two);
      localStorage.setItem('radiordle_featured_case_1', one);
      localStorage.setItem('radiordle_featured_statistics', stats);
    },
    [
      finishedCase(thisWeek - 7, 3, true),
      finishedCase(thisWeek - 14, 6, false),
      JSON.stringify({ played: 2, won: 1, distribution: [0, 0, 1, 0, 0, 0], weeklyStreak: 1, bestWeeklyStreak: 1, lastLiveSolvedRelease: thisWeek - 7 }),
    ]
  );
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    // The seeded data has one game that can't be read, which is reported and skipped
    if (message.type() === 'error' && !message.text().startsWith('Error reading game state')) errors.push(message.text());
  });
  await page.goto('/archive', { waitUntil: 'networkidle' });
  return errors;
}

const filter = (page: Page, name: string) => page.locator(`button:text-is("${name}"):visible`);

/** Links and buttons that are cut off, too small to tap or on top of each other. */
const findProblems = (page: Page, selector = 'main a, main button, aside a, aside button, [role=group] button') =>
  page.evaluate(async (selector) => {
    // The calendar's columns slide when the filter changes
    await Promise.all(document.getAnimations().map((animation) => animation.finished));
    const controls = [...document.querySelectorAll<HTMLElement>(selector)]
      .filter((control) => control.offsetParent)
      .map((control) => ({ name: control.getAttribute('aria-label') ?? control.textContent, box: control.getBoundingClientRect(), control }));
    const problems = document.documentElement.scrollWidth > innerWidth ? ['the page scrolls sideways'] : [];
    controls.forEach(({ name, box, control }, i) => {
      if (box.left < 0 || box.right > innerWidth || control.scrollWidth > control.clientWidth + 1) problems.push(`${name} is cut off`);
      if (box.height < 43.5 || box.width < 35) problems.push(`${name} is ${box.width} by ${box.height}`);
      const next = controls[i + 1]?.box;
      if (next && Math.abs(next.top - box.top) < 2 && next.left < box.right - 0.5 && next.right > box.left) problems.push(`${name} overlaps the next one`);
    });
    return problems;
  }, selector);

for (const [width, height] of [[1920, 1080], [1440, 900], [1280, 720], [1024, 768], [768, 1024], [390, 844], [360, 640]]) {
  test(`everything fits at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const errors = await open(page);
    for (const name of ['Daily', 'Featured Case', 'All']) {
      await filter(page, name).click();
      expect(await findProblems(page), name).toEqual([]);
    }
    if (width >= 1280) expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(height);
    if (width < 1024) {
      // Open, the list covers the page, so only its own buttons count
      await systemField(page).click();
      expect(await findProblems(page, '[aria-label="Organ system"] button'), 'with the list open').toEqual([]);
      await systemField(page).click();
    }
    await chooseSystem(page, 'Cardiovascular');
    expect(await findProblems(page), 'with a system chosen').toEqual([]);
    if (width >= 1280) expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(height);
    expect(errors).toEqual([]);
  });
}

test.describe('desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('shows how every game went, two months at a time', async ({ page }) => {
    await open(page);
    const yesterday = page.locator(`a[href="/archive/${today - 1}"]:visible`);
    await expect(yesterday).toHaveClass(/bg-success/);
    await expect(yesterday).toHaveAccessibleName(/, won\b/);
    // The long-time player: 40 dailies and 2 archive games, of which 2 were lost
    await expect(page.getByText(`42/${today + 1}`, { exact: true })).toBeVisible();
    await expect(page.getByText('95% won · streak 17')).toBeVisible();
    await expect(page.getByText('1 solved · weekly streak 1')).toBeVisible();
    await expect(page.locator('main:visible h2')).toHaveCount(2);

    await page.getByRole('button', { name: 'December 2025' }).click();
    await expect(page.locator('main:visible h2')).toHaveText(['December 2025', 'January 2026']);
    await expect(page.locator('a[href="/archive/5"]:visible')).toHaveAccessibleName('Day 6, January 3, 2026, won');
    await expect(page.locator('a[href="/archive/6"]:visible')).toHaveAccessibleName('Day 7, January 4, 2026, lost');
  });

  test('slides the days into thin strips, and at once for players who turned motion off', async ({ page }) => {
    await open(page);
    const slides = () => page.evaluate(() => document.getAnimations().filter((a) => (a as CSSTransition).transitionProperty === 'grid-template-columns').length);
    const choose = async (name: string) => {
      // In the same frame, before the slide can end
      await filter(page, name).evaluate((button: HTMLElement) => button.click());
      return slides();
    };
    expect(await choose('Featured Case')).toBeGreaterThan(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await choose('All')).toBe(0);
  });

  test('opens a day, and is still on the same months on the way back', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'December 2025' }).click();
    await page.locator('a[href="/archive/9"]:visible').click();
    await expect(page).toHaveURL('/archive/9');
    await page.getByRole('link', { name: 'Archive' }).click();
    await expect(page.locator('main:visible h2')).toHaveText(['December 2025', 'January 2026']);
  });

  test('opens a Featured Case from its tile and this week’s from the header', async ({ page }) => {
    await open(page);
    await page.getByRole('link', { name: 'Featured Case #3', exact: true }).click();
    await expect(page).toHaveURL('/featured');
    await page.goto('/archive');
    await page.locator('a[href="/featured/2"]:visible').first().click();
    await expect(page).toHaveURL('/featured/2');
  });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('lists every week, with the filter always in reach', async ({ page }) => {
    await open(page);
    const weeks = page.getByTestId('archive-weeks');
    await expect(page.getByRole('heading', { name: 'Archive' })).toHaveCount(1);
    await expect(weeks.getByRole('link', { name: /^Day / })).toHaveCount(today + 1);
    await expect(weeks.getByRole('link', { name: /Featured Case/ })).toHaveText([/#3\s*Play$/, /#2\s*3\/6$/, /#1\s*Missed$/]);

    await weeks.locator('a[href="/archive/0"]').scrollIntoViewIfNeeded();
    await filter(page, 'Featured Case').click();
    await expect(weeks.getByRole('link')).toHaveCount(3);
    await expect(weeks.getByRole('link').first()).toBeInViewport();
  });
});

test('changes nothing on the device', async ({ page }) => {
  await open(page);
  const before = await page.evaluate(readPlayerData);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const name of ['Daily', 'Featured Case', 'All']) await filter(page, name).click();
  }
  await page.setViewportSize({ width: 1440, height: 844 });
  await page.getByRole('button', { name: 'Earlier months' }).click();
  await page.getByRole('button', { name: 'Later months' }).click();
  expect(await page.evaluate(readPlayerData)).toEqual(before);
});
