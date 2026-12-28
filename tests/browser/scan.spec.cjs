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

for (const language of ['en', 'ka', 'ru'])
  test('a coupon is read, checked and not redeemed · ' + language, async ({ page }) => {
    const code = await openPartnerDesk(page, language);
    await showToCamera(page, 'https://example.com/not-a-coupon');
    await page.locator('#partner-scan-start').click();
    const status = page.locator('#partner-scan-status');
    await expect(status).toHaveClass(/error/);
    await expect(status).not.toContainText('example.com');
    expect(await cameras(page)).toBe('live');
    expect(await noSidewaysScroll(page)).toBe(true);
    // Now the coupon is held in front of the same camera.
    await showToCamera(page, code);
    await expect(page.locator('[data-partner="redeem"]')).toBeVisible();
    await expect(page.locator('#partner-code')).toHaveValue(code);
    await expect(page.locator('#partner-result')).toBeFocused();
    expect(await cameras(page)).toBe('ended');
    expect(await page.evaluate(() => ledger.coupons.at(-1).status)).toBe('issued');
    expect(await noSidewaysScroll(page)).toBe(true);
    await page.locator('[data-partner="redeem"]').click();
    expect(await page.evaluate(() => ledger.coupons.at(-1).status)).toBe('redeemed');
  });
