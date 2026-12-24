import { test, expect, type Page } from '@playwright/test';

/** The Featured Case image viewer on its own page, with generated pictures. */

const stack = (page: Page) => page.getByRole('img', { name: /^CT chest/ });
const counter = (page: Page) => page.getByText(/^Im \d+\/\d+$/);

/** What the canvas shows, so a test can tell that the picture really changed. */
const pixels = (page: Page) => page.locator('canvas').last().evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());

async function expectImage(page: Page, number: number) {
  await expect(stack(page).last()).toHaveAccessibleName(`CT chest, test drawing, image ${number} of 120. Use arrow keys to change slice.`);
}

async function middleOf(page: Page) {
  const box = (await stack(page).last().boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Touches with one or two fingers, which Playwright's own mouse can't do. */
async function touch(page: Page, steps: { x: number; y: number }[][]) {
  const client = await page.context().newCDPSession(page);
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: steps[0] });
  for (const touchPoints of steps.slice(1)) await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints });
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function open(page: Page) {
  // The cookie notice would cover the bottom of the page
  await page.addInitScript(() => localStorage.setItem('radiordle_cookie_consent', 'accepted'));
  await page.goto('/dev/viewer');
  await expect(page.getByRole('button', { name: 'Play through the images' })).toBeVisible();
}

for (const width of [1100, 1440, 1700]) {
  test(`mouse and keyboard at ${width}px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await open(page);
    await expectImage(page, 61); // the middle one
    const before = await pixels(page);

    const { x, y } = await middleOf(page);
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, 100);
    await expectImage(page, 62);
    await expect.poll(() => pixels(page)).not.toBe(before);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    // The counter fades out a second after the last move
    await expect(counter(page)).toHaveCSS('opacity', '1');
    await expect(counter(page)).toHaveCSS('opacity', '0');

    // Down the picture is forward. The frame is square, 120 images over its height
    const { height } = (await stack(page).boundingBox())!;
    await page.mouse.down();
    await page.mouse.move(x, y + height / 12 + 1, { steps: 5 });
    await page.mouse.up();
    await expectImage(page, 72);

    await page.keyboard.press('ArrowUp');
    await expectImage(page, 71);
    await page.keyboard.press('PageDown');
    await expectImage(page, 81);
    await page.keyboard.press('End');
    await expectImage(page, 120);
    await page.keyboard.press('ArrowDown');
    await expectImage(page, 120);

    // The bar follows the pointer exactly, whatever the page zoom
    const bar = (await page.getByRole('slider').boundingBox())!;
    expect(bar.width).toBeGreaterThan(bar.height);
    await page.mouse.click(bar.x + bar.width / 4, bar.y + bar.height / 2);
    await expectImage(page, 31);
  });
}

test('playing runs through the stack until the player takes over', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Play through the images' }).click();
  await expect(stack(page)).toHaveAccessibleName(/image (6[5-9]|[7-9]\d) of 120/);
  const { x, y } = await middleOf(page);
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, 100);
  await expect(page.getByRole('button', { name: 'Play through the images' })).toBeVisible();
});

test('every picture remembers its image, and the full-screen view shares it', async ({ page }) => {
  await open(page);
  await stack(page).focus();
  await page.keyboard.press('PageDown');
  await expectImage(page, 71);
  await page.getByRole('button', { name: 'MRI brain' }).click();
  await expect(page.getByRole('img', { name: /image 13 of 24/ })).toBeVisible();
  await page.getByRole('button', { name: 'CT chest' }).click();
  await expectImage(page, 71);

  await page.getByRole('button', { name: 'Open full screen' }).click();
  const dialog = page.getByRole('dialog', { name: 'Full screen picture' });
  await expect(dialog).toBeVisible();
  await expect(stack(page).last()).toBeFocused();
  await page.keyboard.press('PageDown');
  await expectImage(page, 81);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expectImage(page, 81);
});

test('a single image opens with a click and zooms with the wheel', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'X-ray' }).click();
  await expect(page.getByRole('slider')).toHaveCount(0);
  await page.getByRole('img', { name: 'X-ray, test drawing' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Scroll or double-click to zoom')).toBeVisible();

  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, -300);
  await expect(dialog.getByRole('button', { name: /× · Reset/ })).toBeVisible();
  await dialog.getByRole('button', { name: /× · Reset/ }).click();
  await expect(dialog.getByRole('button', { name: /× · Reset/ })).toBeHidden();

  // The hint shows once per device
  await dialog.getByRole('button', { name: 'Close full screen' }).click();
  await page.getByRole('button', { name: 'Open full screen' }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Scroll or double-click to zoom')).toBeHidden();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  test('a finger scrolls the stack and not the page', async ({ page }) => {
    await open(page);
    const { x, y } = await middleOf(page);
    await touch(page, [[{ x, y }], [{ x, y: y + 15 }], [{ x, y: y + 31 }]]);
    await expectImage(page, 71); // 3 px each on a picture this low
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    const rail = (await page.getByRole('slider').boundingBox())!;
    expect(rail.height).toBeGreaterThan(rail.width);
    await page.touchscreen.tap(rail.x + rail.width / 2, rail.y + 1);
    await expectImage(page, 2);
  });

  test('two fingers zoom in the full-screen view, and one still scrolls', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Open full screen' }).tap();
    await expect(page.getByText('Drag to scroll · pinch or double-tap to zoom')).toBeVisible();
    const { x, y } = await middleOf(page);
    await touch(page, [
      [{ x: x - 40, y }, { x: x + 40, y }],
      [{ x: x - 60, y }, { x: x + 60, y }],
      [{ x: x - 80, y }, { x: x + 80, y }],
    ]);
    await expect(page.getByRole('button', { name: '2.0× · Reset' })).toBeVisible();
    await expectImage(page, 61);

    await touch(page, [[{ x, y }], [{ x, y: y + 30 }], [{ x, y: y + 61 }]]);
    await expect(page.getByRole('button', { name: '2.0× · Reset' })).toBeVisible();
    await expect(stack(page).last()).not.toHaveAccessibleName(/image 61 of/);

    // Two quick taps go back to the whole picture
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
    await expect(page.getByRole('button', { name: /Reset/ })).toBeHidden();
  });

  test('every control is at least 44px', async ({ page }) => {
    await open(page);
    const sizes = await page
      .locator('main button, [role=slider]')
      .evaluateAll((controls) => controls.map((control) => Math.min(control.clientWidth, control.clientHeight)));
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44);
  });
});
