import { test, expect, type Locator, type Page } from '@playwright/test';
import { longTimePlayer, savePlayerData } from '../../__tests__/fixtures/playerData';
import { getDayNumber } from '../../lib/gameLogic';

/**
 * The results card, the popups and the pages around the game in the new look (FEATURED_PLAN.md
 * §11.9 and D07), at the two widths they are designed for.
 */

/** fakeSupabase.mjs: archive days with everything, and one with only an answer. */
const DAY = 12;
const BARE_DAY = 22;
const ANSWERS = ['Invented diagnosis alpha', 'Invented diagnosis beta ', 'Invented diagnosis gamma'];

const FEATURED_ANSWER = 'Invented diagnosis alpha';

const wonIn2 = (day: number) => ({
  dayNumber: day,
  guesses: ['Femoral fracture', ANSWERS[day % 3]],
  guessResults: ['incorrect', 'correct'],
  revealedHints: 1,
  isComplete: true,
  isWon: true,
  hasPartialMatch: false,
});

/** A long-time player who has finished both archive days. */
async function signIn(page: Page) {
  await page.goto('/favicon.png'); // same address as the site, without running its code
  await page.evaluate(savePlayerData, longTimePlayer(getDayNumber()));
  await page.evaluate((games) => {
    for (const game of games) localStorage.setItem(`radiordle_game_day_${game.dayNumber}`, JSON.stringify(game));
  }, [DAY, BARE_DAY].map(wonIn2));
}

const box = async (locator: Locator) => (await locator.boundingBox())!;

/** What is wrong with the new look inside an element: old surfaces, small controls, things that stick out. */
async function problems(root: Locator) {
  // allSettled, because the zoom view's hint disappears in the middle of its fade
  await root.evaluate((element) => Promise.allSettled(element.getAnimations({ subtree: true }).map((a) => a.finished)));
  return root.evaluate((element) => {
    const found: string[] = [];
    const name = (e: Element) => `${e.tagName} "${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 30)}"`;
    for (const e of [element, ...element.querySelectorAll('*')]) {
      const style = getComputedStyle(e);
      const { width, height, left, right } = e.getBoundingClientRect();
      if (width === 0 || height <= 1) continue; // hidden, or only for screen readers
      if (style.backgroundImage.includes('gradient')) found.push(`gradient on ${name(e)}`);
      if (style.backdropFilter && style.backdropFilter !== 'none') found.push(`blur on ${name(e)}`);
      if (left < -0.5 || right > innerWidth + 0.5) found.push(`${name(e)} sticks out of the screen`);
      // Links in the middle of a sentence are as tall as their line
      const isControl = e.matches('button, select, textarea, header a, form a, a:has(> span)');
      if (isControl && Math.min(width, height) < 43.5) found.push(`${name(e)} is ${width} × ${height}`);
    }
    return found;
  });
}

