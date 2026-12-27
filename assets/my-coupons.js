/* "My coupons": the volunteer's own coupons, each with a QR code to show at the partner.
   The QR code holds only the coupon code and is drawn on this device (assets/vendor/qrcode.js,
   used as it is); nothing is sent anywhere. Showing only the volunteer's own coupons is a
   demo-only filter: a server must return only the coupons of the signed-in person.
   Redeeming is not done here. */

/* ---- Expiry ---- */

// Coupons past their date become expired and their money goes back where it came from. This
// runs when the site is opened and whenever the coupons are shown. It reads the latest saved
// ledger first, because the demo can be open in several tabs.
function expireDueCoupons() {
  loadSaved();
  const out = PawsLedger.expireCoupons(ledger, { actor: 'system', now: Date.now() });
  if (!out.ok || !out.expired.length) return false;
  if (!savedImpact(records, careEvents, out.state)) return false;
  ledger = out.state;
  return true;
}

/* ---- What the volunteer has ---- */

// A coupon belongs to the person who made the request for it.
function myCoupons() {
  const account = PawsAuth.current();
  if (!account) return [];
  const mine = ledger.coupons.filter(c => requestById(c.requestId)?.requester === account.id);
  const usable = c => couponState(c) === 'issued';
  return [
    ...mine.filter(usable).sort((a, b) => a.expiresAt - b.expiresAt),
    ...mine.filter(c => !usable(c)).sort((a, b) => b.issuedAt - a.issuedAt),
  ];
}
// The state as shown. A coupon past its date is shown as expired even if it could not be saved.
function couponState(c) {
  if (c.status === 'issued' && Date.now() >= c.expiresAt) return 'expired';
  return c.status === 'paid' ? 'redeemed' : c.status;
}
const couponStateNames = {
  issued: msg('Ready to use'),
  redeemed: msg('Used'),
  expired: msg('Expired'),
  cancelled: msg('Cancelled'),
};
const partnerCities = id =>
  (partners.find(p => p.id === id)?.locations || []).map(l => tr(l.city)).join(', ');
function usedPlace(c) {
  const where = partners
    .flatMap(p => p.locations.map(l => ({ ...l, partner: p })))
    .find(l => l.id === c.redeemedLocation);
  return where ? where.partner.name + ', ' + tr(where.city) : partnerName(c.partnerId);
}
const timeText = at =>
  new Date(at).toLocaleTimeString(localeName(), { hour: '2-digit', minute: '2-digit' });
// One sentence about what happened to a coupon that cannot be used (empty if it can).
function couponOutcome(c) {
  const state = couponState(c);
  if (state === 'redeemed')
    return tr('Used at {place} on {date}', {
      place: usedPlace(c),
      date: dateText(c.redeemedAt) + ', ' + timeText(c.redeemedAt),
    });
  if (state === 'expired') return tr('This coupon expired on {date}.', { date: dateText(c.expiresAt) });
  if (state === 'cancelled')
    return c.cancelReason
      ? tr('The coupon was cancelled. Reason: {reason}', { reason: c.cancelReason })
      : tr('The coupon was cancelled.');
  return '';
}

/* ---- The QR code ---- */

// The QR code as an image that scales: dark modules on white, with the quiet zone of four
// modules that readers need, whatever the colours around it. Only `code` is given to the
// library. Returns '' if the library is missing or cannot hold the code.
function couponQrSvg(code) {
  try {
    const qr = qrcode(0, 'M');
    qr.addData(code);
    qr.make();
    const size = qr.getModuleCount(),
      quiet = 4;
    let path = '';
    for (let row = 0; row < size; row++)
      for (let col = 0; col < size; col++)
        if (qr.isDark(row, col)) path += 'M' + (col + quiet) + ' ' + (row + quiet) + 'h1v1h-1z';
    const full = size + quiet * 2;
    return (
      '<svg class="coupon-qr" viewBox="0 0 ' +
      full +
      ' ' +
      full +
      '" role="img" aria-label="' +
      esc(tr('QR code of the coupon')) +
      '" shape-rendering="crispEdges"><rect width="' +
      full +
      '" height="' +
      full +
      '" fill="#fff"/><path d="' +
      path +
      '" fill="#000"/></svg>'
    );
  } catch {
    return '';
  }
}

