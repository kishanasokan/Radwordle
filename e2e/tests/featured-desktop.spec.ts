import { test, expect, type Page } from '@playwright/test';

/**
 * The Featured Case from 1024px up (FEATURED_PLAN.md §3.2, §6.4), with the invented cases. Case 3 is this week's:
 * its stages are a stack, hint only, picture + hint, labs + picture, caption only, and one empty stage.
 */

test.use({ viewport: { width: 1440, height: 900 } });

const WRONG = ['Femoral fracture', 'Renal tumor', 'Tibial edema', 'Pleural hernia', 'Hepatic abscess', 'Cardiac nodule'];
const ANSWER = 'Invented diagnosis alpha';
const CLOSE = 'Invented diagnosis gamma';

const studies = (page: Page) => page.getByRole('navigation', { name: 'Pictures' }).getByRole('button');
const list = (page: Page) => page.getByRole('list', { name: 'Clues and guesses', exact: true });
const bubbles = (page: Page) => list(page).locator('> li');
const input = (page: Page) => page.getByPlaceholder('Diagnosis...');
const submit = (page: Page) => page.getByRole('button', { name: 'Submit' });
const results = (page: Page) => page.getByRole('dialog', { name: 'Featured Case results' });
const stack = (page: Page) => page.getByRole('img', { name: /^CT Axial, image/ });

async function open(page: Page, path = '/featured') {
  await page.addInitScript(() => localStorage.setItem('radiordle_cookie_consent', 'accepted'));
  await page.goto(path);
  await expect(input(page)).toBeVisible();
  await expect(page.getByTestId('entry-overlay')).toBeHidden();
}

async function guess(page: Page, name: string) {
  await input(page).fill(name);
  await submit(page).click();
}

