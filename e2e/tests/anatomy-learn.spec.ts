import { expect, test, type Page } from '@playwright/test';
import { inventedLibrary } from '../../__tests__/fixtures/anatomy/inventedLibrary';
import { anatomyData, answerRight, box, openAnatomy, startGame, startSet, structureOnScreen } from '../fixtures/anatomy';

/** Learn, on invented scans (ANATOMY_PLAN.md §3 and §4). */

const UPPER_ABDOMEN = inventedLibrary.sets.find(({ id }) => id === 'upper-abdomen')!.structures;
const status = (page: Page) => page.getByRole('region', { name: 'Answer' }).getByRole('status');

test.beforeEach(({ page }) => page.addInitScript(() => localStorage.setItem('radiordle_cookie_consent', 'accepted')));

test('a session with right, close and wrong answers, and its end', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAnatomy(page);
  await startGame(page, 'Learn');
  await expect(box(page)).toBeFocused();
  await answerRight(page);
  await answerRight(page);

  // Nothing typed is no answer
  await box(page).press('Enter');
  await expect(status(page)).toHaveText(/^What’s (all of )?this/);

  // Wrong: the answer shows, and Enter goes on
  const missed = await structureOnScreen(page);
  await box(page).fill('xqzw jjk');
  await box(page).press('Enter');
  await expect(status(page)).toContainText('Not xqzw jjk. It’s the');
  await page.waitForTimeout(1500);
  await expect(status(page)).toContainText('It’s the');
  await expect(page.getByText('An invented drawing, CC BY 4.0')).toBeVisible();
  await expect(page.getByRole('link', { name: `Learn more about ${missed.name} on Radiopaedia` })).toHaveCount(missed.learnMore ? 1 : 0);
  await box(page).press('Enter');
  await expect(status(page)).toHaveText(/^What’s (all of )?this/);

  // Asking for the answer counts as wrong
  await page.getByRole('button', { name: 'Show the answer' }).click();
  await expect(status(page)).toContainText(/^It’s the/);
  await expect(box(page)).toBeFocused();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('list').first().getByRole('listitem')).toHaveCount(4);

  const counts: Record<string, [number, number]> = await anatomyData(page, 'counts');
  expect(Object.values(counts).reduce((sum, [asked]) => sum + asked, 0)).toBe(4);
  expect(Object.values(counts).reduce((sum, [, right]) => sum + right, 0)).toBe(2);
  expect(counts[missed.id]).toEqual([1, 0]);

  await page.getByRole('button', { name: 'End session' }).click();
  await expect(page.getByRole('heading', { name: 'Nice session!' })).toBeVisible();
  await expect(page.getByText('right, 2 wrong')).toBeVisible();
  await expect(page.getByText(missed.name, { exact: true })).toBeVisible();
  await expect(page.getByText('You said xqzw jjk')).toBeVisible();
  await expect(page.getByText('Answer shown')).toBeVisible();
  if (missed.learnMore) {
    const link = page.getByRole('link', { name: `Learn more about ${missed.name} on Radiopaedia` });
    await expect(link).toHaveAttribute('href', missed.learnMore);
    await expect(link).toHaveAttribute('target', '_blank');
  }
  await page.getByText('Image credits').click();
  await expect(page.getByRole('link', { name: /CT|MRI|X-ray/ }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(box(page)).toBeFocused();
});

test('a close answer stays in the box, says what to fix, and turns the square yellow', async ({ page }) => {
  await openAnatomy(page);
  await startGame(page, 'Learn');
  // Until a structure with something close to it comes up
  for (let i = 0; i < 40; i++) {
    const { close } = await structureOnScreen(page);
    if (close.length > 0) break;
    await answerRight(page);
  }
  const { name, close } = await structureOnScreen(page);
  const typed = close[0][0].replaceAll('-', ' ');
  await box(page).fill(typed);
  await box(page).press('Enter');
  await expect(status(page)).toHaveText({ broad: 'Too broad. The answer is one part of that.', part: 'Too narrow. Name the larger structure it belongs to.', near: 'Nearby, but not that one.' }[close[0][1]]);
  await expect(box(page)).toHaveValue(typed);
  // The text is selected, so typing replaces it
  await page.keyboard.type(name);
  await expect(box(page)).toHaveValue(name);
  await box(page).press('Enter');
  await expect(status(page)).toHaveText(name);
});

