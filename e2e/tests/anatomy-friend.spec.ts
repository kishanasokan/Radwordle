import { expect, test, type Browser, type Page } from '@playwright/test';
import { inventedLibrary } from '../../__tests__/fixtures/anatomy/inventedLibrary';
import type { MatchState } from '../../lib/anatomy/match';
import { anatomyData, box, openAnatomy } from '../fixtures/anatomy';

/** Two browsers play each other on invented scans, through the real route and a real Postgres (ANATOMY_PLAN.md §8). */

/** What each page heard last from the server. */
const heard = new WeakMap<Page, MatchState>();

async function openPlayer(browser: Browser, viewport = { width: 1440, height: 900 }) {
  // From an address of its own, because one address can only make 100 matches in 10 minutes
  const page = await (await browser.newContext({ viewport, extraHTTPHeaders: { 'x-forwarded-for': `test-${Math.random()}` } })).newPage();
  await page.addInitScript(() => localStorage.setItem('radiordle_cookie_consent', 'accepted'));
  page.on('response', async (response) => {
    if (!response.url().endsWith('/api/anatomy/match') || !response.ok()) return;
    const state = await response.json().catch(() => null);
    if (state?.status === 'ok') heard.set(page, state);
  });
  return page;
}

const main = (page: Page) => page.getByRole('main');
const timer = (page: Page) => page.getByRole('timer');
const structureAt = (page: Page, round: number) => {
  const { structure } = inventedLibrary.marks.find(({ id }) => id === heard.get(page)!.marks[round])!;
  return inventedLibrary.structures.find(({ id }) => id === structure)!;
};

const readyButton = (page: Page) => page.getByRole('button', { name: 'Ready', exact: true });

/** The host sets up a match, and the friend opens the link. Returns its path. */
async function meet(host: Page, friend: Page, game: 'Battle' | 'Blitz', picks: string[] = []) {
  await openAnatomy(host);
  await main(host).getByRole('button', { name: /^Play a friend/ }).click();
  await main(host).getByRole('button', { name: new RegExp(`^${game}`) }).click();
  for (const name of picks) await main(host).getByRole('group', { name: 'Structures' }).getByRole('button', { name, exact: true }).click();
  await main(host).getByRole('button', { name: 'Create a room' }).click();
  await expect(host).toHaveURL(/\/a\/[2-9A-Z]{6}$/);
  await expect(readyButton(host)).toBeVisible();
  const path = new URL(host.url()).pathname;
  await expect(main(host)).toContainText(path);
  await friend.goto(path);
  await expect(readyButton(friend)).toBeVisible();
  return path;
}

async function start(host: Page, friend: Page) {
  await readyButton(host).click();
  await expect(host.getByRole('button', { name: 'You’re ready' })).toBeVisible();
  await readyButton(friend).click();
  await Promise.all([host, friend].map(async (page) => {
    const countdown = page.locator('[class*="countdown"]');
    await expect(countdown).toContainText(/Ready|Set|Go!/);
    await expect(countdown).toHaveCount(0);
  }));
}

const isOn = (page: Page, round: number) => expect(timer(page)).toHaveText(new RegExp(`^\\d+${round} of`), { timeout: 15_000 });

