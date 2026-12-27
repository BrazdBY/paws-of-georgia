/* Public navigation: one line, no cut-off item, the rest in a "More" list. */
const { test, expect } = require('@playwright/test');

const languages = ['en', 'ka', 'ru'];
const widths = [320, 390, 768, 1280];
const hrefs = ['/give', '/dogs', '/fundraise', '/partners', '/hall-of-fame', '/transparency'];
const links = page => page.locator('nav.navlinks a');
const more = page => page.locator('nav.navlinks .nav-more > button');

async function open(page, language, width, path = '/') {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(path);
  await page.locator('#language').selectOption(language);
  await expect(page.locator('html')).toHaveAttribute('lang', language);
}

/* Shown links lie fully inside the bar and on one line; the page does not scroll sideways. */
async function expectOneLine(page, width) {
  const result = await page.evaluate(() => {
    const bar = document.querySelector('nav.navlinks').getBoundingClientRect();
    const shown = [...document.querySelectorAll('nav.navlinks > a, nav.navlinks > .nav-more > button')]
      .filter(el => el.offsetParent !== null)
      .map(el => el.getBoundingClientRect());
    return {
      bar: { left: bar.left, right: bar.right },
      boxes: shown.map(r => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom })),
      scrollWidth: document.documentElement.scrollWidth,
      barOverflow: document.querySelector('nav.navlinks').scrollWidth - document.querySelector('nav.navlinks').clientWidth,
    };
  });
  expect(result.scrollWidth).toBeLessThanOrEqual(width);
  expect(result.barOverflow).toBeLessThanOrEqual(1);
  for (const box of result.boxes) {
    expect(box.left).toBeGreaterThanOrEqual(result.bar.left - 1);
    expect(box.right).toBeLessThanOrEqual(result.bar.right + 1);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(width);
    // Same line as the first item.
    expect(Math.abs(box.top - result.boxes[0].top)).toBeLessThanOrEqual(8);
  }
}

for (const language of languages) {
  for (const width of widths) {
    test.describe(`${language} ${width}px`, () => {
      test('one line, nothing cut off, all six links once and reachable', async ({ page }) => {
        await open(page, language, width);
        await expectOneLine(page, width);
        await expect(links(page)).toHaveCount(6);
        expect(await links(page).evaluateAll(a => a.map(el => el.getAttribute('href')))).toEqual(hrefs);

        const hidden = await links(page).evaluateAll(a => a.filter(el => el.offsetParent === null).length);
        if (hidden === 0) {
          await expect(more(page)).toBeHidden();
        } else {
          await expect(more(page)).toBeVisible();
          await expect(more(page)).toHaveAttribute('aria-expanded', 'false');
          await more(page).click();
          await expect(more(page)).toHaveAttribute('aria-expanded', 'true');
          const box = await page.locator('.nav-more-list').boundingBox();
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(width);
          // The open list is above the page content.
          const top = await page.evaluate(() => {
            const r = document.querySelector('.nav-more-list').getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return !!hit.closest('.nav-more-list');
          });
          expect(top).toBe(true);
          await expectOneLine(page, width);
        }
        // Every link is reachable: shown, or in the list once opened.
        for (const href of hrefs) {
          const link = page.locator(`nav.navlinks a[href="${href}"]`);
          if (!(await link.isVisible())) await more(page).click();
          await expect(link).toBeVisible();
        }
      });

      test('the active page is marked, also inside the list', async ({ page }) => {
        await open(page, language, width, '/transparency');
        const current = page.locator('nav.navlinks a[aria-current="page"]');
        await expect(current).toHaveCount(1);
        await expect(current).toHaveAttribute('href', '/transparency');
        if (await more(page).isVisible()) {
          const inList = await current.evaluate(el => !!el.closest('.nav-more-list'));
          await expect(page.locator('.nav-more')).toHaveClass(inList ? /active/ : /^(?!.*active)/);
        }
      });
    });
  }
}

test.describe('"More" behaviour', () => {
  test.beforeEach(async ({ page }) => {
    await open(page, 'en', 320, '/transparency');
    await expect(more(page)).toBeVisible();
  });

  test('is a button wired to a list of plain links', async ({ page }) => {
    await expect(more(page)).toHaveAttribute('aria-controls', 'nav-more-list');
    await expect(page.locator('#nav-more-list')).toBeHidden();
    await expect(page.locator('[role="menu"], [role="menuitem"]')).toHaveCount(0);
    await expect(page.locator('#nav-more-list a')).not.toHaveCount(0);
  });

  test('links in the closed list cannot receive focus', async ({ page }) => {
    const target = page.locator('#nav-more-list a').first();
    await target.evaluate(el => el.focus());
    expect(await target.evaluate(el => el === document.activeElement)).toBe(false);
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement.closest('#nav-more-list'))).toBe(false);
    }
  });

  test('keyboard: Enter opens, Tab reaches the links, Escape closes and refocuses the button', async ({ page }) => {
    await more(page).focus();
    await page.keyboard.press('Enter');
    await expect(more(page)).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    await expect(page.locator('#nav-more-list a').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(more(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(more(page)).toBeFocused();
  });

  test('a click outside closes the list', async ({ page }) => {
    await more(page).click();
    await expect(more(page)).toHaveAttribute('aria-expanded', 'true');
    await page.locator('main').click({ position: { x: 5, y: 300 } });
    await expect(more(page)).toHaveAttribute('aria-expanded', 'false');
  });

  test('following a link closes the list', async ({ page }) => {
    await more(page).click();
    await page.locator('#nav-more-list a').first().click();
    await expect(more(page)).toHaveAttribute('aria-expanded', 'false');
  });

  test('a recalculation keeps the keyboard focus', async ({ page }) => {
    const first = links(page).first();
    await first.focus();
    await page.setViewportSize({ width: 330, height: 800 });
    await expect(page.locator('nav.navlinks :focus')).toBeVisible();
  });

  test('the label is translated', async ({ page }) => {
    await page.locator('#language').selectOption('ka');
    await expect(more(page)).toHaveText('მეტი');
    await page.locator('#language').selectOption('ru');
    await expect(more(page)).toHaveText('Ещё');
  });

  test('shows no button when everything fits', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(more(page)).toBeHidden();
    for (const link of await links(page).all()) await expect(link).toBeVisible();
  });
});

test('without JavaScript the six links wrap and stay available', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 800 } });
  const page = await context.newPage();
  await page.goto('/');
  await expect(links(page)).toHaveCount(6);
  expect(await links(page).evaluateAll(a => a.map(el => el.getAttribute('href')))).toEqual(hrefs);
  for (const link of await links(page).all()) await expect(link).toBeVisible();
  await expect(page.locator('nav.navlinks button')).toHaveCount(0);
  await context.close();
});