test('H and the arrow keys work beside the box, and the highlight setting stays', async ({ page }) => {
  await openAnatomy(page);
  // Each of these has a highlight
  await startSet(page, 'Upper abdomen');
  const highlight = page.getByRole('button', { name: 'Highlight' });
  await box(page).press('h');
  await expect(box(page)).toHaveValue('h');
  await expect(highlight).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('highlight')).toHaveCount(0);
  await expect(page.getByTestId('arrow')).toBeVisible();
  await highlight.focus();
  await page.keyboard.press('h');
  await expect(highlight).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('highlight')).toBeVisible();
  await expect(page.getByTestId('arrow')).toBeVisible();
  await page.reload();
  await startSet(page, 'Upper abdomen');
  await expect(page.getByRole('button', { name: 'Highlight' })).toHaveAttribute('aria-pressed', 'true');
});

test('ending before the first answer goes back to the menu', async ({ page }) => {
  await openAnatomy(page);
  await startGame(page, 'Learn');
  await page.getByRole('button', { name: /^End/ }).click();
  await expect(page.getByRole('heading', { name: /^Learn Anatomy/ })).toBeVisible();
  expect(await anatomyData(page, 'counts')).toEqual({});
});

test('the next question is loaded before it is asked', async ({ page }) => {
  await openAnatomy(page);
  await startGame(page, 'Learn');
  await expect(page.getByTestId('arrow')).toBeVisible();
  await page.waitForLoadState('networkidle');
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await box(page).fill((await structureOnScreen(page)).name);
  await box(page).press('Enter');
  await expect(page.getByRole('heading', { name: /^What’s (all of )?this/ })).toBeVisible();
  await expect(page.getByTestId('arrow')).toBeVisible();
  const next = await structureOnScreen(page);
  const file = next.id.replaceAll('-', '');
  expect(asked.filter((url) => url.includes(file))).toEqual([]);
});

for (const [phone, width, height, visible] of [['Android', 360, 740, 420], ['iPhone', 390, 844, 463], ['small iPhone', 375, 667, 407]] as const) {
  test(`${phone}: a full session with the keyboard open`, async ({ page }) => {
    const isAndroid = phone === 'Android';
    await page.setViewportSize({ width, height });
    // Android's keyboard makes the page shorter. An iPhone only tells `visualViewport`, so that part is played here
    if (!isAndroid) {
      await page.addInitScript(() => {
        const view = Object.assign(new EventTarget(), { height: innerHeight, width: innerWidth, scale: 1, pageTop: 0, offsetTop: 0 });
        Object.defineProperty(window, 'visualViewport', { value: view });
      });
    }
    await openAnatomy(page);
    // Each of these has a highlight
    await startSet(page, 'Upper abdomen');
    await expect(box(page)).toBeFocused();
    if (isAndroid) await page.setViewportSize({ width, height: visible });
    else {
      await page.evaluate((to) => {
        Object.assign(window.visualViewport!, { height: to });
        window.visualViewport!.dispatchEvent(new Event('resize'));
      }, visible);
    }

    const expectAllInView = async () => {
      for (const part of [page.getByRole('img', { name: /with an arrow at one structure/ }), box(page), page.getByRole('button', { name: /^(Enter|Next)$/ }), page.getByRole('button', { name: /^End/ })]) {
        const { x, y, width: w, height: h } = (await part.boundingBox())!;
        expect(x).toBeGreaterThanOrEqual(0);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(x + w).toBeLessThanOrEqual(width);
        expect(y + h).toBeLessThanOrEqual(visible);
      }
      const scan = (await page.getByRole('img', { name: /with an arrow at one structure/ }).boundingBox())!;
      expect(scan.width).toBeGreaterThan(190);
      await expect(box(page)).toBeFocused();
    };
    await expectAllInView();
    for (let i = 0; i < 4; i++) await answerRight(page);
    await expectAllInView();
    // Buttons on the scan don't close the keyboard
    await page.getByRole('button', { name: 'Highlight' }).click();
    await expect(box(page)).toBeFocused();
    await box(page).fill('xqzw');
    await page.getByRole('button', { name: 'Enter' }).click();
    await expect(status(page)).toContainText('It’s the');
    await expectAllInView();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(box(page)).toBeFocused();
    await answerRight(page);
    await page.getByRole('button', { name: /^End/ }).click();
    await expect(page.getByText('right, 1 wrong')).toBeVisible();
  });
}

