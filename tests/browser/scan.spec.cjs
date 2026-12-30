/* Scanning a coupon with the camera on the partner desk, at 320 px in every language. The
   first test uses Chromium's own fake camera. In the others the camera shows a QR code drawn by
   the site itself, and the real reader (assets/vendor/jsQR.js) reads it from the video. */
const { test, expect } = require('@playwright/test');

test.use({
  viewport: { width: 320, height: 640 },
  permissions: ['camera'],
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
});

const noSidewaysScroll = page =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

let errors;
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  // Keeps every camera stream, so that a test can see that all of them were released.
  await page.addInitScript(() => {
    window.cameraStreams = [];
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async options => {
      const stream = window.cameraShows ? window.cameraShows() : await real(options);
      window.cameraStreams.push(stream);
      return stream;
    };
  });
});
test.afterEach(() => expect(errors).toEqual([]));

const cameras = page =>
  page.evaluate(() =>
    window.cameraStreams.map(s => s.getTracks().map(t => t.readyState).join()).join(' '),
  );
// Gets a coupon for Luna and signs in as the shop. Returns the full code of the coupon.
async function openPartnerDesk(page, language = 'en') {
  await page.goto('/members');
  await page.locator('#language').selectOption(language);
  const code = await page.evaluate(() => {
    PawsAuth.signIn('caregiver');
    createHelpRequest({ dog: 'luna', offer: 'food|bramblepaw', reason: 'Food for Luna' });
    PawsAuth.signIn('coordinator');
    deskApprove(ledger.requests.at(-1).id);
    const place = partners.find(p => p.id === 'bramblepaw').locations[0].id;
    PawsAuth.signIn('partner', { partner: 'bramblepaw', location: place });
    return ledger.coupons.at(-1).code;
  });
  await page.goto('/members/partner');
  return code;
}
// The camera shows a QR code with this text from now on.
const showToCamera = (page, text) =>
  page.evaluate(text => {
    const canvas = (window.cameraCanvas ??= Object.assign(document.createElement('canvas'), {
      width: 1280,
      height: 720,
    }));
    const context = canvas.getContext('2d');
    const draw = () => {
      const qr = qrcode(0, 'M');
      qr.addData(window.cameraText);
      qr.make();
      const size = qr.getModuleCount(),
        cell = Math.floor(480 / size);
      context.fillStyle = '#fff';
      context.fillRect(0, 0, 1280, 720);
      context.fillStyle = '#000';
      for (let row = 0; row < size; row++)
        for (let col = 0; col < size; col++)
          if (qr.isDark(row, col)) context.fillRect(400 + col * cell, 120 + row * cell, cell, cell);
    };
    window.cameraText = text;
    draw();
    window.cameraTimer ??= setInterval(draw, 100);
    window.cameraShows = () => canvas.captureStream(15);
  }, text);

test('the camera starts only after the button and is released', async ({ page }) => {
  await openPartnerDesk(page);
  expect(await cameras(page)).toBe('');
  expect(await page.evaluate(() => typeof jsQR)).toBe('undefined');
  const start = page.locator('#partner-scan-start'),
    stop = page.locator('#partner-scan-stop');
  await start.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#partner-scan-status')).toHaveText('Scanning for a QR code.');
  await expect(page.locator('#partner-scan-video')).toBeVisible();
  await expect(stop).toBeFocused();
  expect(await cameras(page)).toBe('live');
  await page.keyboard.press('Enter');
  await expect(start).toBeFocused();
  await expect(page.locator('#partner-scan')).toBeHidden();
  expect(await cameras(page)).toBe('ended');
  // Leaving the page releases it too.
  await start.click();
  await expect(page.locator('#partner-scan-status')).toHaveText('Scanning for a QR code.');
  await page.evaluate(() => navigate('/partners'));
  expect(await cameras(page)).toBe('ended ended');
});