/* ---- The page ---- */

function couponTitle(c) {
  return dogLabel(c.dog) + ' · ' + needLabel(c.item);
}
function myCouponCard(c) {
  const id = esc(c.id),
    title = 'my-coupon-' + id,
    state = couponState(c),
    outcome = couponOutcome(c);
  return (
    '<article class="request-card"><div class="request-title"><strong id="' +
    title +
    '">' +
    esc(couponTitle(c)) +
    '</strong><span class="tag">' +
    esc(tr(couponStateNames[state] || state)) +
    '</span></div><p class="muted"><span translate="no">' +
    esc(partnerName(c.partnerId)) +
    '</span> · ' +
    esc(gelText(c.price)) +
    '</p><p class="muted">' +
    esc(tr('Locations') + ': ' + partnerCities(c.partnerId)) +
    '</p><p>' +
    esc(
      state === 'issued'
        ? tr('Valid until {date}', { date: dateText(c.expiresAt) })
        : outcome,
    ) +
    '</p><div class="action-pair"><button class="btn small' +
    (state === 'issued' ? '' : ' sec') +
    '" type="button" data-coupon-open="' +
    id +
    '" aria-describedby="' +
    title +
    '">' +
    esc(state === 'issued' ? tr('Show QR code') : tr('Open coupon')) +
    '</button></div></article>'
  );
}
function renderMyCoupons() {
  expireDueCoupons();
  const mine = myCoupons();
  q('#my-coupon-list').innerHTML = mine.length
    ? mine.map(myCouponCard).join('')
    : '<p class="muted">' + esc(tr('You have no coupons yet.')) + '</p>';
}

/* ---- What was received ---- */

// After the partner has redeemed a coupon, the volunteer adds a photo and a note. A coordinator
// other than the volunteer then confirms it, and the donors see "Verified".
function resultHtml(c) {
  const verified = Boolean(c.verifiedAt),
    result = c.result;
  const shown = result
    ? (result.note ? '<p>' + esc(tr('Your note: {note}', { note: result.note })) + '</p>' : '') +
      (result.photo && safePhoto(result.photo)
        ? '<img class="receipt-photo" src="' + esc(result.photo) + '" alt="' + esc(tr('Photo of the result')) + '">'
        : '')
    : '';
  if (verified)
    return (
      '<h3>' +
      esc(tr('What you received')) +
      '</h3><p class="notice" role="status">' +
      esc(tr('Verified. A coordinator confirmed the result.')) +
      '</p>' +
      shown
    );
  return (
    '<h3>' +
    esc(tr('What you received')) +
    '</h3>' +
    (result
      ? '<p class="notice" role="status">' + esc(tr('Waiting for a coordinator to confirm the result.')) + '</p>'
      : '<p class="muted">' + esc(tr('Add a photo and a note, so that a coordinator can confirm that the dog received it.')) + '</p>') +
    shown +
    '<label for="result-photo">' +
    esc(tr('Photo (optional)')) +
    '</label><input id="result-photo" type="file" accept="image/*"><label for="result-note">' +
    esc(tr('Note')) +
    '</label><textarea id="result-note" maxlength="500" rows="3">' +
    esc(result?.note || '') +
    '</textarea><div class="form-status" id="result-status" role="status" aria-live="polite"></div>' +
    '<div class="action-pair"><button class="btn small" type="button" data-result-save="' +
    esc(c.id) +
    '">' +
    esc(tr('Save result')) +
    '</button></div>'
  );
}
const resultErrors = {
  not_allowed: msg('Sign in as a caregiver or coordinator to do this.'),
  not_requester: msg('Only the person who asked for this item can add its result.'),
  already_verified: msg('A coordinator has already confirmed this result.'),
  wrong_status: msg('This was changed in another tab or window. The page now shows how it is.'),
  not_found: msg('This was changed in another tab or window. The page now shows how it is.'),
  invalid_reason: msg('The note is too long. Use at most 500 characters.'),
  invalid_photo: msg('The photo could not be used. Choose another one.'),
  empty_result: msg('Add a photo or write a note first.'),
  storage: msg('Unable to save demo data on this device. Try resetting the demo.'),
};
// Saves the photo and note on the latest saved data. The photo is made small first.
async function saveResult(couponId) {
  const status = q('#result-status');
  const show = (text, error) => {
    status.textContent = text;
    status.classList.toggle('error', error);
  };
  let photo = null;
  const file = q('#result-photo')?.files?.[0];
  if (file) {
    try {
      photo = await photoToJpeg(file);
    } catch {
      return show(tr(resultErrors.invalid_photo), true);
    }
  }
  const note = q('#result-note').value;
  const out = commitLedger(['caregiver', 'coordinator'], (state, actor, now) =>
    PawsLedger.addResult(state, { couponId, photo, note, actor, now }),
  );
  if (!out.ok) {
    loadSaved();
    return show(tr(resultErrors[out.reason] || msg('This could not be done.')), true);
  }
  renderMyCoupons();
  openCoupon(couponId);
  const done = q('#result-status');
  if (done) done.textContent = tr('Saved. A coordinator will confirm it.');
}
document.addEventListener('click', e => {
  const button = e.target?.closest?.('[data-result-save]');
  if (button) saveResult(button.dataset.resultSave);
});