test('a set stays on one scan, scrolls from structure to structure, and ends by itself', async ({ page }) => {
  await openAnatomy(page);
  await startSet(page, 'Upper abdomen');
  const stack = page.getByRole('img', { name: /with an arrow at one structure/ });
  const canvas = await stack.locator('canvas').elementHandle();
  const slider = page.getByRole('slider');
  const asked: string[] = [];
  let last = -1;
  for (let i = 1; i <= 6; i++) {
    await expect(page.getByRole('heading', { name: new RegExp(`^What’s (all of )?this.*\\? ${i} of 6`) })).toBeVisible();
    await expect(page.getByTestId('arrow')).toBeVisible();
    const { id, name } = await structureOnScreen(page);
    asked.push(id);
    // The scroll bar has a dot for each structure
    await expect(page.getByTestId(/^stop/)).toHaveCount(6);
    await expect(page.getByTestId('stop next')).toHaveCount(6 - i);
    await expect(page.getByTestId('stop wrong')).toHaveCount(i > 2 ? 1 : 0);
    // It ends on the structure's own image, further on in the same scan
    const { image } = inventedLibrary.marks.find((mark) => mark.structure === id)!;
    const from = Math.min(...inventedLibrary.marks.filter((mark) => UPPER_ABDOMEN.includes(mark.structure)).map((mark) => mark.from));
    await expect(slider).toHaveValue(String(image - from));
    expect(image).toBeGreaterThanOrEqual(last);
    last = image;
    expect(await canvas!.evaluate((element) => element.isConnected)).toBe(true);
    await box(page).fill(i === 2 ? 'xqzw' : name);
    await box(page).press('Enter');
    if (i === 2) await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  expect([...asked].sort()).toEqual([...UPPER_ABDOMEN].sort());
  // The missed one comes back at the end
  await expect(page.getByRole('heading', { name: /^What’s (all of )?this.*Once more/ })).toBeVisible();
  await box(page).fill(asked[1].replaceAll('-', ' '));
  await box(page).press('Enter');
  await expect(page.getByRole('heading', { name: 'Upper abdomen done!' })).toBeVisible();
  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(page.getByRole('heading', { name: /^What’s (all of )?this.* 1 of 6/ })).toBeVisible();
});

test('a large structure shows its whole edge, and a part of it gets another try', async ({ page }) => {
  await openAnatomy(page);
  await startSet(page, 'Upper abdomen');
  for (let i = 0; i < UPPER_ABDOMEN.length && (await structureOnScreen(page)).id !== 'liver'; i++) {
    await expect(page.getByTestId('arrow')).toBeVisible();
    await expect(page.getByTestId('edge')).toHaveCount(0);
    await answerRight(page);
  }
  await expect(status(page)).toHaveText(/^What’s all of this\?/);
  await expect(page.getByTestId('edge')).toHaveAttribute('fill', 'none');
  await expect(page.getByTestId('arrow')).toBeVisible();
  await expect(page.getByTestId('highlight')).toHaveCount(0);
  await box(page).fill('caudate lobe');
  await box(page).press('Enter');
  await expect(status(page)).toContainText('Too narrow. Right spot, but name the whole structure.');
  await answerRight(page);
});
