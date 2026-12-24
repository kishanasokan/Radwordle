import { test, expect, type Page } from '@playwright/test';

/**
 * The Featured Case on a phone (FEATURED_PLAN.md §3.2, §6.3), with the invented cases. Case 3 is this week's:
 * its stages are a stack, hint only, picture + hint, labs + picture, caption only, and one empty stage.
 */

test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

const WRONG = ['Femoral fracture', 'Renal tumor', 'Tibial edema', 'Pleural hernia', 'Hepatic abscess', 'Cardiac nodule'];
const ANSWER = 'Invented diagnosis alpha';
const CLOSE = 'Invented diagnosis gamma';

const steps = (page: Page) => page.getByRole('navigation', { name: 'Pictures' }).getByRole('button');
const clues = (page: Page) => page.getByRole('list', { name: 'Clues and guesses, newest first' }).locator('> li');
const input = (page: Page) => page.getByPlaceholder('Diagnosis...');
const submit = (page: Page) => page.getByRole('button', { name: 'Submit' });
const results = (page: Page) => page.getByRole('dialog', { name: 'Featured Case results' });

async function open(page: Page, path = '/featured') {
  await page.addInitScript(() => localStorage.setItem('radiordle_cookie_consent', 'accepted'));
  await page.goto(path);
  await expect(input(page)).toBeVisible();
  await expect(page.getByTestId('entry-overlay')).toBeHidden();
}

async function guess(page: Page, name: string) {
  await input(page).fill(name);
  await submit(page).tap();
}

