import { test, expect, type Page } from '@playwright/test';
import { extractCorrectAnswer, getInput, submitGuess, waitForGameLoad } from '../fixtures/helpers';

/** The daily game on phones (FEATURED_PLAN.md §11.5). */

const WRONG = ['Femoral fracture', 'Renal tumor', 'Tibial edema', 'Pleural hernia', 'Hepatic abscess'];
/** Shares words with every answer in fakeSupabase.mjs, so one of the two is always a close guess. */
const closeTo = (answer: string) => (answer.endsWith('alpha') ? 'Invented diagnosis gamma' : 'Invented diagnosis alpha');

/** iPhone Safari with its bars showing: an iPhone 14, and an iPhone SE. With what their keyboards leave. */
const PHONES = [
  { width: 390, height: 664, withKeyboard: 380 },
  { width: 375, height: 553, withKeyboard: 290 },
];

const bubbles = (page: Page) => page.getByRole('list', { name: 'Your guesses and hints' }).getByRole('listitem');
const results = (page: Page) => page.getByRole('dialog', { name: 'Game results' });

/** Opens a page as a player who has already accepted the notice. Returns the answer. */
async function open(page: Page, path = '/') {
  await page.addInitScript(() => localStorage.setItem('radiordle_cookie_consent', 'accepted'));
  await page.goto(path);
  await waitForGameLoad(page);
  return extractCorrectAnswer(page);
}

/** Top and bottom of everything on the page that must stay still, and whether anything but the bubbles scrolls. */
const layout = (page: Page) =>
  page.evaluate(() => {
    const box = (element: Element) => {
      const { top, bottom } = element.getBoundingClientRect();
      return { top: Math.round(top), bottom: Math.round(bottom) };
    };
    const main = document.querySelector('main')!;
    const column = main.parentElement!;
    return {
      picture: box(document.querySelector('[aria-label="Click to zoom image"]')!),
      // The room for the bubbles, which the scan layer fills up
      bubbles: box(document.querySelector('ol')!.parentElement!),
      // The guess box, or View Results
      bar: box([...main.querySelectorAll('button')].at(-1)!),
      scrolls:
        column.scrollHeight > column.clientHeight ||
        document.documentElement.scrollHeight > window.innerHeight ||
        document.documentElement.scrollWidth > window.innerWidth,
    };
  });

/** The newest bubble is in view, as far as it fits. */
const expectNewestInView = async (page: Page) =>
  expect
    .poll(() =>
      page.locator('ol').evaluate((list) => {
        const newest = [...list.children].filter((b) => (b as HTMLElement).offsetHeight).at(-1)!.getBoundingClientRect();
        const room = list.getBoundingClientRect();
        const shown = Math.min(newest.bottom, room.bottom) - Math.max(newest.top, room.top);
        return Math.min(newest.height, room.height) - shown;
      })
    )
    .toBeLessThan(1.5);

test.use({ hasTouch: true, isMobile: true });

