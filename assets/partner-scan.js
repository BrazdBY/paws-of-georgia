/* Scanning a coupon QR code with the camera, on the partner desk. A scan only fills in the code
   field and runs the existing check once (partner-desk.js); redeeming stays a separate button.
   The camera is asked for only after the "Scan QR code" button is pressed, and the reader
   (assets/vendor/jsQR.js, large) is loaded only then. Pictures are read on this device: a frame
   is drawn to a small canvas, read, and dropped; nothing is stored or sent. Text read from a QR
   code is untrusted: it is never shown, opened or followed, only compared with the coupon code
   format. The camera is released when scanning ends for any reason (code read, stop button,
   another page, sign-out, another account, a hidden tab), also when permission is granted late.
   What a scan shows: a QR code that is not a coupon gets a large banner over the picture (the
   camera keeps running, nothing to press); a coupon code stops the camera and opens the site's
   dialog, red when it cannot be redeemed and green when it can. Redeeming is a button there and
   uses the same partner-desk.js code as the page. The result is shown in the dialog only, never
   also in #partner-result. */

const SCAN_MAX_SIDE = 640; // longest side of a frame that is read, in pixels
const SCAN_INTERVAL = 150; // milliseconds between frames: about 6 to 7 a second
const SCAN_BANNER_MS = 3000; // the banner goes away this long after the last frame with a foreign code
const VIBRATE_ONCE = 200; // a coupon that can be redeemed
const VIBRATE_TWICE = [200, 100, 200]; // a foreign code or a refusal

const scanMessages = {
  starting: msg('Starting the camera…'),
  scanning: msg('Scanning for a QR code.'),
  stopped: msg('Scanning stopped.'),
  hidden: msg('Scanning stopped because the page was hidden. Press Scan QR code to start again.'),
  foreign: msg('This is not a coupon. Point the camera at the QR code of a coupon.'),
  blocked: msg('The camera is blocked. Allow it for this site in your browser settings, or type the code instead.'),
  missing: msg('No camera was found on this device. Type the code instead.'),
  busy: msg('The camera is used by another app. Close that app, or type the code instead.'),
  insecure: msg('The browser does not allow the camera on an address that is not secure. Open the page with https, or type the code instead.'),
  unsupported: msg('This browser does not allow the camera. Type the code instead.'),
  reader: msg('The QR reader could not be loaded. Type the code instead.'),
  failed: msg('The camera could not be started. Type the code instead.'),
};

// The running scan, or null: { stopped, stream, timer, owner, video, canvas, context, bannerOn, bannerTimer }.
let partnerScan = null;
let scanReaderLoading = null;
// The result window of a scan, or null: { owner, kind: 'found' | 'done' | 'error', open, ... }.
// It belongs to one partner place, like the camera.
let scanDialog = null;

const scanFailure = key => ({ scanKey: key });
function scanErrorKey(error) {
  if (error && error.scanKey) return error.scanKey;
  switch (error && error.name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'blocked';
    case 'SecurityError':
      return window.isSecureContext === false ? 'insecure' : 'blocked';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'missing';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'busy';
    default:
      return 'failed';
  }
}

// A coupon code is exactly the full code (letters and digits of the code alphabet). Anything
// else, such as a link or a long text, is not a coupon.
function isCouponCode(text) {
  if (typeof text !== 'string' || text.length > 64) return false;
  const code = PawsLedger.normalizeCode(text);
  return (
    code.length === PawsLedger.CODE_LENGTH &&
    [...code].every(ch => PawsLedger.CODE_ALPHABET.includes(ch))
  );
}

function setScanStatus(key, isError = false) {
  const box = q('#partner-scan-status');
  box.textContent = key ? tr(scanMessages[key]) : '';
  box.classList.toggle('error', Boolean(key) && isError);
}

// Loads the reader the first time it is needed; a failed load can be tried again.
function loadScanReader() {
  if (typeof jsQR === 'function') return Promise.resolve();
  scanReaderLoading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      scanReaderLoading = null;
      if (script.remove) script.remove();
      reject(scanFailure('reader'));
    };
    script.async = true;
    script.addEventListener('load', () => {
      if (typeof jsQR !== 'function') return fail();
      scanReaderLoading = null; // from now on `jsQR` itself says the reader is there
      resolve();
    });
    script.addEventListener('error', fail);
    script.src = '/paws-of-georgia/assets/vendor/jsQR.js';
    document.head.append(script);
  });
  return scanReaderLoading;
}