/* ---- One coupon ---- */

function openCoupon(id) {
  expireDueCoupons();
  const c = myCoupons().find(x => x.id === id);
  if (!c) return false;
  const state = couponState(c);
  let body;
  if (state === 'issued') {
    const svg = couponQrSvg(c.code);
    body = svg
      ? '<div class="coupon-qr-box">' +
        svg +
        '<p class="coupon-short" translate="no"><span class="coupon-short-label">' +
        esc(tr('Short code')) +
        '</span>' +
        esc(PawsLedger.formatShort(c.code)) +
        '</p></div><p>' +
        esc(tr('Show this code at the partner. The QR code holds only the coupon code.')) +
        '</p><p>' +
        esc(tr('Valid until {date}', { date: dateText(c.expiresAt) })) +
        '</p>'
      : '<p class="notice" role="alert">' +
        esc(tr('The QR code could not be drawn on this device. Show the short code instead.')) +
        '</p><div class="coupon-qr-box"><p class="coupon-short" translate="no"><span class="coupon-short-label">' +
        esc(tr('Short code')) +
        '</span>' +
        esc(PawsLedger.formatShort(c.code)) +
        '</p></div>';
  } else {
    body =
      '<p class="notice" role="status">' +
      esc(couponOutcome(c).replace(/\.?$/, '. ') + tr('It has no QR code.')) +
      '</p>' +
      (state === 'redeemed' ? resultHtml(c) : '');
  }
  q('#dialog-body').innerHTML =
    '<h2 id="dialog-title">' +
    esc(couponTitle(c)) +
    '</h2><p><span class="tag">' +
    esc(tr(couponStateNames[state] || state)) +
    '</span> <span translate="no">' +
    esc(partnerName(c.partnerId)) +
    '</span> · ' +
    esc(gelText(c.price)) +
    '</p><p>' +
    esc(tr('Locations') + ': ' + partnerCities(c.partnerId)) +
    '</p>' +
    body;
  showDialog();
  return true;
}
document.addEventListener('click', e => {
  const button = e.target?.closest?.('[data-coupon-open]');
  if (button) openCoupon(button.dataset.couponOpen);
});

// When the site is opened.
expireDueCoupons();
