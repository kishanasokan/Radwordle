import { expect, test, type Page } from '@playwright/test';

/** The highlight on the invented scans of /dev/anatomy, whose shapes and places are known. */

const shape = (page: Page) => page.getByTestId('highlight');
const arrow = (page: Page) => page.getByTestId('arrow');
const stack = (page: Page) => page.getByRole('img', { name: /with an arrow at one structure/ });

/** The picture's own box within the canvas, which is square and shows the picture as large as fits. */
async function pictureBox(page: Page, width: number, height: number) {
  const box = (await page.locator('canvas').boundingBox())!;
  const scale = Math.min(box.width / width, box.height / height);
  return { scale, left: box.x + (box.width - width * scale) / 2, top: box.y + (box.height - height * scale) / 2 };
}

/** The middle of the highlight, in the scan's own pixels. */
async function middleOfHighlight(page: Page, width: number, height: number) {
  const { scale, left, top } = await pictureBox(page, width, height);
  const box = (await shape(page).boundingBox())!;
  return { x: (box.x + box.width / 2 - left) / scale, y: (box.y + box.height / 2 - top) / scale };
}

async function open(page: Page, structure: string) {
  await page.goto('/dev/anatomy');
  await page.getByLabel('Mark').selectOption({ label: structure });
  await expect(arrow(page)).toBeVisible();
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 1000 }]) {
  test(`the highlight stays on its structure at every zoom, ${viewport.width}px wide`, async ({ page }) => {
    await page.setViewportSize(viewport);
    for (const [structure, x, y, width, height] of [
      ['kidney', 540, 440, 768, 640],
      ['putamen', 220, 340, 640, 768],
      ['femoral-head', 400, 860, 1600, 1400],
    ] as const) {
      await open(page, structure);
      const check = async () => {
        const middle = await middleOfHighlight(page, width, height);
        expect(Math.abs(middle.x - x)).toBeLessThan(width * 0.004);
        expect(Math.abs(middle.y - y)).toBeLessThan(height * 0.004);
      };
      await check();

      const box = (await stack(page).boundingBox())!;
      await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.6);
      await page.keyboard.down('Control');
      await page.mouse.wheel(0, -300);
      await page.keyboard.up('Control');
      const reset = page.getByRole('button', { name: /× · Reset/ });
      await expect(reset).toBeVisible();
      await check();
      await reset.click();
      await expect(reset).toBeHidden();
    }
  });
}

test('the highlight is only on the images that have the structure', async ({ page }) => {
  await open(page, 'pancreas');
  const slider = page.getByRole('slider');
  // Images 17 to 25 of the scan, of which a player sees 12 to 30
  await expect(slider).toHaveAttribute('aria-valuetext', 'Image 10 of 19');
  await slider.fill('5');
  await expect(shape(page)).toBeVisible();
  await slider.fill('4');
  await expect(shape(page)).toHaveCount(0);
  await slider.fill('13');
  await expect(shape(page)).toBeVisible();
  await slider.fill('14');
  await expect(shape(page)).toHaveCount(0);
  // The line under the slider spans the same images
  const span = (await page.getByTestId('span').boundingBox())!;
  const track = (await slider.boundingBox())!;
  expect((span.x - track.x) / track.width).toBeCloseTo(5 / 19, 1);
  expect(span.width / track.width).toBeCloseTo(9 / 19, 1);
});

test('an arrow is only on its own image, with its tip on the structure', async ({ page }) => {
  await open(page, 'red-nucleus');
  const { scale, left, top } = await pictureBox(page, 640, 768);
  const box = (await arrow(page).boundingBox())!;
  // It comes from the top right
  expect(Math.abs(box.x - (left + 306 * scale))).toBeLessThan(5);
  expect(Math.abs(box.y + box.height - (top + 452 * scale))).toBeLessThan(5);
  await page.getByRole('slider').press('ArrowRight');
  await expect(arrow(page)).toHaveCount(0);
});

test('the arrow points at the structure from outside it, and keeps its size when zoomed', async ({ page }) => {
  await open(page, 'kidney');
  const { scale } = await pictureBox(page, 768, 640);
  const before = (await arrow(page).boundingBox())!;
  const highlight = (await shape(page).boundingBox())!;
  // From the top right, near the edge of an ellipse
  expect(before.x).toBeGreaterThan(highlight.x + highlight.width / 2);
  expect(before.y + before.height).toBeLessThan(highlight.y + highlight.height / 2);
  expect(before.x).toBeLessThan(highlight.x + highlight.width + 10 * scale);
  const box = (await stack(page).boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -300);
  await page.keyboard.up('Control');
  await expect(page.getByRole('button', { name: /× · Reset/ })).toBeVisible();
  const after = (await arrow(page).boundingBox())!;
  expect((await shape(page).boundingBox())!.width).toBeGreaterThan(highlight.width * 1.2);
  // Its own size stays. The browser counts the outline of a zoomed one a little wider
  expect(Math.abs(after.width - before.width)).toBeLessThan(before.width * 0.1);
});

test('hiding the highlight leaves the arrow, and a single picture has no slider', async ({ page }) => {
  await open(page, 'sacrum');
  await expect(page.getByRole('slider')).toHaveCount(0);
  await page.getByRole('button', { name: 'Highlight' }).press('Enter');
  await expect(shape(page)).toHaveCount(0);
  await expect(arrow(page)).toBeVisible();
});

test('a highlight that didn’t load can be tried again', async ({ page }) => {
  await page.route('**/ctliver.json', (route) => route.abort());
  await page.goto('/dev/anatomy');
  await expect(page.getByRole('alert').filter({ hasText: 'Part of this scan' })).toBeVisible();
  await page.unroute('**/ctliver.json');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(shape(page)).toBeVisible();
});