function releaseStream(stream) {
  if (stream && typeof stream.getTracks === 'function') stream.getTracks().forEach(t => t.stop());
}

/* Ends the running scan and releases the camera. `end` says what the page shows afterwards:
   { message: key, error: bool, focus: 'start' | 'result' | null }. Safe to call at any time. */
function stopPartnerScan(end = {}) {
  const session = partnerScan;
  if (!session) return false;
  partnerScan = null;
  session.stopped = true;
  clearTimeout(session.timer);
  scanBannerOff(session);
  const video = q('#partner-scan-video');
  if (video.pause) video.pause();
  video.srcObject = null;
  releaseStream(session.stream);
  session.stream = null;
  q('#partner-scan').hidden = true;
  const start = q('#partner-scan-start');
  start.disabled = false;
  setScanStatus(end.message || '', Boolean(end.error));
  if (end.focus === 'result') q('#partner-result').focus();
  else if (end.focus === 'start') start.focus();
  return true;
}

// Stops a scan that does not belong to the page or the partner place any more.
// The same goes for the result window of a scan.
function syncPartnerScan(page) {
  const away = page !== 'partner' || !PawsAuth.has('partner');
  if (scanDialog && (away || scanDialog.owner !== partnerOwner())) closeScanDialog();
  if (!partnerScan) return;
  if (away || partnerScan.owner !== partnerOwner()) stopPartnerScan();
}

// A short vibration where the browser has it; without it (an iPhone) nothing happens.
function scanVibrate(pattern) {
  try {
    if (typeof navigator !== 'undefined' && navigator && typeof navigator.vibrate === 'function')
      navigator.vibrate(pattern);
  } catch {
    // Vibration is only a hint.
  }
}

// The banner over the picture. It appears (and is announced and vibrates) once, stays while
// foreign codes keep being read, and goes 3 seconds after the last such frame.
function scanBannerOn(session) {
  if (!session.bannerOn) {
    session.bannerOn = true;
    q('#partner-scan-banner-text').textContent = tr(scanMessages.foreign);
    q('#partner-scan-banner').hidden = false;
    scanVibrate(VIBRATE_TWICE);
  }
  clearTimeout(session.bannerTimer);
  session.bannerTimer = setTimeout(() => scanBannerOff(session), SCAN_BANNER_MS);
}
function scanBannerOff(session) {
  clearTimeout(session.bannerTimer);
  session.bannerTimer = 0;
  session.bannerOn = false;
  q('#partner-scan-banner').hidden = true;
  q('#partner-scan-banner-text').textContent = '';
}

// So that the banner can be seen on a phone, the picture is scrolled into view.
function scrollScanIntoView() {
  const frame = q('#partner-scan-frame');
  if (!frame || typeof frame.scrollIntoView !== 'function') return;
  const calm =
    typeof window.matchMedia === 'function' &&
    Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  frame.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
}

async function startPartnerScan() {
  if (partnerScan || !PawsAuth.has('partner')) return;
  const session = {
    stopped: false,
    stream: null,
    timer: 0,
    owner: partnerOwner(),
    video: q('#partner-scan-video'),
    canvas: null,
    context: null,
    bannerOn: false,
    bannerTimer: 0,
  };
  partnerScan = session;
  scanBannerOff(session);
  q('#partner-scan').hidden = false;
  q('#partner-scan-start').disabled = true;
  setScanStatus('starting');
  q('#partner-scan-stop').focus({ preventScroll: true });
  scrollScanIntoView();
  try {
    const media = typeof navigator === 'undefined' ? null : navigator.mediaDevices;
    if (!media || typeof media.getUserMedia !== 'function')
      throw scanFailure(window.isSecureContext === false ? 'insecure' : 'unsupported');
    await loadScanReader();
    if (session.stopped) return;
    const stream = await media.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    // Stopped or left while the permission question was open: let the camera go at once.
    if (session.stopped) {
      releaseStream(stream);
      return;
    }
    session.stream = stream;
    const video = session.video;
    video.muted = true;
    video.setAttribute('playsinline', '');
    video.srcObject = stream;
    if (video.play) await video.play();
    if (session.stopped) return;
    setScanStatus('scanning');
    scrollScanIntoView(); // the picture has its real height only now
    session.timer = setTimeout(() => scanTick(session), SCAN_INTERVAL);
  } catch (error) {
    if (session.stopped) return;
    stopPartnerScan({ message: scanErrorKey(error), error: true, focus: 'start' });
  }
}