test('a Battle: the first to name it scores, on both screens', async ({ browser }) => {
  test.slow();
  const [host, friend] = [await openPlayer(browser), await openPlayer(browser, { width: 390, height: 844 })];
  await meet(host, friend, 'Battle', ['5']);
  await start(host, friend);

  // 1: the host is first
  await isOn(host, 1);
  const first = structureAt(host, 0);
  await box(host).fill('xqzw jjk');
  await box(host).press('Enter');
  await expect(host.getByText(/−1 point\. Keep trying!/)).toBeVisible();
  await expect(host.getByRole('banner')).toContainText('You−1');
  // The same again doesn't cost more
  await box(host).press('Enter');
  await expect(host.getByText(/Keep trying!/)).not.toContainText('−1');
  await box(host).fill(first.name);
  await box(host).press('Enter');
  await expect(host.getByText(`You got it first! ${first.name}`)).toBeVisible();
  await expect(friend.getByText(/^Your friend got it: /)).toBeVisible();

  // 2: the friend is first
  await isOn(friend, 2);
  await expect(box(friend)).toHaveValue('');
  await friend.waitForTimeout(600); // nobody types it faster
  await box(friend).fill(structureAt(friend, 1).name);
  await box(friend).press('Enter');
  await expect(friend.getByText(/^You got it first!/)).toBeVisible();
  await expect(host.getByText(/^Your friend got it: /)).toBeVisible();

  // 3: nobody. The host is still typing, so there is more time
  await isOn(host, 3);
  await box(host).fill('almo');
  await expect(host.getByRole('heading', { name: 'Finish typing!' })).toBeVisible({ timeout: 12_000 });
  await expect(host.getByText(/^Time’s up: /)).toBeVisible({ timeout: 12_000 });
  await expect(friend.getByText(/^Time’s up: /)).toBeVisible();

  // 4: the friend loads the page again, and is back in the same match with the same score
  await friend.reload();
  await expect(friend.getByRole('banner')).toContainText('You1');
  await isOn(friend, 4);
  await friend.waitForTimeout(600);
  await box(friend).fill(structureAt(friend, 3).name);
  await box(friend).press('Enter');
  await expect(friend.getByText(/^You got it first!/)).toBeVisible();

  // 5
  await isOn(friend, 5);
  await friend.waitForTimeout(600);
  await box(friend).fill(structureAt(friend, 4).name);
  await box(friend).press('Enter');

  await expect(friend.getByRole('heading', { name: 'You won!' })).toBeVisible();
  const points = (page: Page) => page.getByRole('list', { name: 'Points' }).getByRole('listitem');
  await expect(points(friend)).toContainText([/3.*You.*3 right, 0 wrong/, /0.*Friend.*1 right, 1 wrong/]);
  await expect(friend.getByRole('img', { name: 'Winner' })).toHaveCount(1);
  await expect(host.getByRole('heading', { name: 'Your friend won' })).toBeVisible();
  await expect(points(host)).toContainText([/0.*You/, /3.*Friend/]);
  await expect(host.getByText('Time’s up', { exact: true })).toBeVisible();
  // One right, and one that ran out. Those the friend was faster at don't count
  expect(Object.values(await anatomyData(host, 'counts')).sort()).toEqual([[1, 0], [1, 1]]);
  expect(await anatomyData(host, 'bests')).toEqual({});

  // Again, in the same pair
  await friend.getByRole('button', { name: 'Play again' }).click();
  await expect(readyButton(friend)).toBeVisible();
  await expect(host.getByText('Your friend wants to play again')).toBeVisible({ timeout: 8000 });
  await host.getByRole('button', { name: 'Play again' }).click();
  await expect(readyButton(host)).toBeVisible();
  await expect(friend.getByText('Not ready')).toHaveCount(2);
});

test('a Blitz: the same structures and choices, and the most right wins', async ({ browser }) => {
  test.slow();
  const [host, friend] = [await openPlayer(browser), await openPlayer(browser)];
  for (const page of [host, friend]) await page.clock.install();
  await meet(host, friend, 'Blitz');
  await start(host, friend);

  const choices = (page: Page) => page.getByRole('region', { name: 'Answer' }).getByRole('button');
  const names = async (page: Page) => (await choices(page).allInnerTexts()).map((text) => text.split('\n').at(-1)!);
  const take = async (page: Page, round: number, isRight = true) => {
    const { name } = structureAt(page, round);
    await expect.poll(async () => (await names(page)).includes(name)).toBe(true);
    const at = (await names(page)).findIndex((other) => (other === name) === isRight);
    await choices(page).nth(at).click();
    await expect(choices(page).and(page.locator('[data-state="right"]'))).toHaveCount(1);
    await expect(choices(page).and(page.locator('[data-state]'))).toHaveCount(0);
  };

  expect(await names(host)).toEqual(await names(friend));
  await take(host, 0);
  await take(friend, 0, false);
  expect(await names(host)).toEqual(await names(friend));
  await take(host, 1);
  await take(friend, 1);
  await expect(friend.getByRole('banner')).toContainText(/You0.*2Friend/);

  // Back after the page was loaded again, at the same structure
  await host.reload();
  await expect(host.getByRole('banner')).toContainText('You2');
  await take(host, 2);

  for (const page of [host, friend]) await page.clock.fastForward(60_000);
  await expect(host.getByRole('heading', { name: 'You won!' })).toBeVisible();
  await expect(friend.getByRole('heading', { name: 'Your friend won' })).toBeVisible();
  await expect(friend.getByRole('list', { name: 'Points' })).toContainText(/0[^]*You[^]*1 right, 1 wrong[^]*3[^]*Friend[^]*3 right, 0 wrong/);
});

test('a link that is used or wrong says so, and a friend who leaves is seen', async ({ browser }) => {
  test.slow();
  const [host, friend, third] = [await openPlayer(browser), await openPlayer(browser), await openPlayer(browser)];
  const path = await meet(host, friend, 'Battle', ['5']);
  await third.goto(path.toLowerCase());
  await expect(third.getByText('Two others are already playing this match.')).toBeVisible();
  await third.goto('/a/ZZZZZZ');
  await expect(third.getByText('There’s no match with this code or link. They work for 24 hours.')).toBeVisible();
  await third.getByRole('button', { name: 'Anatomy menu' }).click();
  await expect(third).toHaveURL(/\/anatomy$/);

  await start(host, friend);
  await friend.getByRole('button', { name: 'Leave the match' }).click();
  await expect(friend.getByRole('heading', { name: /^Learn Anatomy/ })).toBeVisible();
  await expect(host.getByText('Friend left')).toBeVisible({ timeout: 25_000 });
});

