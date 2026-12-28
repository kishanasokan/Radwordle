import { expect, test, type Page } from '@playwright/test';
import { inventedLibrary } from '../../__tests__/fixtures/anatomy/inventedLibrary';
import { anatomyData, answerRight, box, openAnatomy, startGame, structureOnScreen } from '../fixtures/anatomy';

/** Review mode on invented scans (ANATOMY_PLAN.md §4). */

const review = (page: Page) => page.getByRole('dialog', { name: 'Review' });
const openReview = async (page: Page) => {
  await openAnatomy(page);
  await page.getByRole('main').getByRole('button', { name: /^Review/ }).click();
  await expect(review(page).getByRole('heading', { name: 'On this image' })).toBeVisible();
};
const slider = (page: Page) => review(page).getByRole('slider');
const dot = (page: Page, name: string) => review(page).getByRole('region', { name: 'Scan' }).getByRole('button', { name, exact: true });
const names = (page: Page) => review(page).getByRole('complementary');

test.beforeEach(({ page }) => page.addInitScript(() => localStorage.setItem('radiordle_cookie_consent', 'accepted')));

test('scrolling, picking and hiding names on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openReview(page);
  await expect(review(page).getByRole('heading', { name: 'Brain MRI, axial' })).toBeVisible();
  const highlightButton = review(page).getByRole('button', { name: 'Highlight' });
  await expect(highlightButton).toHaveAttribute('aria-pressed', 'true');
  await highlightButton.click();
  await expect(highlightButton).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('h');
  const before = await page.evaluate(() => JSON.stringify(localStorage));

  // Another scan type has other body areas
  await review(page).getByRole('button', { name: 'CT', exact: true }).click();
  await expect(review(page).getByRole('heading', { name: 'Abdomen CT, axial' })).toBeVisible();
  await expect(review(page).getByRole('button', { name: 'Abdomen', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(names(page)).toContainText('9 structures in Normal mode');
  await review(page).getByRole('button', { name: 'Hard' }).click();
  await expect(names(page)).toContainText('18 structures in Hard mode');

  // A name goes to its image and is highlighted. Without the highlight its dot is yellow, and there is never an arrow
  await names(page).getByRole('button', { name: 'Kidney', exact: true }).click();
  await expect(review(page).getByTestId('highlight')).toBeVisible();
  await expect(dot(page, 'Kidney')).toHaveCSS('opacity', '0');
  await page.keyboard.press('h');
  await expect(review(page).getByTestId('highlight')).toHaveCount(0);
  await expect(dot(page, 'Kidney')).toHaveCSS('opacity', '1');
  await page.keyboard.press('h');
  await expect(review(page).getByTestId('highlight')).toBeVisible();
  await expect(names(page).getByRole('status')).toHaveText('Kidney');
  await expect(names(page).getByRole('link', { name: 'Learn more about Kidney on Radiopaedia' })).toBeVisible();

  // One that is marked on a single image has its dot only there
  await names(page).getByRole('button', { name: 'Celiac trunk', exact: true }).click();
  await expect(dot(page, 'Celiac trunk')).toHaveAttribute('aria-pressed', 'true');
  await expect(dot(page, 'Celiac trunk')).toHaveCSS('opacity', '1');
  await expect(slider(page)).toHaveValue('15');
  await page.mouse.move(2, 2);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await expect(slider(page)).toHaveValue('18');
  await expect(dot(page, 'Celiac trunk')).toHaveCount(0);
  await expect(review(page).getByTestId('arrow')).toHaveCount(0);
  await names(page).getByRole('button', { name: 'Show it' }).click();
  await expect(slider(page)).toHaveValue('15');

  // Names beside the scan, which can be hidden
  const side = review(page).getByRole('region', { name: 'Scan' }).getByText('Liver', { exact: true });
  await expect(side).toBeVisible();
  await side.click();
  await expect(names(page).getByRole('status')).toHaveText('Liver');
  await review(page).getByRole('button', { name: 'Hide names' }).click();
  await names(page).getByRole('button', { name: 'Spleen', exact: true }).click();
  await expect(side).toHaveCount(0);

  // The wheel scrolls
  await review(page).getByRole('img').hover();
  await page.mouse.wheel(0, 200);
  await expect(slider(page)).not.toHaveValue('15');

  // Normal has fewer
  await review(page).getByRole('button', { name: 'Normal' }).click();
  await expect(names(page)).toContainText('9 structures in Normal mode');

  // Nothing else is saved, and Escape lets go before it closes
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(before);
  await page.keyboard.press('Escape');
  await expect(names(page).getByRole('status')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(review(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /^Learn Anatomy/ })).toBeVisible();
});

test('after a miss it opens that scan, and the game goes on where it was', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAnatomy(page);
  await startGame(page, 'Learn');
  await answerRight(page);
  const missed = await structureOnScreen(page);
  await page.getByRole('button', { name: 'Show the answer' }).click();
  await page.getByRole('button', { name: `See in Review at ${missed.name}` }).click();

  const mark = inventedLibrary.marks.find(({ structure }) => structure === missed.id)!;
  const scan = inventedLibrary.scans.find(({ id }) => id === mark.scan)!;
  await expect(review(page).getByRole('heading', { name: scan.title })).toBeVisible();
  await expect(names(page).getByRole('status')).toHaveText(missed.name);
  await expect(dot(page, missed.name)).toHaveAttribute('aria-pressed', 'true');
  // Others beside it
  await expect(names(page).getByRole('heading', { name: 'On this image' })).toBeVisible();
  expect(await names(page).getByRole('list').first().getByRole('button').count()).toBeGreaterThan(1);

  await page.getByRole('button', { name: 'Back to the game' }).click();
  await expect(page.getByText(new RegExp(`^It’s the ${missed.name}`, 'i'))).toBeVisible();
  await expect(box(page)).toBeFocused();
  await box(page).press('Enter');
  await expect(page.getByRole('heading', { name: /^What’s (all of )?this/ })).toBeVisible();
  const counts: Record<string, [number, number]> = await anatomyData(page, 'counts');
  expect(counts[missed.id]).toEqual([1, 0]);

  // Also from the list at the end
  await page.getByRole('button', { name: 'End session' }).click();
  await page.getByRole('button', { name: `See in Review at ${missed.name}` }).click();
  await expect(names(page).getByRole('status')).toHaveText(missed.name);
  await page.getByRole('button', { name: 'Back to the score' }).click();
  await expect(page.getByRole('heading', { name: 'Nice session!' })).toBeVisible();
});

test('on a phone a tap names a structure, and the scan stays in view', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem('radiordle_cookie_consent', 'accepted'));
  await openReview(page);
  await review(page).getByRole('button', { name: 'X-ray', exact: true }).click();
  await expect(review(page).getByRole('heading', { name: 'Pelvis X-ray' })).toBeVisible();
  await expect(slider(page)).toHaveCount(0);

  const picture = review(page).getByRole('img');
  await expect(names(page).getByRole('heading', { name: 'On this image' })).toBeVisible();
  const { x, y, width } = (await picture.boundingBox())!;
  // Beside the femoral head, at 400 860 of 1600
  await page.touchscreen.tap(x + (408 / 1600) * width, y + (868 / 1600) * width);
  await expect(names(page).getByRole('status')).toHaveText('Femoral head');
  await expect(review(page).getByRole('region', { name: 'Scan' }).getByText('Femoral head', { exact: true }).last()).toBeVisible();

  await names(page).getByRole('button').last().scrollIntoViewIfNeeded();
  await expect(picture).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  for (const button of await review(page).getByRole('button').all()) {
    const size = await button.boundingBox();
    // The dots only take the keyboard: a tap anywhere near one finds it
    if (size && !(await button.evaluate((element) => getComputedStyle(element).pointerEvents === 'none'))) expect(size.height).toBeGreaterThanOrEqual(44);
  }
  await context.close();
});