/** The credit and the case's address give the diagnosis away, so they must wait for the end. */
async function expectNoCredit(page: Page) {
  await expect(page.getByText(/case courtesy|CC BY|Invented (Author|Pathologist)/i)).toHaveCount(0);
  await expect(page.locator('a[href*="example.com"]')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(ANSWER);
}

/** Where everything that must stay still is. */
const layout = (page: Page) =>
  page.evaluate(() => {
    const box = (selector: string) => {
      const { x, y, width, height } = [...document.querySelectorAll(selector)].find((element) => element.checkVisibility())!.getBoundingClientRect();
      return [x, y, width, height].map(Math.round);
    };
    return {
      picture: box('main [role="img"]'),
      studies: box('nav[aria-label="Pictures"]'),
      title: box('h2'),
      clues: box('ol[aria-label="Clues and guesses"]'),
      footer: box('footer'),
      page: [document.documentElement.scrollWidth, document.documentElement.scrollHeight, window.scrollY],
    };
  });

test('a loss goes through every kind of stage, and nothing on the page moves', async ({ page }) => {
  await open(page);
  const before = await layout(page);
  expect(before.page).toEqual([1440, 900, 0]);
  await expect(bubbles(page)).toHaveText([/^1Clue 1:An invented patient/, /^2Clue 2, not reached yet$/, /^3Clue 3, not/, /^4Clue 4, not/, /^5Clue 5, not/, /^6Clue 6, not/]);
  await expect(studies(page)).toHaveText(['CT Axial', 'After guess 2', 'After guess 3']);
  await expect(studies(page).nth(1)).toHaveAccessibleName('Locked, unlocks after guess 2');
  await expect(studies(page).nth(1)).toBeDisabled();
  await expectNoCredit(page);

  await test.step('hint only: the picture stays', async () => {
    await guess(page, WRONG[0]);
    await expect(page.getByText('Not quite - try again')).toBeVisible();
    await expect(bubbles(page).nth(0)).toHaveText(/You guessed Femoral fracture.*Incorrect/);
    await expect(bubbles(page).nth(1)).toContainText('Invented hint for stage 1');
    await expect(stack(page)).toBeVisible();
    expect(await layout(page)).toEqual(before);
  });

  await test.step('picture and hint: the viewer switches', async () => {
    await guess(page, WRONG[1]);
    await expect(page.getByRole('img', { name: 'XR' })).toBeVisible();
    await expect(studies(page).nth(1)).toHaveText('XR');
    await expect(studies(page).nth(1)).toHaveAttribute('aria-current', 'true');
    expect(await layout(page)).toEqual(before);
  });

  await test.step('labs and picture', async () => {
    await guess(page, WRONG[2]);
    await expect(bubbles(page).nth(3).getByRole('group', { name: 'Lab results' })).toBeInViewport({ ratio: 1 });
    await expectNoCredit(page);
    expect(await layout(page)).toEqual(before);
  });

  await test.step('caption only: the player’s own picture stays', async () => {
    await studies(page).first().click();
    await guess(page, WRONG[3]);
    await expect(bubbles(page).nth(4)).toContainText('CT Axial: Invented study description');
    await expect(stack(page)).toBeVisible();
    expect(await layout(page)).toEqual(before);
  });

  await test.step('an empty stage: only its number turns amber', async () => {
    await guess(page, WRONG[4]);
    await expect(page.getByText('Guess 6/6 · last guess')).toBeVisible();
    await expect(bubbles(page).nth(5)).toHaveText('6Clue 6:');
    await expectNoCredit(page);
    expect(await layout(page)).toEqual(before);
  });

  await test.step('the end', async () => {
    await guess(page, WRONG[5]);
    await expect(results(page)).toContainText('Game Over');
    await results(page).getByRole('button', { name: 'Close' }).click();
    await expect(bubbles(page).filter({ hasText: 'Incorrect' })).toHaveCount(6);
    await expect(page.locator('footer')).toContainText(/Case courtesy of Invented Author.* · CC BY-NC-SA 3\.0/);
    await expect(page.locator('footer').getByRole('link')).toHaveAttribute('href', 'https://example.com/cases/900003');
    expect(await layout(page)).toEqual(before);
    await page.getByRole('button', { name: 'See results' }).click();
    await expect(results(page)).toBeVisible();
  });
});

test('a win in two, with a close guess, opens the rest and marks the pictures not seen yet', async ({ page }) => {
  await open(page);
  await guess(page, CLOSE);
  await expect(page.getByText('Close! You’re on the right track')).toBeVisible();
  await guess(page, ANSWER);
  await expect(results(page)).toContainText(/Solved in \d of 6/);
  await results(page).getByRole('button', { name: 'Close' }).click();

  await expect(page.getByText('Solved in 2.')).toBeVisible();
  await expect(bubbles(page).nth(1)).toHaveText(/You guessed Invented diagnosis alpha.*Correct/);
  await expect(bubbles(page).nth(2)).toContainText('Invented hint for stage 2');
  await expect(studies(page)).toHaveText(['CT Axial', 'XRNew', 'Pathology slideNew']);
  await studies(page).nth(1).click();
  await expect(studies(page)).toHaveText(['CT Axial', 'XR', 'Pathology slideNew']);
});

test('the line runs to the last open box, and only a new dot pops', async ({ page }) => {
  await open(page);
  const fill = page.getByTestId('row-fill');
  await expect(fill).toHaveCSS('transition-duration', '0.45s');
  await expect(fill).toHaveCSS('transform', 'matrix(0, 0, 0, 1, 0, 0)');
  await guess(page, WRONG[0]);
  await guess(page, WRONG[1]);
  await expect(fill).toHaveCSS('transform', 'matrix(0.5, 0, 0, 1, 0, 0)');
  await expect(page.locator('nav:visible .animate-dot')).toHaveCount(1);

  // Every dot is above the middle of its box, and the line joins the first and the last
  const line = (await fill.locator('..').boundingBox())!;
  const boxes = await Promise.all([0, 2].map(async (i) => (await studies(page).nth(i).boundingBox())!));
  expect(Math.abs(line.x - (boxes[0].x + boxes[0].width / 2))).toBeLessThan(1.5);
  expect(Math.abs(line.x + line.width - (boxes[1].x + boxes[1].width / 2))).toBeLessThan(1.5);
});

test('everything opens in the same moment as the result', async ({ page }) => {
  await page.clock.install();
  await open(page);
  await page.clock.pauseAt(Date.now() + 60_000);
  await guess(page, WRONG[0]);
  // No time has passed on the page's clock
  await expect(bubbles(page).nth(0)).toHaveCSS('animation', /0\.28s .*nudge/);
  await expect(bubbles(page).nth(1)).toHaveCSS('animation', /0\.22s .*fill/);
  await expect(bubbles(page).nth(2)).toHaveCSS('animation-name', 'none');
});

for (const [width, height] of [[1024, 768], [1100, 800], [1280, 720], [1330, 800], [1440, 789], [1700, 1000], [1920, 1080]]) {
  test(`it fits ${width} × ${height}, and the mouse scrolls the stack`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const { picture, studies: row, title, clues, footer, page: size } = await layout(page);
    expect(size).toEqual([width, height, 0]);
    expect(Math.abs(picture[2] - picture[3])).toBeLessThanOrEqual(1);
    expect(clues[1]).toBeGreaterThan(title[1]);
    // Both columns end at the same height, inside the window
    expect(Math.abs(row[1] + row[3] - (footer[1] + footer[3]))).toBeLessThanOrEqual(1);
    expect(row[1] + row[3]).toBeLessThan(height);

    // The scan layer never runs into the game
    for (const label of await page.getByTestId('scan-layer').locator('span:visible').all()) {
      const { x, width: labelWidth } = (await label.boundingBox())!;
      expect(x + labelWidth <= picture[0] || x >= footer[0] + footer[2], await label.innerText()).toBe(true);
    }

    const [x, y] = [picture[0] + picture[2] / 2, picture[1] + picture[3] / 2];
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, 100);
    await expect(stack(page)).toHaveAccessibleName(/image 42 of 120/);
    await page.mouse.down();
    await page.mouse.move(x, y + picture[3] / 6, { steps: 5 });
    await page.mouse.up();
    await expect(stack(page)).toHaveAccessibleName(/image 6[12] of 120/);
    const bar = (await page.getByRole('slider').boundingBox())!;
    await page.mouse.click(bar.x + bar.width / 4, bar.y + bar.height / 2);
    await expect(stack(page)).toHaveAccessibleName(/image 31 of 120/);
  });
}