test('a room code, names, and a Blitz of 1.5 minutes', async ({ browser }) => {
  test.slow();
  const [host, friend] = [await openPlayer(browser), await openPlayer(browser, { width: 390, height: 844 })];
  await openAnatomy(host);
  await main(host).getByRole('button', { name: /^Play a friend/ }).click();
  await main(host).getByRole('button', { name: /^Blitz/ }).click();
  await main(host).getByRole('group', { name: 'Minutes' }).getByRole('button', { name: '1.5' }).click();
  await main(host).getByRole('button', { name: 'Create a room' }).click();
  await expect(main(host)).toContainText('1.5 minutes');
  const code = new URL(host.url()).pathname.slice(3);

  await openAnatomy(friend);
  await main(friend).getByRole('button', { name: /^Play a friend/ }).click();
  const join = friend.getByRole('button', { name: 'Join' });
  await expect(join).toBeDisabled();
  await friend.getByLabel('Got a room code?').fill('ab2');
  await friend.getByLabel('Got a room code?').press('Enter');
  await expect(friend.getByText('A room code has 6 letters and numbers.')).toBeVisible();
  await friend.getByLabel('Got a room code?').fill(code.toLowerCase());
  await join.click();
  await expect(friend).toHaveURL(new RegExp(`/a/${code}$`));

  await friend.getByLabel('Your name').fill('  Bo ');
  await friend.getByLabel('Your name').press('Enter');
  await host.getByLabel('Your name').fill('Ana');
  await readyButton(host).click(); // saves the name too
  await expect(friend.getByRole('list', { name: 'Players' })).toContainText(/Ana.*Ready/);
  await expect(host.getByRole('list', { name: 'Players' })).toContainText(/Bo.*Not ready/);
  // Changed their mind, and then ready again
  await host.getByRole('button', { name: 'You’re ready' }).click();
  // Three quick presses are three presses, and the last one counts
  await host.evaluate(() => [1, 2].forEach(() => Array.from(document.querySelectorAll('button')).find((button) => /ready$/i.test(button.innerText))!.click()));
  await expect(friend.getByRole('list', { name: 'Players' })).toContainText(/Ana.*Not ready/);
  await start(host, friend);
  await expect(timer(host)).toHaveText(/^1:[12]\d$/);
  await expect(host.getByRole('banner')).toContainText('Bo');
  await expect(friend.getByRole('banner')).toContainText('Ana');
  // Kept for the next match
  expect((await anatomyData(friend, 'settings')).name).toBe('Bo');
});

test('a lost connection says so, and the match goes on afterwards', async ({ browser }) => {
  test.slow();
  const [host, friend] = [await openPlayer(browser), await openPlayer(browser)];
  await meet(host, friend, 'Battle', ['5']);
  await start(host, friend);
  await friend.context().setOffline(true);
  await expect(friend.getByText('No connection. Trying again…')).toBeVisible({ timeout: 10_000 });
  await friend.context().setOffline(false);
  await expect(friend.getByText('No connection. Trying again…')).toHaveCount(0, { timeout: 10_000 });
  await isOn(friend, 2);
});

for (const [width, height] of [[320, 568], [390, 844], [390, 460], [768, 1024], [1100, 720], [1920, 1080]]) {
  test(`every screen fits at ${width} × ${height}`, async ({ browser }) => {
    test.slow();
    const [host, friend] = [await openPlayer(browser, { width, height }), await openPlayer(browser, { width, height })];
    const fits = async (page: Page, axis: 'x' | 'both') => {
      // The skeletons never stand still, so theirs don't count
      await page.evaluate(() => Promise.all(document.getAnimations().filter(({ effect }) => effect?.getComputedTiming().endTime !== Infinity).map((animation) => animation.finished.catch(() => {}))));
      const [x, y] = await main(page).evaluate((element) => [element.scrollWidth - element.clientWidth, element.scrollHeight - element.clientHeight]);
      expect(x).toBe(0);
      if (axis === 'both') expect(y).toBe(0);
      for (const button of await page.locator('main button, header [class*=versus] button').all()) {
        if (!(await button.isVisible())) continue;
        const { width: w, height: h } = (await button.boundingBox())!;
        expect(Math.min(w, h), await button.innerText()).toBeGreaterThanOrEqual(43.5);
      }
    };
    await openAnatomy(host);
    await main(host).getByRole('button', { name: /^Play a friend/ }).click();
    await fits(host, 'x');
    await meet(host, friend, 'Battle', ['5']);
    await fits(host, 'x');
    await start(host, friend);
    await isOn(host, 1);
    await fits(host, 'both');
    await expect(host.getByTestId('arrow')).toBeVisible();
  });
}