function scanTick(session) {
  if (session.stopped) return;
  session.timer = 0;
  let text = null;
  try {
    text = readScanFrame(session);
  } catch {
    text = null;
  }
  if (session.stopped) return;
  if (typeof text === 'string') handleScanned(session, text);
  if (!session.stopped) session.timer = setTimeout(() => scanTick(session), SCAN_INTERVAL);
}

// Reads one frame at a reduced size. Returns the text of a QR code, or null.
function readScanFrame(session) {
  const video = session.video;
  if (!(video.readyState >= 2) || !(video.videoWidth > 0) || !(video.videoHeight > 0)) return null;
  const scale = Math.min(1, SCAN_MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
  const width = Math.max(1, Math.round(video.videoWidth * scale));
  const height = Math.max(1, Math.round(video.videoHeight * scale));
  if (!session.canvas) {
    session.canvas = document.createElement('canvas');
    session.context = session.canvas.getContext('2d', { willReadFrequently: true });
  }
  if (session.canvas.width !== width) session.canvas.width = width;
  if (session.canvas.height !== height) session.canvas.height = height;
  session.context.drawImage(video, 0, 0, width, height);
  const picture = session.context.getImageData(0, 0, width, height);
  const found = jsQR(picture.data, picture.width, picture.height, {
    inversionAttempts: 'dontInvert',
  });
  return found && typeof found.data === 'string' ? found.data : null;
}

function handleScanned(session, text) {
  if (!isCouponCode(text)) {
    // A banner over the picture, once while it stays in view. The text is never shown or opened.
    scanBannerOn(session);
    return;
  }
  if (!PawsAuth.has('partner') || session.owner !== partnerOwner()) {
    stopPartnerScan();
    return;
  }
  const code = PawsLedger.normalizeCode(text);
  // Focus goes to the scan button first, so that closing the window brings it back there.
  stopPartnerScan({ focus: 'start' });
  q('#partner-code').value = code;
  showPartnerView(null); // the result is in the window only
  const out = partnerCheck(code);
  openScanDialog(
    out.ok
      ? { kind: 'found', code, item: out.item, price: out.price, expiresAt: out.expiresAt }
      : { kind: 'error', out },
  );
}

/* ---- The result window ---- */

const scanHeadings = {
  not_found: msg('Coupon not found'),
  already_redeemed: msg('Coupon already used'),
  expired: msg('Coupon expired'),
  cancelled: msg('Coupon cancelled'),
  another_partner: msg('Coupon for another partner'),
};
const scanButton = (action, label, secondary) =>
  '<button class="btn' +
  (secondary ? ' sec' : '') +
  '" type="button" data-scan-action="' +
  action +
  '">' +
  esc(tr(label)) +
  '</button>';

function scanDialogHtml(d) {
  const good = d.kind !== 'error';
  let inner;
  if (d.kind === 'error') {
    const known = Object.hasOwn(scanHeadings, d.out.reason);
    inner =
      '<h2 id="dialog-title">' +
      esc(tr(known ? scanHeadings[d.out.reason] : msg('This coupon cannot be redeemed'))) +
      '</h2><p>' +
      esc(partnerError(d.out)) +
      '</p><p class="scan-do">' +
      esc(
        tr(
          known && d.out.reason !== 'not_found'
            ? msg('Do not hand anything over for this coupon.')
            : msg('Scan again, or type the code by hand.'),
        ),
      ) +
      '</p><div class="scan-actions">' +
      scanButton('again', msg('Scan again')) +
      scanButton('type', msg('Type the code'), true) +
      '</div>';
  } else if (d.kind === 'done') {
    inner =
      '<h2 id="dialog-title">' +
      esc(tr('Coupon redeemed')) +
      '</h2><p><b>' +
      esc(needLabel(d.item)) +
      '</b></p><p>' +
      esc(itemKind(d.item) + ' · ' + gelText(d.price)) +
      '</p><p class="scan-do">' +
      esc(tr('The coupon cannot be used again.')) +
      '</p><div class="scan-actions">' +
      scanButton('again', msg('Scan another coupon')) +
      scanButton('close', msg('Close'), true) +
      '</div>';
  } else {
    inner =
      '<h2 id="dialog-title">' +
      esc(tr('This coupon can be redeemed')) +
      '</h2><p>' +
      esc(tr('Hand over')) +
      ':</p><p><b>' +
      esc(needLabel(d.item)) +
      '</b></p><p>' +
      esc(itemKind(d.item) + ' · ' + gelText(d.price)) +
      '</p><p>' +
      esc(tr('Valid until {date}', { date: dateText(d.expiresAt) })) +
      '</p><p class="scan-do">' +
      esc(tr('Hand over the item, then confirm. Checking has not changed anything yet.')) +
      '</p><div class="scan-actions">' +
      scanButton('redeem', msg('Redeem coupon')) +
      scanButton('cancel', msg('Cancel'), true) +
      '</div>';
  }
  return (
    '<div class="scan-result ' +
    (good ? 'scan-ok' : 'scan-bad') +
    '"><span class="scan-icon" aria-hidden="true">' +
    (good ? '✔' : '✖') +
    '</span>' +
    inner +
    '</div>'
  );
}

// Shows the window; when it is open already, the same dialog changes in place and focus stays in it.
function renderScanDialog() {
  const d = scanDialog;
  q('#dialog-body').innerHTML = scanDialogHtml(d);
  if (d.open) q('#dialog').focus();
  else {
    d.open = true;
    showDialog();
  }
}
function openScanDialog(state) {
  scanDialog = { ...state, owner: partnerOwner(), open: false };
  scanVibrate(state.kind === 'found' ? VIBRATE_ONCE : VIBRATE_TWICE);
  renderScanDialog();
}
function closeScanDialog() {
  if (!scanDialog) return false;
  closeDialog(); // the close hook below forgets the window
  scanDialog = null;
  return true;
}
// However the dialog is closed (button, Escape, outside click), the window is over.
dialogCloseHooks.push(() => {
  scanDialog = null;
});

// "Redeem coupon" in the window. Pressing it twice redeems once: the second press finds no
// coupon waiting. A refusal (for example, redeemed in another tab meanwhile) turns it red.
function redeemScanned() {
  const d = scanDialog;
  if (!d || d.kind !== 'found') return null;
  d.kind = 'working';
  const out = partnerRedeem(d.code);
  loadSaved();
  if (out.ok) {
    const c = ledger.coupons.find(x => x.id === out.couponId);
    scanDialog = { ...d, kind: 'done', item: c.item, price: c.price };
    q('#partner-code').value = '';
  } else {
    scanDialog = { ...d, kind: 'error', out };
    scanVibrate(VIBRATE_TWICE);
  }
  renderPartnerRedeemed();
  renderScanDialog();
  return out;
}

document.addEventListener('click', e => {
  const button = e.target?.closest?.('[data-scan-action]');
  if (!button || !scanDialog) return;
  // A result of one partner place is never acted on from another one.
  if (!PawsAuth.has('partner') || scanDialog.owner !== partnerOwner()) {
    closeScanDialog();
    return;
  }
  const action = button.dataset.scanAction;
  if (action === 'redeem') redeemScanned();
  else if (action === 'again') {
    closeScanDialog();
    startPartnerScan();
  } else if (action === 'type') {
    closeScanDialog();
    const input = q('#partner-code');
    input.focus();
    if (typeof input.select === 'function') input.select();
  } else if (action === 'cancel' || action === 'close') {
    closeScanDialog();
    q('#partner-scan-start').focus();
  }
});

q('#partner-scan-start').addEventListener('click', () => {
  startPartnerScan();
});
q('#partner-scan-stop').addEventListener('click', () => {
  stopPartnerScan({ message: 'stopped', focus: 'start' });
});
// A tab that is hidden must not keep the camera; scanning is started again by the button.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopPartnerScan({ message: 'hidden' });
});
window.addEventListener('pagehide', () => {
  stopPartnerScan();
});
// Another tab signed out or changed the account.
window.addEventListener('storage', e => {
  if (!e || !e.key || e.key === 'pog-session' || e.key === 'pog-partner') syncPartnerScan('partner');
});
