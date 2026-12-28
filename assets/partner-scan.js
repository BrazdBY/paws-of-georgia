/* Scanning a coupon QR code with the camera, on the partner desk. A scan only fills in the code
   field and runs the existing check once (partner-desk.js); redeeming stays a separate button.
   The camera is asked for only after the "Scan QR code" button is pressed, and the reader
   (assets/vendor/jsQR.js, large) is loaded only then. Pictures are read on this device: a frame
   is drawn to a small canvas, read, and dropped; nothing is stored or sent. Text read from a QR
   code is untrusted: it is never shown, opened or followed, only compared with the coupon code
   format. The camera is released when scanning ends for any reason (code read, stop button,
   another page, sign-out, another account, a hidden tab), also when permission is granted late. */

const SCAN_MAX_SIDE = 640; // longest side of a frame that is read, in pixels
const SCAN_INTERVAL = 150; // milliseconds between frames: about 6 to 7 a second

const scanMessages = {
  starting: msg('Starting the camera…'),
  scanning: msg('Scanning for a QR code.'),
  stopped: msg('Scanning stopped.'),
  hidden: msg('Scanning stopped because the page was hidden. Press Scan QR code to start again.'),
  foreign: msg('This QR code is not a coupon. Point the camera at the QR code of a coupon.'),
  blocked: msg('The camera is blocked. Allow it for this site in your browser settings, or type the code instead.'),
  missing: msg('No camera was found on this device. Type the code instead.'),
  busy: msg('The camera is used by another app. Close that app, or type the code instead.'),
  insecure: msg('The browser does not allow the camera on an address that is not secure. Open the page with https, or type the code instead.'),
  unsupported: msg('This browser does not allow the camera. Type the code instead.'),
  reader: msg('The QR reader could not be loaded. Type the code instead.'),
  failed: msg('The camera could not be started. Type the code instead.'),
};

// The running scan, or null: { stopped, stream, timer, owner, video, canvas, context, foreign }.
let partnerScan = null;
let scanReaderLoading = null;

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
function syncPartnerScan(page) {
  if (!partnerScan) return;
  if (page !== 'partner' || !PawsAuth.has('partner') || partnerScan.owner !== partnerOwner())
    stopPartnerScan();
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
    foreign: null,
  };
  partnerScan = session;
  q('#partner-scan').hidden = false;
  q('#partner-scan-start').disabled = true;
  setScanStatus('starting');
  q('#partner-scan-stop').focus();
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
    // Said once for each different code, not on every frame. The text is never shown or opened.
    if (session.foreign !== text) {
      session.foreign = text;
      setScanStatus('foreign', true);
    }
    return;
  }
  if (!PawsAuth.has('partner') || session.owner !== partnerOwner()) {
    stopPartnerScan();
    return;
  }
  const code = PawsLedger.normalizeCode(text);
  stopPartnerScan({ focus: 'result' });
  q('#partner-code').value = code;
  runPartnerCheck(code);
}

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
