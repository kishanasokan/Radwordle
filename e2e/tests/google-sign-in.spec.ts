import { test, expect, type Page } from '@playwright/test';
import { longTimePlayer } from '../../__tests__/fixtures/playerData';
import { getDayNumber } from '../../lib/gameLogic';
import {
  button, checkLayout, closeDevices, connect, createCode, enterCode, LAPTOP, numbers, openDevice, otherPlayer, PHONE, readOwn, title, waitAMinute,
} from '../fixtures/syncDevices';

/**
 * Saving progress with Google (FEATURED_PLAN.md S05, §9.5), with the real routes, a real Postgres and a
 * stand-in for Google's own pages (e2e/fixtures/fakeGoogle.mjs). What the site refuses is in
 * __tests__/integration/api/syncGoogle.test.ts.
 */

test.describe.configure({ timeout: 90_000 });
test.afterEach(closeDevices);

const player = () => longTimePlayer(getDayNumber()).localStorage;
const CONNECTED = 'Your progress is saved';
let accounts = 0;
/** The database stays from one test to the next, so each needs an account of its own. */
const newAccount = () => `player-${Date.now()}-${++accounts}@example.com`;
/** As the page shows it. */
const HINT = 'p•••@example.com';

/** "Continue with Google", up to the site's own page again. Null cancels. */
async function goToGoogle(page: Page, account: string | null) {
  await button(page, 'Continue with Google').click();
  await page.waitForURL(/\/google\/auth\?/);
  const url = new URL(page.url());
  url.searchParams.set('account', account ?? '');
  await page.goto(url.toString());
}
async function signIn(page: Page, account: string | null) {
  await page.goto('/sync');
  await goToGoogle(page, account);
}

test('one account saves the progress on the first device and opens it on the second', async ({ browser }) => {
  const account = newAccount();
  const phone = await openDevice(browser, PHONE, player());
  const before = await readOwn(phone);
  await signIn(phone, account);
  await expect(title(phone, 'Save your progress with Google?')).toBeFocused();
  await expect(phone).toHaveURL(/\/sync$/);
  await expect(phone.getByText(`You’re signed in as ${HINT}.`)).toBeVisible();
  expect(await numbers(phone, 'This device')).toEqual(['40', '17']);
  await button(phone, 'Save this progress').click();
  await expect(title(phone, CONNECTED)).toBeFocused();
  expect(await readOwn(phone)).toEqual(before);

  const laptop = await openDevice(browser, LAPTOP, otherPlayer());
  await signIn(laptop, account);
  await expect(title(laptop, 'Combine your progress?')).toBeFocused();
  expect(await numbers(laptop, 'This device')).toEqual(['5', '5']);
  expect(await numbers(laptop, 'Your saved progress')).toEqual(['40', '17']);
  await button(laptop, 'Combine them').click();
  await expect(title(laptop, CONNECTED)).toBeFocused();
  expect(await numbers(laptop, 'All your devices together')).toEqual(['45', '98', '17', '22']);
  await waitAMinute(phone);
  await phone.reload();
  await expect(phone.getByRole('listitem')).toHaveCount(2);
  expect(await numbers(phone, 'All your devices together')).toEqual(['45', '98', '17', '22']);

  // Nothing of the account but its shortened address is on the device, and no cookie of the sign-in is left
  const kept = await phone.evaluate(() => document.documentElement.outerHTML + JSON.stringify(localStorage) + document.cookie);
  expect(kept).toContain(HINT);
  expect(kept).not.toContain(account.slice(0, -'@example.com'.length));
  expect((await phone.context().cookies('http://localhost:3000/api/sync')).map(({ name }) => name).filter((name) => /radiordle_(sync|google)/.test(name))).toEqual(['radiordle_sync']);
});

test('cancelling at Google, or coming back with an old address, changes nothing', async ({ browser }) => {
  const page = await openDevice(browser, PHONE, player());
  const before = await readOwn(page);
  await signIn(page, null);
  await expect(page.getByText('You didn’t sign in with Google. Nothing has changed.')).toBeVisible();
  expect(await numbers(page, 'This device')).toEqual(['40', '98', '17']);

  // Someone else's link, or the Back button long after
  await page.goto('/api/sync/google/callback?code=4/something&state=something');
  await expect(page.getByText('Signing in with Google didn’t work. Nothing has changed. Try again.')).toBeVisible();
  await expect(page).toHaveURL(/\/sync$/);
  await page.goto('/sync?google=done');
  await expect(page.getByText('That sign-in has run out. Continue with Google again.')).toBeVisible();
  expect(await readOwn(page)).toEqual(before);
});

test('the browser’s Back button at Google leads to a page that still works', async ({ browser }) => {
  const page = await openDevice(browser, PHONE, player());
  await page.goto('/sync');
  // Google doesn't allow its button without its logo
  await expect.poll(() => button(page, 'Continue with Google').locator('img').evaluate((logo: HTMLImageElement) => logo.naturalWidth)).toBe(80);
  await button(page, 'Continue with Google').click();
  await page.waitForURL(/\/google\/auth\?/);
  await page.goBack();
  await expect(button(page, 'Continue with Google')).toHaveAttribute('aria-disabled', 'false');
  await goToGoogle(page, newAccount());
  await expect(title(page, 'Save your progress with Google?')).toBeVisible();
});

test('Google opens the progress of a player who has lost the code', async ({ browser }) => {
  const account = newAccount();
  const phone = await openDevice(browser, PHONE, player());
  await createCode(phone);
  await goToGoogle(phone, account);
  await expect(phone.getByText(`${HINT} can open your progress now.`)).toBeVisible();
  await expect(phone.getByRole('heading', { name: 'Your Google account' })).toBeVisible();
  await expect(button(phone, 'Continue with Google')).toHaveCount(0);

  const laptop = await openDevice(browser, LAPTOP);
  await signIn(laptop, account);
  await button(laptop, 'Combine them').click();
  await expect(title(laptop, CONNECTED)).toBeVisible();
  expect(await numbers(laptop, 'All your devices together')).toEqual(['40', '98', '17', '22']);
});

