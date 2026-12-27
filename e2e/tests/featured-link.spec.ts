import { test, expect, type Locator, type Page } from '@playwright/test';
import { extractCorrectAnswer, submitGuess, waitForGameLoad } from '../fixtures/helpers';

/** From the daily to the Featured Case and back (FEATURED_PLAN.md §6.9, §6.10). The invented case 3 is this week's. */

const UNPLAYED = 'Featured Case, not played yet';
const mode = (page: Page) => page.locator('header').getByRole('button', { name: /^Mode/ });
/** The Featured Case in the Mode button's list. */
const button = (page: Page) => page.locator('header').getByRole('link', { name: /^Featured Case/ });
const back = (page: Page) => page.locator('header').getByRole('link', { name: 'Daily puzzle' }).locator('visible=true');
/** The circle that covers the page, and the colour that fades out after it. */
const cover = (page: Page) => page.getByTestId('wipe');
const results = (page: Page) => page.getByRole('dialog', { name: 'Game results' });
const pageColor = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);

interface Wipe {
  /** The circle's middle, and its radius at the start and at the end. */
  x: number;
  y: number;
  from: number;
  to: number;
  color: string;
  ms: number;
}

/** Notes how each circle grows, because it is gone again within a second. */
async function watchWipes(page: Page) {
  await page.evaluate(() => {
    const seen: Wipe[] = [];
    Object.assign(window, { seen });
    document.addEventListener('animationstart', ({ target, animationName }) => {
      if (animationName !== 'wipe') return;
      const circle = target as Element;
      const [animation] = circle.getAnimations();
      const ms = animation.effect!.getComputedTiming().duration as number;
      const now = animation.currentTime;
      const at = (time: number) => {
        animation.currentTime = time;
        return circle.getBoundingClientRect();
      };
      const from = at(0).width / 2;
      const { left, top, width } = at(ms);
      animation.currentTime = now;
      seen.push({ x: left + width / 2, y: top + width / 2, from, to: width / 2, color: getComputedStyle(circle).backgroundColor, ms });
    });
  });
  return () => page.evaluate(() => (window as unknown as { seen: Wipe[] }).seen);
}

/** Clicks the link and checks that one circle grew from its middle until it covered the window. */
async function followWipe(page: Page, link: Locator, url: string) {
  await link.hover(); // brings it into view
  // The results card rises in after a delay, and a link that is still waiting for it looks as if it stands still
  await link.evaluate((element) =>
    Promise.all(document.getAnimations().filter(({ effect }) => (effect as KeyframeEffect).target?.contains(element)).map(({ finished }) => finished))
  );
  const seen = await watchWipes(page);
  const box = (await link.boundingBox())!;
  await link.click();
  await expect(page).toHaveURL(url);
  await expect(cover(page)).toHaveCount(0);
  const [wipe, ...rest] = await seen();
  expect(rest).toEqual([]);
  const { width, height } = page.viewportSize()!;
  expect(Math.abs(wipe.x - (box.x + box.width / 2))).toBeLessThan(1.5);
  expect(Math.abs(wipe.y - (box.y + box.height / 2))).toBeLessThan(1.5);
  expect(wipe.from).toBe(0);
  expect(wipe.to).toBeGreaterThan(Math.hypot(Math.max(wipe.x, width - wipe.x), Math.max(wipe.y, height - wipe.y)));
  return wipe;
}

for (const { device, viewport } of [
  { device: 'desktop', viewport: { width: 1440, height: 900 } },
  { device: 'phone', viewport: { width: 390, height: 664 } },
]) {
  test.describe(`The way to the Featured Case, ${device}`, () => {
    test.use({ viewport });

    test.beforeEach(async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('radiordle_cookie_consent', 'accepted'));
      await page.goto('/');
      await waitForGameLoad(page);
    });

    test('purple covers the page and opens the case, navy leads back, and the daily game is still there', async ({ page }) => {
      await submitGuess(page, 'Femoral fracture');
      await expect(mode(page)).toHaveAccessibleName('Mode, new Featured Case');
      await mode(page).click();
      await expect(button(page)).toHaveAccessibleName(UNPLAYED);
      const there = await followWipe(page, button(page), '/featured');
      await expect(page.getByRole('heading', { name: 'Radiopaedia Featured Case · #3' })).toBeVisible();
      expect(there.color).toBe('rgb(58, 31, 107)');
      await expect(page.getByTestId('entry-overlay')).toHaveCount(0); // the wipe fades instead

      const home = await followWipe(page, back(page), '/');
      expect(home.color).toBe(await pageColor(page));
      expect([there.ms, home.ms]).toEqual([260, 260]);
      await expect(page.getByText('You guessed Femoral fracture').locator('visible=true')).toBeVisible();
      await expect(mode(page)).toHaveAccessibleName('Mode, new Featured Case');
    });

    test('the dot is gone once the case is finished', async ({ page }) => {
      await mode(page).click();
      await button(page).click();
      await expect(page).toHaveURL('/featured');
      await page.getByPlaceholder('Diagnosis...').fill('Invented diagnosis alpha');
      await page.getByRole('button', { name: 'Submit' }).click();
      await followWipe(page, page.getByRole('dialog', { name: 'Featured Case results' }).getByRole('link', { name: 'Daily puzzle' }), '/');
      await expect(mode(page)).toHaveAccessibleName('Mode');
      await submitGuess(page, await extractCorrectAnswer(page));
      await expect(results(page).getByRole('link', { name: /^Featured Case/ })).toHaveAccessibleName('Featured Case');
    });

    test('the results card leads to the case and to the archive', async ({ page }) => {
      await submitGuess(page, await extractCorrectAnswer(page));
      const toCase = results(page).getByRole('link', { name: UNPLAYED });
      const toArchive = results(page).getByRole('link', { name: 'Archive' });
      const learnMore = (await results(page).getByRole('link', { name: 'Learn More' }).boundingBox())!;
      const [left, right] = [(await toCase.boundingBox())!, (await toArchive.boundingBox())!];
      expect(left.y).toBeGreaterThan(learnMore.y + learnMore.height);
      expect(left.y).toBeCloseTo(right.y, 0);
      expect(left.x + left.width).toBeLessThan(right.x);
      expect(Math.min(left.height, right.height)).toBeGreaterThan(43.5);

      await toCase.click();
      await expect(page).toHaveURL('/featured');
      await page.goBack();
      await results(page).getByRole('link', { name: 'Archive' }).click();
      await expect(page).toHaveURL('/archive');
    });

    test('with reduced motion both ways are at once', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const seen = await watchWipes(page);
      await mode(page).click();
      await button(page).click();
      await expect(page).toHaveURL('/featured');
      await back(page).click();
      await expect(page).toHaveURL('/');
      expect(await seen()).toEqual([]);
    });

    test('a new tab opens the case and leaves the daily uncovered', async ({ page, context }) => {
      await mode(page).click();
      const [tab] = await Promise.all([context.waitForEvent('page'), button(page).click({ modifiers: ['ControlOrMeta'] })]);
      await expect(tab).toHaveURL('/featured');
      await expect(cover(page)).toHaveCount(0);
      await expect(page).toHaveURL('/');
    });

    test('an archive day has the same button', async ({ page }) => {
      await page.goto('/archive/9');
      await mode(page).press('Enter');
      await expect(button(page)).toHaveAccessibleName(UNPLAYED);
      await button(page).press('Enter');
      await expect(page).toHaveURL('/featured');
    });
  });
}