/** The credit and the case's address give the diagnosis away, so they must wait for the end. */
async function expectNoCredit(page: Page) {
  await expect(page.getByText(/case courtesy|rID|Invented (Author|Pathologist)/i)).toHaveCount(0);
  await expect(page.locator('a[href*="example.com"]')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(ANSWER);
}

test('a loss in six guesses goes through every kind of stage', async ({ page }) => {
  await open(page);
  const toast = page.getByText('Not quite - try again');
  await expect(steps(page)).toHaveText(['CT Axial', '', '']);
  await expect(steps(page).nth(1)).toHaveAccessibleName('Locked, unlocks after guess 2');
  await expect(steps(page).nth(1)).toBeDisabled();
  await expect(clues(page)).toHaveCount(1);
  await expect(page.getByText('Guess 1/6')).toBeVisible();
  await expectNoCredit(page);

  await test.step('hint only: the picture stays', async () => {
    await guess(page, WRONG[0]);
    await expect(toast).toBeVisible();
    await expect(clues(page).first()).toContainText('Invented hint for stage 1');
    await expect(clues(page).last()).toContainText(`You guessed ${WRONG[0]}`);
    await expect(page.getByRole('img', { name: /^CT Axial, image 41 of 120/ })).toBeVisible();
  });

  await test.step('picture and hint: the viewer switches', async () => {
    await guess(page, WRONG[1]);
    await expect(clues(page).first()).toContainText('Invented hint for stage 2');
    await expect(page.getByRole('img', { name: 'XR' })).toBeVisible();
    await expect(steps(page).nth(1)).toHaveAttribute('aria-current', 'true');
  });

  await test.step('labs and picture', async () => {
    await guess(page, WRONG[2]);
    await expect(clues(page).first().getByRole('group', { name: 'Lab results' })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Pathology slide' })).toBeVisible();
    await expectNoCredit(page);
  });

  await test.step('caption only: the player’s own picture stays', async () => {
    await steps(page).first().tap();
    await guess(page, WRONG[3]);
    await expect(clues(page).first()).toContainText('CT Axial: Invented study description');
    await expect(page.getByRole('img', { name: /^CT Axial/ })).toBeVisible();
  });

  await test.step('an empty stage adds nothing', async () => {
    await guess(page, WRONG[4]);
    await expect(toast).toBeVisible();
    await expect(page.getByText('Guess 6/6 · last guess')).toBeVisible();
    await expect(clues(page)).toHaveCount(5);
    await expectNoCredit(page);
  });

  await test.step('the end', async () => {
    await guess(page, WRONG[5]);
    await expect(input(page)).toHaveCount(0);
    await expect(results(page)).toContainText('Game Over');
    await expect(results(page)).toContainText(ANSWER);
    await results(page).getByRole('button', { name: 'Close' }).tap();
    await expect(clues(page)).toHaveCount(6);
    await expect(page.locator('footer').getByRole('link', { name: /Case courtesy of Invented Author/ })).toHaveAttribute('href', 'https://example.com/cases/900003');
    await page.getByRole('button', { name: 'See results' }).tap();
    await expect(results(page)).toBeVisible();
  });
});

test('a win in three, with a close guess, opens the rest of the case', async ({ page }) => {
  await open(page);
  await guess(page, WRONG[0]);
  await guess(page, CLOSE);
  await expect(page.getByText('Close! You’re on the right track')).toBeVisible();
  await guess(page, ANSWER);
  await expect(page.getByText('Correct!')).toBeVisible();
  await expect(results(page)).toContainText('Congratulations!');
  await expect(page.getByText('Correct!')).toHaveCount(0);
  await results(page).getByRole('button', { name: 'Close' }).tap();

  await expect(page.getByText('Solved in 3.')).toBeVisible();
  await expect(steps(page)).toHaveText(['CT Axial', 'XR', 'Pathology slide']);
  await expect(clues(page)).toHaveCount(5);
  // The last guess is in view, below the clues that were never needed
  await expect(clues(page).nth(2)).toContainText(`You guessed ${ANSWER}`);
  await expect(clues(page).nth(2)).toBeInViewport({ ratio: 0.8 });

  await page.getByRole('button', { name: 'Menu' }).tap();
  await page.getByRole('button', { name: 'Stats' }).locator('visible=true').tap();
  await expect(results(page)).toBeVisible();
});

test('everything opens in the same moment as the result, and the results 900 ms later', async ({ page }) => {
  await page.clock.install();
  await open(page);
  await page.clock.pauseAt(Date.now() + 60_000);
  await guess(page, WRONG[0]);
  await guess(page, WRONG[1]);
  // No time has passed on the page's clock
  await expect(clues(page).first()).toHaveCSS('animation', /0\.22s .*fill/);
  await expect(clues(page).nth(1)).toHaveCSS('animation', /0\.28s .*nudge/);
  await expect(steps(page).nth(1).locator('.animate-dot')).toHaveCSS('animation-duration', '0.5s');
  await expect(page.getByTestId('path-fill')).toHaveCSS('transition-duration', '0.45s');
  await expect(page.locator('main .animate-picture')).toHaveCSS('animation-duration', '0.34s');

  const toast = page.getByText('Not quite - try again');
  await page.clock.runFor(2500);
  await expect(toast).toBeVisible();
  await page.clock.runFor(200);
  await expect(toast).toHaveCount(0);

  await guess(page, ANSWER);
  await page.clock.runFor(850);
  await expect(results(page)).toHaveCount(0);
  await page.clock.runFor(100);
  await expect(results(page)).toBeVisible();
});

test('a case with every picture open from the start', async ({ page }) => {
  await open(page, '/featured/2');
  await expect(steps(page)).toHaveText(['MRI T1', 'MRI T2', 'MRI DWI']);
  await steps(page).nth(2).tap();
  await expect(page.getByRole('img', { name: /^MRI DWI, image 13 of 24/ })).toBeVisible();
  await guess(page, WRONG[0]);
  await expect(clues(page).first()).toContainText('Invented hint for stage 1');
  await expect(page.getByRole('img', { name: /^MRI DWI/ })).toBeVisible();
});

test('the guess bar takes only names from the list, once each', async ({ page }) => {
  await open(page);
  await guess(page, 'fract');
  await expect(page.getByRole('alert').filter({ hasText: 'Please choose a diagnosis from the list' })).toBeVisible();
  await expect(clues(page)).toHaveCount(1);
  await input(page).fill('zzz');
  await expect(page.getByText('No matching diagnosis')).toBeVisible();

  await input(page).fill('frac');
  const options = page.getByRole('option');
  await expect(options).toHaveCount(6);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(input(page)).toHaveValue('Femoral fracture');
  await expect(options).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(clues(page)).toHaveCount(2);

  await input(page).fill('femoral frac');
  await expect(options).toHaveText('Femoral fractureAlready guessed');
  await options.tap({ force: true }); // it's disabled, so a tap does nothing
  await expect(input(page)).toHaveValue('femoral frac');
  await guess(page, 'femoral fracture');
  await expect(page.getByRole('alert').filter({ hasText: 'You’ve already guessed that' })).toBeVisible();
  await expect(page.getByText('Guess 2/6')).toBeVisible();
});

test('full screen keeps the image, and switches between open pictures only', async ({ page }) => {
  await open(page);
  await guess(page, WRONG[0]);
  await page.getByRole('button', { name: 'Open full screen' }).tap();
  const dialog = page.getByRole('dialog', { name: 'Full screen picture' });
  // One open picture needs no buttons
  await expect(dialog.getByRole('button', { name: 'CT Axial' })).toHaveCount(0);
  await dialog.getByRole('img', { name: /^CT Axial/ }).press('PageDown');
  await dialog.getByRole('button', { name: 'Close full screen' }).tap();
  await expect(page.getByRole('img', { name: /image 51 of 120/ })).toBeVisible();

  await guess(page, WRONG[1]);
  await page.getByRole('button', { name: 'Open full screen' }).tap();
  await expect(dialog.locator('[aria-pressed]')).toHaveText(['CT Axial', 'XR']);
  await dialog.getByRole('button', { name: 'CT Axial' }).tap();
  await expect(dialog.getByRole('img', { name: /image 51 of 120/ })).toBeVisible();
});

for (const viewport of [{ width: 320, height: 568 }, { width: 375, height: 553 }, { width: 390, height: 664 }, { width: 430, height: 800 }]) {
  test(`the picture and guess bar stay in place at ${viewport.width} × ${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await open(page);
    const frame = page.getByRole('img', { name: /./ }).locator('visible=true').first();
    const place = async () => [await frame.boundingBox(), await submit(page).boundingBox()];
    const before = await place();
    expect(before[1]!.y + before[1]!.height).toBeLessThanOrEqual(viewport.height);

    for (const name of WRONG.slice(0, 5)) {
      await guess(page, name);
      // The newest clue starts right below the title, with room to read it
      const list = (await clues(page).first().locator('..').boundingBox())!;
      expect(list.height).toBeGreaterThanOrEqual(107);
      expect(Math.abs((await clues(page).first().boundingBox())!.y - list.y)).toBeLessThan(12);
      expect(await place()).toEqual(before);
    }
    expect(await page.evaluate(() => [document.documentElement.scrollWidth <= window.innerWidth, window.scrollY])).toEqual([true, 0]);

    const sizes = await page.locator('main button').evaluateAll((all) =>
      all.filter((button) => button.checkVisibility()).map((button) => Math.min(button.clientWidth, button.clientHeight))
    );
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44);
  });
}

test('with the keyboard open, the picture, the clue and the guess bar all fit', async ({ page }) => {
  await open(page);
  await page.setViewportSize({ width: 390, height: 380 }); // what an Android keyboard leaves
  await expect(page.getByRole('img', { name: /^CT Axial/ })).toBeInViewport({ ratio: 1 });
  await expect(clues(page).first()).toBeInViewport({ ratio: 0.9 });
  await expect(submit(page)).toBeInViewport({ ratio: 1 });
});

test('nothing moves with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await guess(page, WRONG[0]);
  await guess(page, WRONG[1]);
  await expect(clues(page).nth(1)).toHaveCSS('animation-name', 'none');
  await expect(steps(page).nth(1).locator('.animate-dot')).toHaveCSS('animation-name', 'none');
  await expect(clues(page).first()).toHaveCSS('animation', /0\.12s .*backdrop-fade-in/);
});

test('a case that isn’t out yet, or isn’t a case, is not found', async ({ page }) => {
  for (const n of ['4', '0', 'abc', '3x']) {
    expect((await page.goto(`/featured/${n}`))!.status(), n).toBe(404);
  }
});