for (const { device, viewport, cardWidth } of [
  { device: 'desktop', viewport: { width: 1440, height: 900 }, cardWidth: 560 },
  { device: 'phone', viewport: { width: 390, height: 844 }, cardWidth: 358 },
]) {
  test.describe(device, () => {
    test.use({ viewport });
    const isPhone = device === 'phone';
    const results = (page: Page) => page.getByRole('dialog', { name: 'Game results' });

    test.beforeEach(({ page }) => signIn(page));

    test('the results card has its size, its order and its buttons', async ({ page }) => {
      await page.goto(`/archive/${DAY}`);
      const card = results(page);
      expect(await problems(card)).toEqual([]);
      expect((await box(card)).width).toBeCloseTo(cardWidth, 0);

      const tops: number[] = [];
      for (const part of [
        card.getByRole('heading', { name: 'Congratulations!' }),
        card.getByRole('img', { name: /^Your guesses/ }),
        card.getByText('The correct answer was'),
        card.getByText('Invented puzzle for browser tests'),
        card.getByRole('button', { name: 'About this condition' }),
        card.getByText('Played', { exact: true }),
        card.getByText('Guess Distribution'),
        card.getByText('How You Compare'),
        card.getByRole('button', { name: 'Share' }),
        card.getByRole('link', { name: 'Learn More' }),
        card.getByRole('link', { name: 'Featured Case' }),
      ]) {
        tops.push((await box(part)).y);
      }
      expect(tops).toEqual([...tops].sort((a, b) => a - b));

      // Desktop: Share across the card, Copy and Learn More below. Phones: Learn More across it
      const share = await box(card.getByRole('button', { name: 'Share' }));
      const copy = await box(card.getByRole('button', { name: 'Copy' }));
      const learnMore = await box(card.getByRole('link', { name: 'Learn More' }));
      expect(isPhone ? copy.y : learnMore.y).toBeCloseTo(isPhone ? share.y : copy.y, 0);
      expect((isPhone ? learnMore : share).width).toBeGreaterThan(copy.width * 2);
    });

    test("Learn More opens the puzzle's link in a new tab, and the game stays open", async ({ page, context }) => {
      await page.goto(`/archive/${DAY}`);
      const [article] = await Promise.all([
        context.waitForEvent('page'),
        results(page).getByRole('link', { name: 'Learn More' }).click(),
      ]);
      await article.waitForLoadState();
      expect(article.url()).toBe(`http://localhost:3000/placeholder-ct.png?lang=us&article=${DAY + 1}`);
      expect(new URL(page.url()).pathname).toBe(`/archive/${DAY}`);
      await expect(results(page)).toBeVisible();
    });

    test('a puzzle with only an answer has a complete card', async ({ page }) => {
      await page.goto(`/archive/${BARE_DAY}`);
      const card = results(page);
      expect(await problems(card)).toEqual([]);
      await expect(card.getByRole('link', { name: 'Learn More' })).toHaveCount(0);
      const share = await box(card.getByRole('button', { name: 'Share' }));
      const copy = await box(card.getByRole('button', { name: 'Copy' }));
      expect(copy.y).toBeCloseTo(share.y, 0);
      expect(copy.width).toBeCloseTo(share.width, 0);
    });

    test('the close button stays in reach while a tall card scrolls', async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: 560 });
      await page.goto(`/archive/${DAY}`);
      const card = results(page);
      expect(await problems(card)).toEqual([]);
      const frame = await box(card);
      expect(frame.y).toBeGreaterThanOrEqual(16);
      expect(frame.y + frame.height).toBeLessThanOrEqual(560 - 16);

      await card.getByRole('button', { name: 'Copy' }).scrollIntoViewIfNeeded();
      await expect(card.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
      await card.getByRole('button', { name: 'Close' }).click();
      await expect(card).toBeHidden();
    });

    test('the Featured Case card: its size, its order, and every picture credited', async ({ page }) => {
      await page.goto('/featured');
      const card = page.getByRole('dialog', { name: 'Featured Case results' });
      for (const name of ['Femoral fracture', 'Invented diagnosis gamma', 'Renal tumor', FEATURED_ANSWER]) {
        await page.getByPlaceholder('Diagnosis...').fill(name);
        await page.getByRole('button', { name: 'Submit' }).click();
      }
      await expect(card.getByText('You beat 35% of players on this case')).toBeVisible();
      expect(await problems(card)).toEqual([]);
      expect((await box(card)).width).toBeCloseTo(cardWidth, 0);

      const path = card.getByRole('img', { name: 'Stages you saw: CT, Clue, XR, Slide' });
      const countdown = card.getByRole('timer');
      const credits = card.getByRole('list', { name: 'Picture credits' });
      await expect(countdown).toBeVisible({ visible: !isPhone });
      const tops: number[] = [];
      for (const part of [
        card.getByText('Radiopaedia Featured Case · #3'),
        card.getByRole('heading', { name: 'Congratulations!' }),
        card.getByRole('img', { name: 'Your guesses: incorrect, close, incorrect, correct' }),
        path,
        ...(isPhone ? [] : [countdown]),
        card.getByText('The correct answer was'),
        card.getByText(/^Case courtesy of/),
        card.getByText(/^You beat/),
        card.getByText('Weekly streak'),
        card.getByText('Guess Distribution'),
        card.getByRole('button', { name: 'Share' }),
        card.getByRole('link', { name: 'Full case' }),
        card.getByRole('link', { name: 'Daily puzzle' }),
        credits,
      ]) {
        tops.push((await box(part)).y);
      }
      expect(tops).toEqual([...tops].sort((a, b) => a - b));
      expect((await box(card.getByRole('link', { name: 'Archive' }))).height).toBeGreaterThanOrEqual(44);
      // White, and the stats dark on a light box
      await expect(card.getByText(FEATURED_ANSWER, { exact: true })).toHaveCSS('color', 'rgb(255, 255, 255)');
      const stats = card.locator('.on-white');
      await expect(stats).toHaveCSS('background-color', 'rgb(243, 246, 252)');
      await expect(stats.getByText('Weekly streak')).toHaveCSS('color', 'rgb(90, 84, 112)');
      await expect(stats.getByText('Guess Distribution')).toBeVisible();
      // The names under the path don't run into each other
      const names = await path.locator('span:not(:has(*))', { hasText: /./ }).evaluateAll((all) => all.map((e) => e.getBoundingClientRect()));
      expect(names).toHaveLength(4);
      for (const [i, { left }] of names.entries()) if (i > 0) expect(left).toBeGreaterThan(names[i - 1].right + 2);

      const share = await box(card.getByRole('button', { name: 'Share' }));
      const copy = await box(card.getByRole('button', { name: 'Copy' }));
      const fullCase = await box(card.getByRole('link', { name: 'Full case' }));
      expect(isPhone ? copy.y : fullCase.y).toBeCloseTo(isPhone ? share.y : copy.y, 0);
      expect((isPhone ? fullCase : share).width).toBeGreaterThan(copy.width * 2);

      const license = credits.getByRole('link', { name: 'CC BY-SA 4.0' });
      await license.scrollIntoViewIfNeeded();
      await expect(license).toBeInViewport({ ratio: 0.95 }); // the page zoom rounds
      await card.getByRole('link', { name: 'Archive' }).click();
      await expect(page).toHaveURL(/\/archive$/);
    });

    test('a Featured Case finished earlier opens on a card that is simply there', async ({ page }) => {
      await page.goto('/featured/1');
      await page.getByPlaceholder('Diagnosis...').fill(FEATURED_ANSWER);
      await page.getByRole('button', { name: 'Submit' }).click();
      const card = page.getByRole('dialog', { name: 'Featured Case results' });
      await expect(card.locator('.animate-reveal').last()).toHaveCSS('animation-name', 'reveal');
      await page.reload();
      await expect(card.getByRole('img', { name: 'Stages you saw: XR' })).toBeVisible();
      expect(await card.locator('.animate-reveal, .animate-flip, .animate-node, .animate-draw, .animate-grow').evaluateAll(
        (all) => all.filter((e) => getComputedStyle(e).animationName !== 'none').length
      )).toBe(0);
      await expect(card.getByRole('list', { name: 'Picture credits' })).toHaveCount(0);
    });

    test('stats, feedback and the zoom view', async ({ page }) => {
      const openFromBar = async (name: string) => {
        if (isPhone) await page.getByRole('button', { name: 'Menu' }).click();
        await page.locator(`button:has-text("${name}"):visible, button[aria-label="${name}"]:visible`).first().click();
      };
      await page.goto('/');
      await openFromBar('Stats');
      const stats = page.getByRole('dialog', { name: 'Your statistics' });
      expect(await problems(stats)).toEqual([]);
      // The Featured Case's numbers take the daily's place in purple, and the popup and its switch stay put
      const featured = stats.getByRole('button', { name: 'Featured Case' });
      const places = async () => JSON.stringify([await box(stats), await box(featured)], (_, n) => (typeof n === 'number' ? Math.round(n) : n));
      const before = await places();
      const daily = await stats.evaluate((element) => getComputedStyle(element).backgroundColor);
      await featured.click();
      await expect(stats.getByText('Weekly streak')).toBeVisible();
      await expect(stats).not.toHaveCSS('background-color', daily);
      expect(await problems(stats)).toEqual([]);
      expect(await places()).toBe(before);
      await stats.getByRole('button', { name: 'Close' }).click();

      await openFromBar('Feedback');
      const feedback = page.getByRole('dialog', { name: 'Send feedback' });
      await feedback.getByRole('button', { name: 'Submit' }).click();
      await expect(feedback.getByRole('alert')).toHaveText('Please select a category.');
      expect(await problems(feedback)).toEqual([]);
      await page.route('**/api/feedback', (route) => route.fulfill({ json: { success: true } }));
      await feedback.getByLabel('Category').selectOption('Suggestion');
      await feedback.getByLabel('Message').fill('An invented message, long enough to send.');
      await feedback.getByRole('button', { name: 'Submit' }).click();
      await expect(feedback.getByText('Thank you!')).toBeVisible();
      expect(await problems(feedback)).toEqual([]);
      await feedback.getByRole('button', { name: 'Close' }).click();

      await page.getByRole('button', { name: 'Click to zoom image' }).click();
      expect(await problems(page.getByRole('dialog', { name: 'Zoomed image view' }))).toEqual([]);
    });

    test('the home page leads to the privacy policy, and fits the window with it', async ({ page }) => {
      const policy = page.getByRole('link', { name: 'Privacy Policy' });
      await page.goto('/archive/3');
      await expect(page.getByRole('button', { name: 'Click to zoom image' })).toBeVisible();
      await expect(policy).toHaveCount(0);

      await page.goto('/');
      await expect(policy).toBeInViewport({ ratio: 1 });
      const [link, game] = [await box(policy), await box(page.locator('main'))];
      expect(link.y).toBeGreaterThanOrEqual(Math.floor(game.y + game.height));
      expect(link.height).toBeGreaterThanOrEqual(23.5);
      expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
      await policy.click();
      await expect(page.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeVisible();
    });

    test('About, Install and Privacy have the new header and look', async ({ page }) => {
      for (const path of ['/about', '/install', '/privacy']) {
        await page.goto(path);
        const header = await box(page.locator('header'));
        // The page zoom can round the 2px line under it to 1px
        expect(Math.abs(header.height - (isPhone ? 64 : 72))).toBeLessThanOrEqual(1);
        expect(await problems(page.locator('body')), path).toEqual([]);
      }

      await page.goto('/install');
      await page.getByRole('button', { name: 'Chrome' }).click();
      await expect(page.getByRole('heading', { name: 'Tap Share, then “Add to Home Screen”' })).toBeVisible();
      await page.evaluate(() => scrollTo(0, 400));
      await expect(page.getByRole('button', { name: 'Safari' })).toBeInViewport({ ratio: 1 });

      await page.goto('/about');
      for (const name of ['Privacy Policy', 'Terms of Service']) {
        await page.getByRole('button', { name }).click();
        const popup = page.getByRole('dialog', { name });
        expect(await problems(popup), name).toEqual([]);
        await popup.getByRole('button', { name: 'Close' }).click();
      }
      await page.getByRole('link', { name: 'Back to Game' }).click();
      await expect(page.getByRole('button', { name: 'Click to zoom image' })).toBeVisible();
    });

    test('the cookie banner and the recovery message', async ({ page }) => {
      await page.evaluate(() => {
        localStorage.clear();
        sessionStorage.clear();
      });
      await page.route('**/api/player-stats*', (route) =>
        route.fulfill({
          json: { gamesPlayed: 5, gamesWon: 4, currentStreak: 2, maxStreak: 3, guessDistribution: { 1: 4 }, lastPlayedDay: 3 },
        })
      );
      await page.goto('/about');
      const message = page.getByRole('status').filter({ hasText: 'Your statistics have been restored!' });
      await expect(message).toBeVisible();
      expect(await problems(message)).toEqual([]);

      const banner = page.locator('div.fixed', { has: page.getByRole('button', { name: 'Got it' }) });
      expect(await problems(banner)).toEqual([]);
      await banner.getByRole('button', { name: 'Got it' }).click();
      await expect(banner).toBeHidden();
    });
  });
}

/** Opens a results card for a player who asked for less motion, and checks that nothing in it moves. */
async function expectStillCard(page: Page, open: () => Promise<Locator>) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signIn(page);
  const card = await open();
  await expect(card).toBeVisible();
  const moving = await card.evaluate((element) =>
    element.getAnimations({ subtree: true }).map((a) => (a as CSSAnimation).animationName).filter((name) => name !== 'backdrop-fade-in')
  );
  expect(moving).toEqual([]);
}

test('the results card is still when the player asked for less motion', async ({ page }) => {
  await expectStillCard(page, async () => {
    await page.goto(`/archive/${DAY}`);
    return page.getByRole('dialog', { name: 'Game results' });
  });
});

test('so is the Featured Case card, right after the game', async ({ page }) => {
  await expectStillCard(page, async () => {
    await page.goto('/featured');
    await page.getByPlaceholder('Diagnosis...').fill(FEATURED_ANSWER);
    await page.getByRole('button', { name: 'Submit' }).click();
    return page.getByRole('dialog', { name: 'Featured Case results' });
  });
});
