import { test, expect, type Page } from '@playwright/test';
import { extractCorrectAnswer, submitGuess, waitForGameLoad } from '../fixtures/helpers';

/** From the daily to the Featured Case and back (FEATURED_PLAN.md §6.9, §6.10). The invented case 3 is this week's. */

const UNPLAYED = 'Featured Case #3, not played yet';
const button = (page: Page) => page.locator('header').getByRole('link', { name: /^Featured Case/ }).locator('visible=true');
const wipe = (page: Page) => page.getByTestId('featured-wipe');
const results = (page: Page) => page.getByRole('dialog', { name: 'Game results' });

/** Notes how the purple starts, because it is gone again within a second. */
async function watchWipe(page: Page) {
  await page.evaluate(() => {
    const seen: { from: string; to: string; color: string; ms: unknown }[] = [];
    Object.assign(window, { seen });
    document.addEventListener('animationstart', ({ target, animationName }) => {
      if (animationName !== 'wipe') return;
      const [animation] = (target as Element).getAnimations();
      const style = getComputedStyle(target as Element);
      const at = (time: number) => {
        animation.currentTime = time;
        return style.clipPath;
      };
      const now = animation.currentTime as number;
      seen.push({ from: at(0), to: at(550), color: style.backgroundColor, ms: animation.effect!.getComputedTiming().duration });
      animation.currentTime = now;
    });
  });
  return () => page.evaluate(() => (window as unknown as { seen: { from: string; to: string; color: string; ms: number }[] }).seen);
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

    test('the button covers the page in purple, opens the case, and the daily game is still there after', async ({ page }) => {
      await submitGuess(page, 'Femoral fracture');
      await expect(button(page)).toHaveAccessibleName(UNPLAYED);
      await expect(button(page)).toHaveText(device === 'phone' ? 'Featured' : 'Featured Case #3', { useInnerText: true });
      const seen = await watchWipe(page);
      const { x, y, width, height } = (await button(page).boundingBox())!;
      await button(page).click();
      await expect(page).toHaveURL('/featured');
      await expect(page.getByRole('heading', { name: 'Radiopaedia Featured Case · #3' })).toBeVisible();
      await expect(wipe(page)).toHaveCount(0);

      // From the middle of the button, over the whole window, in the colour the next page opens with
      const [{ from, to, color, ms }, ...rest] = await seen();
      expect(rest).toEqual([]);
      const [radius, left, top] = from.match(/[\d.]+/g)!.map(Number);
      expect(radius).toBe(0);
      expect(Math.abs(left - (x + width / 2))).toBeLessThan(1.5);
      expect(Math.abs(top - (y + height / 2))).toBeLessThan(1.5);
      expect(to).toMatch(/^circle\(150% /);
      expect(ms).toBe(550);
      expect(color).toBe(await page.getByTestId('entry-overlay').evaluate((e) => getComputedStyle(e).backgroundColor));

      await page.getByRole('link', { name: 'Daily puzzle' }).locator('visible=true').click();
      await expect(page).toHaveURL('/');
      await expect(page.getByText('You guessed Femoral fracture').locator('visible=true')).toBeVisible();
      await expect(button(page)).toHaveAccessibleName(UNPLAYED);
    });

    test('the dot is gone once the case is finished', async ({ page }) => {
      await button(page).click();
      await expect(page).toHaveURL('/featured');
      await page.getByPlaceholder('Diagnosis...').fill('Invented diagnosis alpha');
      await page.getByRole('button', { name: 'Submit' }).click();
      await page.getByRole('dialog', { name: 'Featured Case results' }).getByRole('button', { name: 'Close' }).click();
      await page.getByRole('link', { name: 'Daily puzzle' }).locator('visible=true').click();
      await expect(page).toHaveURL('/');
      await expect(button(page)).toHaveAccessibleName('Featured Case #3');
    });

    test('the results card leads to the case and to the archive', async ({ page }) => {
      await submitGuess(page, await extractCorrectAnswer(page));
      const toCase = results(page).getByRole('link', { name: 'Featured Case' });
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

    test('with reduced motion it goes there at once', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const seen = await watchWipe(page);
      await button(page).click();
      await expect(page).toHaveURL('/featured');
      expect(await seen()).toEqual([]);
    });

    test('a new tab opens the case and leaves the daily uncovered', async ({ page, context }) => {
      const [tab] = await Promise.all([context.waitForEvent('page'), button(page).click({ modifiers: ['ControlOrMeta'] })]);
      await expect(tab).toHaveURL('/featured');
      await expect(wipe(page)).toHaveCount(0);
      await expect(page).toHaveURL('/');
    });

    test('an archive day has the same button', async ({ page }) => {
      await page.goto('/archive/9');
      await expect(button(page)).toHaveAccessibleName(UNPLAYED);
      await button(page).press('Enter');
      await expect(page).toHaveURL('/featured');
    });
  });
}
