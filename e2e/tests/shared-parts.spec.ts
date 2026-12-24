import { test, expect } from '@playwright/test';
import { acceptCookieConsent, waitForGameLoad } from '../fixtures/helpers';

/**
 * The new look's shared parts. The site shrinks itself with html { zoom } on wider screens, so
 * these check the sizes a player really gets, at each zoom level.
 */
for (const width of [390, 800, 1440, 1700]) {
  test(`every control on /dev/ui is at least 44px at ${width}px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/dev/ui');
    const sizes = await page.locator('main button').evaluateAll((buttons) =>
      buttons.map((button) => {
        const { width, height } = button.getBoundingClientRect();
        return { name: button.textContent || button.ariaLabel, smallest: Math.min(width, height) };
      })
    );
    expect(sizes.length).toBeGreaterThan(20);
    // Half a pixel of rounding from the zoom
    expect(sizes.filter(({ smallest }) => smallest < 43.5)).toEqual([]);
  });
}

test('a button presses into its edge without moving out from under the pointer', async ({ page }) => {
  await page.goto('/dev/ui');
  const button = page.getByRole('button', { name: 'Share' }).first();
  const face = button.locator('span').first();
  const before = { button: await button.boundingBox(), face: await face.boundingBox() };

  await button.hover();
  await page.mouse.down();
  await expect.poll(async () => (await face.boundingBox())!.y - before.face!.y).toBeCloseTo(4, 0);
  expect(await button.boundingBox()).toEqual(before.button);

  await page.mouse.up();
  await expect.poll(async () => (await face.boundingBox())!.y - before.face!.y).toBeCloseTo(0, 0);
});

test('the scan layer shows only beside the desktop daily page', async ({ page }) => {
  await page.goto('/');
  await acceptCookieConsent(page);
  await waitForGameLoad(page);
  const scan = page.getByTestId('scan-layer');
  await page.setViewportSize({ width: 1330, height: 800 });
  await expect(scan).toBeVisible();
  await page.setViewportSize({ width: 1329, height: 800 });
  await expect(scan).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(scan).toBeHidden();
});

test('the header fits at every width', async ({ page }) => {
  await page.goto('/');
  await acceptCookieConsent(page);
  await waitForGameLoad(page);
  for (const width of [360, 390, 640, 768, 1024, 1200, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const [left, right] = await Promise.all([
      page.locator('a[aria-label="Radiordle home"]:visible').boundingBox(),
      page.getByRole('link', { name: /^Archives?$/ }).locator('visible=true').boundingBox(),
    ]);
    expect(right!.x, `Archive overlaps the wordmark at ${width}px`).toBeGreaterThan(left!.x + left!.width);
    expect(right!.x + right!.width, `Archive runs off the page at ${width}px`).toBeLessThanOrEqual(width);
  }
});