const notCoupon = {
  en: 'This is not a coupon. Point the camera at the QR code of a coupon.',
  ka: 'ეს კუპონი არ არის. კამერა კუპონის QR კოდისკენ მიმართე.',
  ru: 'Это не купон. Наведите камеру на QR-код купона.',
};
for (const language of ['en', 'ka', 'ru'])
  test('a coupon is read, checked in a window and redeemed from it · ' + language, async ({ page }) => {
    const code = await openPartnerDesk(page, language);
    await showToCamera(page, 'https://example.com/not-a-coupon');
    await page.locator('#partner-scan-start').click();
    // A foreign code: a banner inside the picture, the camera keeps running, nothing is shown in the status line.
    const banner = page.locator('#partner-scan-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toHaveText(new RegExp(notCoupon[language].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    await expect(banner).not.toContainText('example.com');
    await expect(page.locator('#partner-scan-status')).not.toHaveClass(/error/);
    const inside = await page.evaluate(() => {
      const frame = document.querySelector('#partner-scan-frame').getBoundingClientRect(),
        box = document.querySelector('#partner-scan-banner').getBoundingClientRect();
      return box.left >= frame.left && box.right <= frame.right && box.top >= frame.top && box.bottom <= frame.bottom;
    });
    expect(inside).toBe(true);
    expect(await cameras(page)).toBe('live');
    expect(await noSidewaysScroll(page)).toBe(true);
    // The picture was scrolled into view.
    await expect(page.locator('#partner-scan-frame')).toBeInViewport();
    // Now the coupon is held in front of the same camera: the banner goes and the green window opens.
    await showToCamera(page, code);
    const dialog = page.locator('#dialog');
    await expect(page.locator('#overlay')).toHaveClass(/show/);
    await expect(dialog.locator('.scan-ok')).toBeVisible();
    await expect(banner).toBeHidden();
    await expect(page.locator('#partner-code')).toHaveValue(code);
    await expect(dialog).toBeFocused();
    await expect(page.locator('#partner-result')).toBeEmpty();
    expect(await cameras(page)).toBe('ended');
    expect(await page.evaluate(() => ledger.coupons.at(-1).status)).toBe('issued');
    expect(await noSidewaysScroll(page)).toBe(true);
    // Both buttons can be reached on a small phone screen.
    await expect(dialog.locator('[data-scan-action="redeem"]')).toBeInViewport();
    await expect(dialog.locator('[data-scan-action="cancel"]')).toBeInViewport();
    await dialog.locator('[data-scan-action="redeem"]').click();
    expect(await page.evaluate(() => ledger.coupons.at(-1).status)).toBe('redeemed');
    await expect(dialog.locator('[data-scan-action="again"]')).toBeVisible();
    await expect(page.locator('#partner-result')).toBeEmpty();
    // Escape closes it and focus is back on "Scan QR code".
    await page.keyboard.press('Escape');
    await expect(page.locator('#overlay')).not.toHaveClass(/show/);
    await expect(page.locator('#partner-scan-start')).toBeFocused();
  });

test('a coupon that cannot be redeemed opens the red window; the buttons work', async ({ page }) => {
  const code = await openPartnerDesk(page);
  await page.evaluate(() => {
    // Redeemed already, so that the scan finds it used.
    const out = PawsLedger.redeemCoupon(ledger, {
      code: ledger.coupons.at(-1).code,
      partnerId: 'bramblepaw',
      location: PawsAuth.partnerChoice().location,
      actor: 'partner-test',
      now: Date.now(),
    });
    savedImpact(records, careEvents, out.state);
    loadSaved();
  });
  await showToCamera(page, code);
  await page.locator('#partner-scan-start').click();
  const dialog = page.locator('#dialog');
  await expect(dialog.locator('.scan-bad')).toBeVisible();
  await expect(dialog.locator('h2')).toHaveText('Coupon already used');
  // The dark red of the window, not the pale grey of other dialogs.
  await expect(dialog.locator('.scan-result p').first()).toHaveCSS('color', 'rgb(95, 15, 15)');
  await expect(dialog).toContainText('This coupon was already used at');
  await expect(page.locator('#partner-result')).toBeEmpty();
  expect(await cameras(page)).toBe('ended');
  expect(await noSidewaysScroll(page)).toBe(true);
  // "Type the code": focus in the code field with its text selected.
  await dialog.locator('[data-scan-action="type"]').click();
  await expect(page.locator('#partner-code')).toBeFocused();
  expect(await page.evaluate(() => {
    const input = document.querySelector('#partner-code');
    return input.selectionStart === 0 && input.selectionEnd === input.value.length && input.value.length > 0;
  })).toBe(true);
  // "Scan again": the camera starts again.
  await page.locator('#partner-scan-start').click();
  await expect(dialog.locator('.scan-bad')).toBeVisible();
  await dialog.locator('[data-scan-action="again"]').click();
  await expect(page.locator('#overlay')).not.toHaveClass(/show/);
  await expect(page.locator('#partner-scan-stop')).toBeFocused();
  expect(await cameras(page)).toBe('ended ended live');
});
