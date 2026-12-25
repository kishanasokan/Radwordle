import { test, expect } from '@playwright/test';

/** The Featured Case lab card on its own page, with invented results. */

for (const width of [320, 390, 1440]) {
  test(`nothing in a lab card is cut off or overlaps at ${width}px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/dev/labs');
    // After a guess a bubble also holds an icon, so the card is at its narrowest
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    const cards = page.getByRole('group', { name: 'Lab results' });
    await expect(cards).toHaveCount(3);

    const problems = await cards.evaluateAll((all) => all.flatMap((card) => {
      const edge = card.getBoundingClientRect();
      const outside = [...card.querySelectorAll('span:not(.sr-only), h3, p')].filter((part) => {
        const box = part.getBoundingClientRect();
        return box.left < edge.left || box.right > edge.right;
      });
      const overlapping = [...card.querySelectorAll('li')].filter((row) => {
        const [name, result] = [...row.firstElementChild!.children].map((part) => part.getBoundingClientRect());
        return name.right > result.left && name.bottom > result.top + 2;
      });
      return [...outside, ...overlapping].map((part) => part.textContent);
    }));
    expect(problems).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}