test('two saved progresses become one, after the player has seen both', async ({ browser }) => {
  const account = newAccount();
  const phone = await openDevice(browser, PHONE, otherPlayer());
  await signIn(phone, account);
  await button(phone, 'Save this progress').click();
  await expect(title(phone, CONNECTED)).toBeVisible();
  const laptop = await openDevice(browser, LAPTOP, player());
  const code = await createCode(laptop);

  await goToGoogle(laptop, account);
  await expect(title(laptop, 'Combine both?')).toBeFocused();
  expect(await numbers(laptop, 'Your progress here')).toEqual(['40', '17']);
  expect(await numbers(laptop, 'Saved with Google')).toEqual(['5', '5']);
  await button(laptop, 'Keep them apart').click();
  expect(await numbers(laptop, 'All your devices together')).toEqual(['40', '98', '17', '22']);

  await goToGoogle(laptop, account);
  await button(laptop, 'Combine them').click();
  await expect(laptop.getByText('Everything is combined now.')).toBeVisible();
  expect(await numbers(laptop, 'All your devices together')).toEqual(['45', '98', '17', '22']);
  await expect(laptop.getByRole('listitem')).toHaveCount(2);
  await waitAMinute(phone);
  await phone.reload();
  await expect(phone.getByRole('listitem')).toHaveCount(2);
  expect(await numbers(phone, 'All your devices together')).toEqual(['45', '98', '17', '22']);

  // The code opens everything too
  const tablet = await openDevice(browser, PHONE);
  await connect(tablet, code);
  expect(await numbers(tablet, 'All your devices together')).toEqual(['45', '98', '17', '22']);
});

test('deleted progress comes back with Google, or stays deleted', async ({ browser }) => {
  const account = newAccount();
  const page = await openDevice(browser, PHONE, player());
  const save = async () => {
    await signIn(page, account);
    await button(page, 'Save this progress').click();
    await expect(title(page, CONNECTED)).toBeVisible();
  };
  const remove = async () => {
    await button(page, 'Delete saved progress').click();
    await button(page, 'Delete saved progress').click();
    await expect(page.getByText(/^Your saved progress is deleted\. Until \w+ \d+, your Google account can bring it back\.$/)).toBeVisible();
  };
  await save();
  await remove();
  await goToGoogle(page, account);
  await expect(title(page, 'Bring your progress back?')).toBeFocused();
  await button(page, 'Combine them').click();
  await expect(title(page, CONNECTED)).toBeVisible();
  expect(await numbers(page, 'All your devices together')).toEqual(['40', '98', '17', '22']);

  await remove();
  await goToGoogle(page, account);
  await button(page, 'Leave it deleted and start new').click();
  await expect(title(page, CONNECTED)).toBeVisible();
  // Another device finds only the new one
  const laptop = await openDevice(browser, LAPTOP, otherPlayer());
  await signIn(laptop, account);
  await expect(title(laptop, 'Combine your progress?')).toBeVisible();
  expect(await numbers(laptop, 'Your saved progress')).toEqual(['40', '17']);
});

test('progress that only Google opens can get a code', async ({ browser }) => {
  const page = await openDevice(browser, PHONE, player());
  await signIn(page, newAccount());
  await button(page, 'Save this progress').click();
  await button(page, 'Create a code').click();
  await page.getByLabel('First part of your code').fill('shared');
  await button(page, 'Create my code').click();
  const code = (await page.getByTestId('sync-code').textContent())!;
  await button(page, 'I’ve saved my code').click();
  await expect(page.getByText('Your code can open your progress now.')).toBeVisible();
  const laptop = await openDevice(browser, LAPTOP);
  await enterCode(laptop, code);
  await expect(title(laptop, 'Combine your progress?')).toBeVisible();
  expect(await numbers(laptop, 'Your saved progress')).toEqual(['40', '17']);
});

test('every step fits every width and works by keyboard', async ({ browser }) => {
  const account = newAccount();
  const phone = await openDevice(browser, PHONE, otherPlayer());
  await signIn(phone, account);
  await checkLayout(phone, 'save');
  await button(phone, 'Save this progress').click();
  await expect(title(phone, CONNECTED)).toBeVisible();
  await checkLayout(phone, 'connected with Google only');

  const page = await openDevice(browser, LAPTOP, player());
  await page.goto('/sync');
  await expect(button(page, 'Continue with Google')).toBeVisible();
  await checkLayout(page, 'start');
  /** Tab until the button has the focus, and then Enter. */
  const press = async (name: string) => {
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press('Tab');
      if (await button(page, name).evaluateAll((all) => all.includes(document.activeElement as HTMLElement))) break;
    }
    await expect(button(page, name)).toBeFocused();
    await page.keyboard.press('Enter');
  };
  await press('Continue with Google');
  await page.getByRole('link', { name: 'Cancel' }).press('Enter');
  await expect(title(page, 'Save your progress')).toBeFocused();
  await signIn(page, account);
  await expect(title(page, 'Combine your progress?')).toBeFocused();
  await checkLayout(page, 'choose');
  await press('Back');

  await createCode(page);
  await checkLayout(page, 'connected with a code');
  await goToGoogle(page, account);
  await expect(title(page, 'Combine both?')).toBeFocused();
  await checkLayout(page, 'combine');
  await press('Combine them');
  await expect(title(page, CONNECTED)).toBeFocused();
  await checkLayout(page, 'connected with both');
});
