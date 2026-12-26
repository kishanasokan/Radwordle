import { test, expect, type Page } from '@playwright/test';
import { acceptCookieConsent, waitForGameLoad } from '../fixtures/helpers';

/** The header (FEATURED_PLAN.md §11.3). `/dev/header` has it with its longest labels, in both themes. */

const visibleControls = (page: Page) =>
  page
    .locator('header')
    .first()
    .locator('a:visible, button:visible')
    .evaluateAll((controls) =>
      controls.map((control) => {
        const { left, right, height } = control.getBoundingClientRect();
        return { name: control.getAttribute('aria-label') || control.textContent, left, right, height };
      })
    );

for (const path of ['/dev/header', '/']) {
  test(`the header on ${path} fits at every width`, async ({ page }) => {
    await page.goto(path);
    for (const width of [320, 360, 390, 640, 768, 1024, 1180, 1181, 1440, 1700]) {
      await page.setViewportSize({ width, height: 800 });
      const header = await page.locator('header').first().boundingBox();
      // The page zoom can round the 2px line under it to 1px
      expect(Math.abs(header!.height - (width < 640 ? 64 : 72)), `header height at ${width}px`).toBeLessThan(1.1);

      const controls = (await visibleControls(page)).sort((a, b) => a.left - b.left);
      expect(controls.length).toBeGreaterThan(1);
      controls.forEach(({ name, left, right, height }, i) => {
        const at = `${name} at ${width}px`;
        expect(height, `${at} is too small`).toBeGreaterThan(43.5);
        expect(left, `${at} overlaps the control before it`).toBeGreaterThan(controls[i - 1]?.right ?? 0);
        expect(right, `${at} runs off the page`).toBeLessThanOrEqual(width);
      });
    }
  });
}

test('the left buttons lose their text at 1180px, not their names', async ({ page }) => {
  await page.goto('/dev/header');
  const archive = page.getByRole('link', { name: 'Archive' }).first();
  await page.setViewportSize({ width: 1181, height: 800 });
  expect((await archive.boundingBox())!.width).toBeGreaterThan(80);
  await page.setViewportSize({ width: 1180, height: 800 });
  expect((await archive.boundingBox())!.width).toBeLessThan(60);
});

test('the finished phone menu has the approved order', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dev/header');
  await page.getByRole('button', { name: 'Menu' }).first().click();
  const names = ['Archive', 'Save progress', 'Install', 'Stats', 'About', 'Feedback'];
  await expect(page.locator('header .shadow-float').locator('a, button')).toHaveText(names);
});

test.describe('on the game page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await acceptCookieConsent(page);
    await waitForGameLoad(page);
  });

  test('it links only to pages that exist', async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Menu' }).click();
    const links = await page.locator('header a').evaluateAll((all) => all.map((link) => link.getAttribute('href')!));
    expect(new Set(links)).toEqual(new Set(['/', '/archive', '/sync', '/about', '/install']));
    for (const link of new Set(links)) expect((await request.get(link)).status(), link).toBe(200);
  });

  test('desktop: every item works by keyboard', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const order = ['Archive', 'Stats', 'Save progress', 'Radiordle home', 'Turn sound off', 'About', 'Feedback', 'Mode'];
    for (const name of order) {
      await page.keyboard.press('Tab');
      await expect(page.locator('header').getByRole(/Archive|Save|home|About/.test(name) ? 'link' : 'button', { name })).toBeFocused();
    }
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Send feedback' })).toBeVisible();
  });

  for (const width of [320, 390, 768, 1440]) {
    test(`the Mode button's list fits and works by keyboard at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const mode = page.getByRole('button', { name: /^Mode/ });
      await mode.focus();
      await page.keyboard.press('Enter');
      const list = page.getByRole('group', { name: 'Modes' });
      for (const row of await list.getByRole('link').all()) {
        await page.keyboard.press('Tab');
        await expect(row).toBeFocused();
        const { x, width: rowWidth, height } = (await row.boundingBox())!;
        expect(x).toBeGreaterThan(0);
        expect(x + rowWidth).toBeLessThan(width);
        expect(height).toBeGreaterThan(43.5);
      }
      await page.keyboard.press('Escape');
      await expect(list).toHaveCount(0);
      await expect(mode).toBeFocused();
    });
  }

  test('phone: the menu works by keyboard, in order', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const menu = page.getByRole('button', { name: 'Menu' });
    await page.keyboard.press('Tab');
    await expect(menu).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    for (const name of ['Archive', 'Save progress', 'Install', 'Stats', 'About', 'Feedback']) {
      await page.keyboard.press('Tab');
      await expect(page.locator(':focus')).toHaveText(name);
    }

    await page.keyboard.press('Escape');
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await expect(menu).toBeFocused();

    // Tabbing past the last item closes it too
    await page.keyboard.press('Enter');
    for (let i = 0; i < 7; i++) await page.keyboard.press('Tab');
    await expect(menu).toHaveAttribute('aria-expanded', 'false');

    await menu.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/archive');
  });

  test('phone: a tap outside closes the menu without touching the game', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const menu = page.getByRole('button', { name: 'Menu' });
    await menu.click();
    await page.mouse.click(350, 160); // on the picture, which would open the zoom view
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('the sound button is one tap away at every size', async ({ page }) => {
    const sound = page.getByRole('button', { name: 'Turn sound off' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(sound).toHaveCount(1);
    await expect(page.locator('header').getByRole('button', { name: 'Turn sound off' })).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(sound).toHaveCount(1);
    const title = (await page.getByRole('heading', { name: "What's the Diagnosis?" }).boundingBox())!;
    const button = (await sound.boundingBox())!;
    expect(Math.min(button.width, button.height)).toBeCloseTo(44, 0);
    // The title is centered on the screen, and its words end before the button.
    const words = await page.getByRole('heading', { name: "What's the Diagnosis?" }).evaluate((heading) => {
      const range = document.createRange();
      range.selectNodeContents(heading);
      const { left, right } = range.getBoundingClientRect();
      return { left, right };
    });
    expect(Math.abs((words.left + words.right) / 2 - 195)).toBeLessThan(1);
    expect(button.x).toBeGreaterThan(words.right);
    expect(Math.abs(button.y + button.height / 2 - (title.y + title.height / 2))).toBeLessThan(2);

    await sound.click();
    await expect(page.getByRole('button', { name: 'Turn sound on' })).toHaveCount(1);
  });
});
