/* "My coupons" in a real browser at 320 px, in every language: the list, the QR code and the
   short code, with no sideways scrolling and no page errors. */
const { test, expect } = require('@playwright/test');

const languages = { en: /[a-z]/i, ka: /[ა-ჰ]/, ru: /[а-я]/i };
const noSidewaysScroll = page =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

for (const [language, letters] of Object.entries(languages)) {
  test.describe('my coupons · ' + language, () => {
    test.use({ viewport: { width: 320, height: 640 } });
    let errors;
    test.beforeEach(async ({ page }) => {
      errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => {
        if (message.type() === 'error') errors.push(message.text());
      });
      await page.goto('/members');
      await page.locator('#language').selectOption(language);
      await expect(page.locator('html')).toHaveAttribute('lang', language);
    });
    test.afterEach(() => expect(errors).toEqual([]));

    test('a volunteer opens an issued coupon and sees the QR code', async ({ page }) => {
      // The caregiver asks for a coupon and the coordinator approves it.
      await page.locator('[data-signin="caregiver"]').click();
      await page.goto('/members/requests');
      await page.locator('#request-dog').selectOption('luna');
      await page.locator('#request-item').selectOption('food|bramblepaw');
      await page.locator('#request-reason').fill('Food for Luna');
      await page.locator('#request-form button[type="submit"]').click();
      await page.goto('/members');
      await page.locator('[data-signin="coordinator"]').click();
      await page.goto('/members/coordinator');
      await page.locator('[data-desk="approve"]').first().click();

      await page.goto('/members');
      await page.locator('[data-signin="caregiver"]').click();
      await page.goto('/members/coupons');
      const list = page.locator('#my-coupon-list');
      await expect(list.locator('article')).toHaveCount(1);
      await expect(list).toContainText(letters);
      await expect(list).toContainText('Bramblepaw Pet Shops');
      expect(await noSidewaysScroll(page)).toBe(true);

      // Opened with the keyboard.
      const open = list.locator('[data-coupon-open]');
      await open.focus();
      await page.keyboard.press('Enter');
      const qr = page.locator('#dialog svg.coupon-qr');
      await expect(qr).toBeVisible();
      await expect(page.locator('#dialog .coupon-short')).toContainText(/[A-Z2-9]{4}-[A-Z2-9]{4}/);
      const box = await qr.boundingBox();
      expect(box.width).toBeGreaterThan(200);
      expect(box.width).toBeLessThanOrEqual(320);
      expect(await noSidewaysScroll(page)).toBe(true);
      await page.keyboard.press('Escape');
      await expect(page.locator('#overlay')).not.toHaveClass(/show/);
    });
  });
}
