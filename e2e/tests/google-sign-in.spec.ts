import { test, expect } from '@playwright/test';
import { longTimePlayer } from '../../__tests__/fixtures/playerData';
import { getDayNumber } from '../../lib/gameLogic';
import {
  button, checkLayout, closeDevices, connect, devicesOf, goToGoogle, HINT, LAPTOP, newAccount, numbers, openDevice, otherPlayer, PHONE, readOwn,
  saveProgress, signIn, title, waitAMinute,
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

test('a player who isn’t synced continues with Google: nothing changes on the first device, and the second has it all', async ({ browser }) => {
  const account = newAccount();
  const phone = await openDevice(browser, PHONE, player());
  const before = await readOwn(phone);
  await phone.goto('/');
  await phone.getByRole('button', { name: 'Menu' }).click();
  await phone.getByRole('link', { name: 'Save progress' }).click();
  await goToGoogle(phone, account);
  await expect(title(phone, 'Save your progress with Google?')).toBeFocused();
  await expect(phone).toHaveURL(/\/sync$/);
  expect(await numbers(phone, 'This device')).toEqual(['40', '17']);
  await button(phone, 'Save this progress').click();
  await expect(title(phone, CONNECTED)).toBeFocused();
  await expect(phone.getByText(`This device is synced with ${HINT}.`)).toBeVisible();
  expect(await numbers(phone, 'All your devices together')).toEqual(['40', '98', '17', '22']);
  expect(await readOwn(phone)).toEqual(before);
  await phone.reload();
  await expect(title(phone, CONNECTED)).toBeVisible();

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
  await expect(devicesOf(phone)).toHaveCount(2);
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
  // Google doesn't allow its button without its logo, or in another font
  await expect.poll(() => button(page, 'Continue with Google').locator('img').evaluate((logo: HTMLImageElement) => logo.naturalWidth)).toBe(80);
  await expect.poll(() => page.evaluate(() => [...document.fonts].find(({ family }) => /Google Sans/.test(family))?.status)).toBe('loaded');
  await expect(button(page, 'Continue with Google')).toHaveCSS('font-family', /^"Google Sans"/);
  await button(page, 'Continue with Google').click();
  await page.waitForURL(/\/google\/auth\?/);
  await page.goBack();
  await expect(button(page, 'Continue with Google')).toHaveAttribute('aria-disabled', 'false');
  await goToGoogle(page, newAccount());
  await expect(title(page, 'Save your progress with Google?')).toBeVisible();
});

test('a browser that lost everything has it all again after signing in', async ({ browser }) => {
  const page = await openDevice(browser, PHONE, player());
  const account = await saveProgress(page);
  await page.context().clearCookies();
  await page.goto('/favicon.png');
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise((resolve) => (indexedDB.deleteDatabase('radiordle_identity').onsuccess = resolve));
    localStorage.setItem('radiordle_cookie_consent', 'accepted');
  });
  await page.goto('/sync');
  expect(await numbers(page, 'This device')).toEqual(['0', '0', '0']);
  await connect(page, account, null);
  expect(await numbers(page, 'All your devices together')).toEqual(['40', '98', '17', '22']);
});

test('a second account opens the same progress, and works without the first', async ({ browser }) => {
  const phone = await openDevice(browser, PHONE, player());
  const first = await saveProgress(phone);
  const second = newAccount().replace('player', 'work');
  await button(phone, 'Use another account too').click();
  await expect(title(phone, 'Use another account too')).toBeFocused();
  await goToGoogle(phone, second);
  await expect(phone.getByText('w•••@example.com can open your progress now.')).toBeVisible();
  await expect(phone.getByRole('heading', { name: 'Your Google accounts' }).locator('xpath=..').getByRole('listitem')).toHaveText([`${HINT}Remove`, 'w•••@example.comRemove']);

  // This laptop has no games, so there is nothing to choose
  const laptop = await openDevice(browser, LAPTOP);
  await connect(laptop, second, null);
  expect(await numbers(laptop, 'All your devices together')).toEqual(['40', '98', '17', '22']);

  // The first account is gone, and no device notices
  await button(laptop, `Remove ${HINT}`).click();
  await button(laptop, 'Remove').click();
  await expect(laptop.getByText(`${HINT} was removed.`)).toBeVisible();
  await waitAMinute(phone);
  await phone.reload();
  await expect(phone.getByRole('heading', { name: 'Your Google account', exact: true })).toBeVisible();
  expect(await numbers(phone, 'All your devices together')).toEqual(['40', '98', '17', '22']);
  const tablet = await openDevice(browser, PHONE);
  await signIn(tablet, first);
  await expect(tablet.getByText(`You’re signed in as ${HINT}. Nothing is saved with this account yet.`)).toBeVisible();
});

test('two saved progresses become one, after the player has seen both', async ({ browser }) => {
  const phone = await openDevice(browser, PHONE, otherPlayer());
  const account = await saveProgress(phone);
  const laptop = await openDevice(browser, LAPTOP, player());
  const own = await saveProgress(laptop);
  const addAccount = async () => {
    await button(laptop, 'Use another account too').click();
    await goToGoogle(laptop, account);
  };

  await addAccount();
  await expect(title(laptop, 'Combine both?')).toBeFocused();
  expect(await numbers(laptop, 'Saved here now')).toEqual(['40', '17']);
  expect(await numbers(laptop, 'With the other account')).toEqual(['5', '5']);
  await button(laptop, 'Keep them apart').click();
  expect(await numbers(laptop, 'All your devices together')).toEqual(['40', '98', '17', '22']);

  await addAccount();
  await button(laptop, 'Combine them').click();
  await expect(laptop.getByText('Everything is combined now.')).toBeVisible();
  expect(await numbers(laptop, 'All your devices together')).toEqual(['45', '98', '17', '22']);
  await expect(devicesOf(laptop)).toHaveCount(2);
  await waitAMinute(phone);
  await phone.reload();
  await expect(devicesOf(phone)).toHaveCount(2);
  expect(await numbers(phone, 'All your devices together')).toEqual(['45', '98', '17', '22']);

  // The laptop's own account opens everything too
  const tablet = await openDevice(browser, PHONE);
  await connect(tablet, own, null);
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

test('every step fits every width and works by keyboard', async ({ browser }) => {
  const phone = await openDevice(browser, PHONE, otherPlayer());
  const account = await saveProgress(phone);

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

  await signIn(page, newAccount());
  await expect(title(page, 'Save your progress with Google?')).toBeFocused();
  await checkLayout(page, 'save');
  await press('Save this progress');
  await expect(title(page, CONNECTED)).toBeFocused();
  await checkLayout(page, 'connected');
  await press('Use another account too');
  await expect(title(page, 'Use another account too')).toBeFocused();
  await checkLayout(page, 'another account');
  await goToGoogle(page, account);
  await expect(title(page, 'Combine both?')).toBeFocused();
  await checkLayout(page, 'combine');
  await press('Combine them');
  await expect(title(page, CONNECTED)).toBeFocused();
  await checkLayout(page, 'connected with two accounts');
  for (const name of ['Stop syncing this device', 'Delete saved progress']) {
    await press(name);
    await expect(title(page, `${name}?`)).toBeFocused();
    await checkLayout(page, name);
    await press('Cancel');
    await expect(title(page, CONNECTED)).toBeFocused();
  }
});