test('in a low window the clues scroll, with the newest in view', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  const before = await layout(page);
  for (const [i, name] of WRONG.slice(0, 5).entries()) {
    await guess(page, name);
    await expect(bubbles(page).nth(i + 1)).toBeInViewport({ ratio: 0.99 });
    expect(await layout(page)).toEqual(before);
  }
  expect(await list(page).evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  expect(await bubbles(page).evaluateAll((all) => all.every((bubble) => bubble.scrollHeight <= bubble.clientHeight))).toBe(true);
});

test('under 640px high the page scrolls instead of squeezing the picture', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 560 });
  await open(page);
  const { picture, page: size } = await layout(page);
  expect(picture[3]).toBeGreaterThan(390);
  expect(size[1]).toBeGreaterThan(560);
});

test('every picture remembers its image, also in full screen', async ({ page }) => {
  await open(page, '/featured/2');
  const pictures = studies(page);
  await expect(pictures).toHaveText(['MRI T1', 'MRI T2', 'MRI DWI']);
  await page.getByRole('img', { name: /^MRI T1/ }).press('PageDown');
  await pictures.nth(2).click();
  await expect(page.getByRole('img', { name: /^MRI DWI, image 13 of 24/ })).toBeVisible();
  await pictures.nth(0).click();
  await expect(page.getByRole('img', { name: /^MRI T1, image 23 of 24/ })).toBeVisible();
  await page.getByRole('button', { name: 'Open full screen' }).click();
  await expect(page.getByRole('dialog').getByRole('img', { name: /^MRI T1, image 23 of 24/ })).toBeVisible();
});

test('a tablet keeps the phone’s order and has no blank bubbles', async ({ page }) => {
  await page.setViewportSize({ width: 1023, height: 1000 });
  await open(page);
  await expect(list(page)).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Clues and guesses, newest first' }).locator('> li')).toHaveCount(1);
  // Full names, as there is room for them
  await expect(studies(page)).toHaveText(['CT Axial', 'After guess 2', 'After guess 3'], { useInnerText: true });
});
