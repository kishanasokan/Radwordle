import { test, expect, type Page } from '@playwright/test';
import { submitGuess } from '../fixtures/helpers';

/** A daily puzzle with a scan to scroll through. fakeSupabase.mjs has the two days. */

const WITH_MARKS = '/archive/24';
const WITHOUT_MARKS = '/archive/25';

const scan = (page: Page) => page.getByRole('img', { name: /^Scan, image/ }).last();
const marks = (page: Page) => page.getByTestId('stack-marks');
const back = (page: Page, name = 'Start') => page.getByRole('button', { name, exact: true }).last();

async function expectImage(page: Page, number: number) {
  await expect(scan(page)).toHaveAccessibleName(`Scan, image ${number} of 24. Use arrow keys to change slice.`);
}

async function open(page: Page, path: string) {
  await page.addInitScript(() => localStorage.setItem('radiordle_cookie_consent', 'accepted'));
  await page.goto(path);
  await expect(page.getByRole('slider', { name: 'Slice' })).toBeVisible();
}

for (const { name, size } of [
  { name: 'phone', size: { width: 390, height: 844 } },
  { name: 'desktop', size: { width: 1280, height: 800 } },
]) {
  test.describe(name, () => {
    test.use({ viewport: size });

    test('opens on the finding, scrolls, and the button returns to it', async ({ page }) => {
      await open(page, WITH_MARKS);
      await expectImage(page, 15);
      await expect(back(page)).toHaveCount(0);

      await scan(page).hover();
      await page.mouse.wheel(0, 100);
      await expectImage(page, 16);
      await scan(page).press('ArrowUp');
      await scan(page).press('ArrowUp');
      await expectImage(page, 14);

      await back(page).click();
      await expectImage(page, 15);
      await expect(back(page)).toHaveCount(0);
    });

    test('the marks come after the first guess, on the finding only', async ({ page }) => {
      await open(page, WITH_MARKS);
      await expect(marks(page)).toHaveCount(0);
      await submitGuess(page, 'Femoral fracture');
      await expect(marks(page).locator('path')).toHaveCount(1);
      await expect(marks(page).locator('ellipse')).toHaveCount(1);

      await scan(page).press('ArrowDown');
      await expectImage(page, 16);
      await expect(marks(page)).toHaveCount(0);
      await back(page, 'Arrows').click();
      await expect(marks(page)).toHaveCount(1);
    });

    test('the first guess goes back to the marks, and later ones leave the image alone', async ({ page }) => {
      await open(page, WITH_MARKS);
      await scan(page).press('PageUp');
      await expectImage(page, 5);
      await page.getByRole('button', { name: 'Play through the images' }).click();
      await submitGuess(page, 'Femoral fracture');
      await expectImage(page, 15);
      await expect(marks(page)).toHaveCount(1);
      await expect(page.getByRole('button', { name: 'Play through the images' })).toBeVisible();

      await scan(page).press('ArrowDown');
      await expectImage(page, 16);
      await submitGuess(page, 'Tibial fracture');
      await expect(page.getByText('Invented hint 2').first()).toBeAttached();
      await expectImage(page, 16);
    });

    test('the full screen keeps the image and the marks', async ({ page }) => {
      await open(page, WITH_MARKS);
      await submitGuess(page, 'Femoral fracture');
      await page.getByRole('button', { name: 'Open full screen' }).click();
      const dialog = page.getByRole('dialog', { name: 'Full screen picture' });
      await expect(dialog.getByTestId('stack-marks')).toBeVisible();
      await scan(page).press('ArrowDown');
      await expectImage(page, 16);
      await page.getByRole('button', { name: 'Close full screen' }).click();
      await expect(dialog).toHaveCount(0);
      await expectImage(page, 16);
    });
  });
}

test('a puzzle without marks shows none', async ({ page }) => {
  await open(page, WITHOUT_MARKS);
  await scan(page).press('ArrowDown');
  await submitGuess(page, 'Femoral fracture');
  await expect(page.getByText('Invented hint 1').first()).toBeAttached();
  await expect(marks(page)).toHaveCount(0);
  await expectImage(page, 16);
  await expect(back(page)).toBeVisible();
});
