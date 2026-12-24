import { test, expect, type Locator, type Page } from '@playwright/test';
import { longTimePlayer, savePlayerData } from '../../__tests__/fixtures/playerData';
import { extractCorrectAnswer, submitGuess, waitForGameLoad } from '../fixtures/helpers';
import { getDayNumber, weekStart } from '../../lib/gameLogic';

/**
 * The popups that tell daily players about the Featured Case (FEATURED_PLAN.md §6.12). The invented
 * case 3 is this week's. __tests__/unit/useFeaturedPrompts.test.ts has every rule about when they show.
 */

const results = (page: Page) => page.getByRole('dialog', { name: 'Game results' });
const feature = (page: Page) => page.getByRole('dialog', { name: 'Radiopaedia Featured Case' });
const reminder = (page: Page) => page.getByRole('dialog', { name: 'This week’s Featured Case is here' });

/** Saves this on the device, and opens the daily. */
async function open(page: Page, saved: Record<string, unknown> = {}) {
  await page.goto('/favicon.png'); // same address as the site, without running its code
  await page.evaluate(savePlayerData, longTimePlayer(getDayNumber()));
  await page.evaluate((entries) => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, JSON.stringify(value));
  }, saved);
  await page.goto('/');
}

/** A player on a streak, whom last week's popup told about case 2. */
const REMINDED = {
  radiordle_featured_prompts: { featureSeen: true, lastReminderCase: 2, remindersOff: false },
  radiordle_featured_statistics: {
    played: 3, won: 3, distribution: [3, 0, 0, 0, 0, 0], weeklyStreak: 3, bestWeeklyStreak: 3, lastLiveSolvedRelease: weekStart(getDayNumber()) - 7,
  },
};

async function winToday(page: Page) {
  await waitForGameLoad(page);
  await submitGuess(page, await extractCorrectAnswer(page));
  await results(page).getByRole('button', { name: 'Close' }).click();
}

/** Everything is on the screen, or can be scrolled to, and is large enough to tap. */
async function expectFits(page: Page, popup: Locator) {
  await popup.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
  const { width, height } = page.viewportSize()!;
  const box = (await popup.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(15.5);
  expect(box.x + box.width).toBeLessThanOrEqual(width - 15.5);
  expect(box.y).toBeGreaterThanOrEqual(15.5);
  expect(box.y + box.height).toBeLessThanOrEqual(height - 15.5);
  for (const control of await popup.locator('a, button').all()) {
    await control.scrollIntoViewIfNeeded();
    await expect(control).toBeInViewport({ ratio: 0.99 }); // scrolling can stop a fraction of a pixel short
    expect((await control.boundingBox())!.height).toBeGreaterThan(43.5);
  }
  const sideways = await popup.evaluate((e) => [...e.querySelectorAll('p, h2, a, button')].filter((x) => x.scrollWidth > x.clientWidth + 1).length);
  expect(sideways).toBe(0);
}

for (const { device, viewport } of [
  { device: 'desktop', viewport: { width: 1280, height: 720 } },
  { device: 'phone', viewport: { width: 390, height: 664 } },
]) {
  test.describe(`Featured Case popups, ${device}`, () => {
    test.use({ viewport });

    test('after the daily, a returning player hears about the Featured Case once and can play it', async ({ page }) => {
      await open(page);
      await winToday(page);
      await expectFits(page, feature(page));
      await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(11, 19, 40)'); // the page behind stays navy

      // The strip moves, and its number moves with it
      const strip = page.getByTestId('preview-strip');
      await expect(strip.locator('.animate-strip')).toBeVisible();
      const number = () =>
        strip.evaluate((e) => {
          const line = e.querySelector('.animate-strip-count')!.parentElement!.getBoundingClientRect();
          return [...e.querySelectorAll('.animate-strip-count > span')].find((s) => Math.abs(s.getBoundingClientRect().top - line.top) < 2)?.textContent;
        });
      const first = await number();
      expect(first).toMatch(/^Im \d+\/120$/);
      await expect.poll(number).not.toBe(first);

      await feature(page).getByRole('link', { name: 'Play Featured Case #3' }).click();
      await expect(page).toHaveURL('/featured');
      await page.goto('/');
      await results(page).getByRole('button', { name: 'Close' }).click();
      await page.waitForTimeout(900);
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    test('the reminder comes on arrival, before the daily, and can be turned off', async ({ page }) => {
      await open(page, REMINDED);
      await expect(reminder(page)).toContainText('Case #3 is a new, challenging case from Radiopaedia, with scrollable imaging and clinical clues. You’re on a 3-week streak.');
      await expectFits(page, reminder(page));
      await reminder(page).getByRole('button', { name: 'Turn off weekly reminders' }).click();
      await expect(reminder(page).getByRole('button', { name: 'Weekly reminders off · Undo' })).toBeVisible();
      await expectFits(page, reminder(page));
      await reminder(page).getByRole('button', { name: 'Not now' }).click();
      await expect(reminder(page)).toBeHidden();
      const saved = () => page.evaluate(() => localStorage.getItem('radiordle_featured_prompts'));
      expect(await saved()).toBe('{"featureSeen":true,"lastReminderCase":3,"remindersOff":true}');

      // The daily goes on as always, and the popup doesn't come back after it
      await winToday(page);
      await page.waitForTimeout(900);
      await expect(page.getByRole('dialog')).toHaveCount(0);

      // The Stats popup turns the reminders back on
      if (device === 'phone') await page.getByRole('button', { name: 'Menu' }).click();
      await page.locator('button:has-text("Stats"):visible, button[aria-label="Stats"]:visible').first().click();
      const stats = page.getByRole('dialog', { name: 'Your statistics' });
      await stats.getByRole('button', { name: 'Featured Case' }).click();
      await stats.getByRole('switch', { name: 'Weekly reminders' }).click();
      await expect(stats.getByRole('switch', { name: 'Weekly reminders' })).toBeChecked();
      expect(await saved()).toBe('{"featureSeen":true,"lastReminderCase":3,"remindersOff":false}');
    });

    test('a player who starts typing right away gets the reminder after the daily', async ({ page }) => {
      // In the page itself, because a slow test could get to the guess box after the popup
      await page.addInitScript(() => {
        const timer = setInterval(() => {
          const guessBox = document.querySelector<HTMLInputElement>('input[placeholder="Diagnosis..."]');
          guessBox?.focus();
          if (guessBox) clearInterval(timer);
        }, 10);
      });
      await open(page, REMINDED);
      await waitForGameLoad(page);
      await page.waitForTimeout(900);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await winToday(page);
      await expect(reminder(page)).toBeVisible();
    });

    test('a double click beside the results, which closes them, doesn’t close the popup too', async ({ page }) => {
      await open(page);
      await waitForGameLoad(page);
      await submitGuess(page, await extractCorrectAnswer(page));
      await expect(results(page)).toBeVisible();
      await page.mouse.dblclick(8, 400);
      await expect(feature(page)).toBeVisible();
    });
  });
}

test('a first visit has no popup', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Got it' }).click();
  await winToday(page);
  await page.waitForTimeout(900);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('on the smallest phones the whole popup can be reached', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await open(page);
  await winToday(page);
  await expectFits(page, feature(page));
});

test('the strip stands still for a player who asked for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await winToday(page);
  await expect(page.getByTestId('preview-strip').locator('.animate-strip')).toHaveCSS('animation-play-state', 'paused');
  await expect(page.getByTestId('preview-strip').locator('.animate-strip-count')).toHaveCSS('animation-play-state', 'paused');
});