for (const { width, height, withKeyboard } of PHONES) {
  test.describe(`${width} × ${height}`, () => {
    test.use({ viewport: { width, height } });

    test('a loss, with a close guess: only the bubbles move, and none is blank', async ({ page }) => {
      const answer = await open(page);
      const before = await layout(page);
      expect(before.scrolls).toBe(false);
      expect(before.picture.bottom - before.picture.top).toBeGreaterThan(190);
      expect(before.bar.bottom).toBeLessThanOrEqual(height);
      await expect(bubbles(page)).toHaveCount(0);

      const guesses = [WRONG[0], closeTo(answer), ...WRONG.slice(2)];
      for (const [i, name] of guesses.entries()) {
        await submitGuess(page, name);
        const isLast = i === 4;
        await expect(bubbles(page)).toHaveCount(isLast ? 5 : i + 2);
        await expect(bubbles(page).nth(i)).toHaveText(new RegExp(`You guessed ${name}.*${i === 1 ? 'Close' : 'Incorrect'}`));
        if (!isLast) await expect(bubbles(page).last()).toHaveText(new RegExp(`Hint ${i + 1}:Invented hint ${i + 1}$`));
        await expect(page.getByText('not reached yet').locator('visible=true')).toHaveCount(0);
        await expectNewestInView(page);
        const now = await layout(page);
        expect({ ...now, bar: null }).toEqual({ ...before, bar: null });
        if (!isLast) expect(now.bar).toEqual(before.bar);
      }
      await expect(page.getByText(`The answer was ${answer}.`)).toBeVisible();
      await expect(results(page)).toBeVisible();
    });

    test('a win shows the hints that were not needed', async ({ page }) => {
      const answer = await open(page);
      await submitGuess(page, answer);
      await expect(bubbles(page)).toHaveCount(5);
      await expect(bubbles(page).first()).toHaveText(new RegExp(`First guess, from the image.*You guessed ${answer}.*Correct`));
      await expect(page.getByText('Solved in 1.')).toBeVisible();
      await expect(results(page)).toBeVisible();
    });

    test('the scan layer only uses what the hints leave free, and guesses take no room', async ({ page }) => {
      const answer = await open(page);
      const scan = page.getByTestId('phone-scan');
      await expect(scan).toBeVisible();
      await expect(page.getByTestId('phone-scan-rulers')).toBeVisible();

      for (const [i, name] of WRONG.slice(0, 4).entries()) {
        await submitGuess(page, name);
        await expect(bubbles(page)).toHaveCount(i + 2);
        // Only hints take up room. The guesses and the first bubble are for screen readers
        const heights = await page.locator('ol > li').evaluateAll((all) => all.map((b) => (b as HTMLElement).offsetHeight));
        expect(heights.filter((h) => h > 1)).toHaveLength(i + 1);
        for (const guess of await page.getByText(/^You guessed /).all()) {
          expect((await guess.boundingBox())!.height).toBeLessThanOrEqual(1);
        }
        const list = (await page.locator('ol').boundingBox())!;
        if (await scan.isVisible()) expect((await scan.boundingBox())!.y).toBeGreaterThan(list.y + list.height + 10);
      }
      await expect(scan).toBeHidden();
      await submitGuess(page, answer);
      await expect(page.getByText('Solved in 5.')).toBeVisible();
    });

    test('a refresh in the middle of a game', async ({ page }) => {
      await open(page);
      for (const name of WRONG.slice(0, 3)) await submitGuess(page, name);
      await expect(bubbles(page)).toHaveCount(4);
      const before = await bubbles(page).allTextContents();

      await page.reload();
      await waitForGameLoad(page);
      await expect(bubbles(page)).toHaveText(before);
      await expectNewestInView(page);
      await expect(page.locator('ol [class*="animate-"]')).toHaveCount(0);
    });

    for (const phone of ['Android', 'iPhone']) {
      test(`with the ${phone} keyboard open, the picture, hint and guess bar stay on screen`, async ({ page }) => {
        // Playwright has no on-screen keyboard. Android's makes the page shorter. An iPhone's leaves the
        // page as it is, slides it up, and only tells `visualViewport`, so that part is played here.
        if (phone === 'iPhone') {
          await page.addInitScript(() => {
            const view = Object.assign(new EventTarget(), { scale: 1, height: 0, pageTop: 0 });
            Object.defineProperty(view, 'pageTop', { get: () => window.scrollY });
            Object.defineProperty(window, 'visualViewport', { value: view });
            const set = (visible: number) => {
              view.height = visible;
              document.body.style.paddingBottom = `${window.innerHeight - visible}px`;
              window.scrollTo(0, window.innerHeight - visible);
              view.dispatchEvent(new Event('resize'));
            };
            Object.assign(window, { setKeyboard: set });
            addEventListener('DOMContentLoaded', () => { view.height = window.innerHeight; });
          });
        }
        const keyboard = async (isOpen: boolean) => {
          const visible = isOpen ? withKeyboard : height;
          if (phone === 'Android') await page.setViewportSize({ width, height: visible });
          else await page.evaluate((v) => (window as unknown as { setKeyboard: (v: number) => void }).setKeyboard(v), visible);
        };

        // This day's hints are as long as the longest real ones
        await open(page, '/archive/20');
        const closed = await layout(page);
        for (const name of WRONG.slice(0, 4)) {
          await getInput(page).focus();
          await keyboard(true);
          await expect(page.locator('header')).toBeHidden();
          await expect.poll(async () => (await layout(page)).bar.bottom).toBeLessThanOrEqual(withKeyboard);
          const { picture, bubbles: list, bar } = await layout(page);
          expect(picture.top).toBeGreaterThanOrEqual(0);
          expect(picture.bottom - picture.top).toBeGreaterThanOrEqual(88);
          expect(list.top).toBeGreaterThan(picture.bottom);
          expect(bar.top).toBeGreaterThan(list.bottom);
          if (name !== WRONG[0]) await expectNewestInView(page);

          // The list of names leaves part of the picture in sight
          await getInput(page).fill('a');
          const names = (await page.locator('.shadow-float:has(button)').boundingBox())!;
          expect(names.y).toBeGreaterThan(picture.top + 40);

          await getInput(page).fill(name);
          await page.keyboard.press('Escape');
          await page.getByRole('button', { name: 'Submit' }).tap();
          await expect(bubbles(page).filter({ hasText: `You guessed ${name}` })).toHaveCount(1);
          await getInput(page).blur();
          await keyboard(false);
          await expect(page.locator('header')).toBeVisible();
          await expect.poll(() => layout(page)).toEqual(closed);
          await expectNewestInView(page);
        }
        // The last guess takes the guess box away while the keyboard is open
        await getInput(page).focus();
        await keyboard(true);
        await submitGuess(page, WRONG[4]);
        await expect(page.locator('header')).toBeVisible();
      });
    }
  });
}

test('on a split screen too low for the game, the page scrolls to the guess bar', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 340 });
  await open(page);
  const submit = page.getByRole('button', { name: 'Submit' });
  await submit.scrollIntoViewIfNeeded();
  await expect(submit).toBeInViewport({ ratio: 1 });
  await submitGuess(page, WRONG[0]);
  await expect(bubbles(page)).toHaveCount(2);
});
