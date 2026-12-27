/* The main visitor flows in a real browser, in every language. The simulated page in
   demo-smoke.cjs cannot show focus, file, canvas or Content Security Policy faults. */
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

const photo = path.join(__dirname, '../../assets/photos/luna.webp');
// Letters that prove the text is in the chosen language.
const languages = { en: /[a-z]/i, ka: /[ა-ჰ]/, ru: /[а-я]/i };

/* Presses Tab until the control has the focus, as a keyboard user would. */
async function tabTo(page, control) {
  for (let i = 0; i < 80; i++) {
    if (await control.evaluate(el => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error('Not reachable with the Tab key: ' + control);
}

for (const [language, letters] of Object.entries(languages)) {
  test.describe(language, () => {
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

    test('donation reaches the donor workspace and the campaign total', async ({ page }) => {
      await page.locator('[data-signin="donor"]').click();
      await expect(page).toHaveURL(/\/members\/impact$/);
      const contributed = Number((await page.locator('#my-total').textContent()).replace(/\D/g, ''));

      await page.goto('/');
      await expect(page.locator('#total-raised')).toHaveText('$1,988');
      await page.locator('[data-action="add-need"][data-need="food"]').click();
      await page.locator('#cart-fab').click();
      await expect(page.locator('#dialog-title')).toHaveText(letters);
      await page.locator('[data-action="confirm-pledge"]').click();

      await page.goto('/');
      await expect(page.locator('#total-raised')).toHaveText('$2,014');
      await expect(page.locator('#food-count')).toHaveText('8');
      await expect(page.locator('#nav-count')).toHaveText('0');
      await page.goto('/members/impact');
      await expect(page.locator('#my-total')).toHaveText('$' + (contributed + 26));
    });

    test('caregiver photo appears on the public dog page', async ({ page }) => {
      await page.locator('[data-signin="caregiver"]').click();
      await expect(page.locator('#care-dog')).toHaveValue('luna');
      await page.locator('#care-note').fill('Browser check note');
      await page.locator('#care-photo').setInputFiles(photo);
      await page.locator('#care-submit').click();
      await expect(page.locator('#care-status')).toHaveText(letters);
      await expect(page.locator('#care-status')).not.toHaveClass(/error/);

      await page.locator('#care-view-dog').click();
      await expect(page).toHaveURL(/\/dogs\/luna/);
      const update = page.locator('#dog-detail-content .event', { hasText: 'Browser check note' });
      await expect(update).toBeVisible();
      const image = update.locator('.event-photos img');
      await expect(image).toHaveAttribute('src', /^data:image\/jpeg/);
      expect(await image.evaluate(img => img.decode().then(() => img.naturalWidth))).toBeGreaterThan(0);
    });

    test('badge is exported as a PNG in both formats', async ({ page }) => {
      await page.locator('[data-signin="donor"]').click();
      await page.goto('/members/badges');
      const badge = page.locator('.achievement').first();
      await expect(badge.locator('h3')).toHaveText(letters);
      for (const [format, height] of [
        ['square', 1080],
        ['story', 1920],
      ]) {
        await badge.locator('[data-badge-format]').selectOption(format);
        const saved = page.waitForEvent('download');
        await badge.locator('[data-badge-download]').click();
        const download = await saved;
        expect(download.suggestedFilename()).toMatch(new RegExp('-' + format + '\\.png$'));
        const png = fs.readFileSync(await download.path());
        expect(png.subarray(1, 4).toString()).toBe('PNG');
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, height]);
      }
    });

    test('basket works with the keyboard only', async ({ page }) => {
      await page.goto('/give');
      const addFood = page.locator('[data-action="add-need"][data-need="food"]');
      await tabTo(page, addFood);
      await page.keyboard.press('Enter');
      await expect(page.locator('#nav-count')).toHaveText('1');

      const basket = page.locator('#cart-fab');
      await tabTo(page, basket);
      await page.keyboard.press('Enter');
      await expect(page.locator('#dialog')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(basket).toBeFocused();
      await page.keyboard.press('Enter');

      const more = page.locator('#dialog [data-by="1"]');
      await tabTo(page, more);
      await page.keyboard.press('Enter');
      await expect(page.locator('#nav-count')).toHaveText('2');
      await expect(more).toBeFocused();

      const less = page.locator('#dialog [data-by="-1"]');
      await tabTo(page, less);
      await page.keyboard.press('Enter');
      await expect(page.locator('#nav-count')).toHaveText('1');
      await expect(less).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.locator('#nav-count')).toHaveText('0');
      await expect(page.locator('#dialog')).toBeFocused();

      await page.keyboard.press('Escape');
      await expect(page.locator('#overlay')).toBeHidden();
    });
  });
}
