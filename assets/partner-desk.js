/* The partner desk: a partner signs in (the partner and, for a chain, the place), types the
   code of a coupon, sees what to hand over, and confirms it. Checking changes nothing;
   redeeming applies one ledger.js operation on the latest saved data, so a coupon is redeemed
   once even when the button is pressed twice or the demo is open in two tabs. The partner sees
   the item, price, place and date of its own redeemed coupons, never donors, the volunteer or
   fund balances. Role checks here are demo-only; a server must check that the signed-in
   partner owns the coupon for every one of these actions. */

const partnerById = id => partners.find(p => p.id === id);
// The partner and place of the signed-in partner, for the page header and the member bar.
function partnerPlaceName() {
  const choice = PawsAuth.partnerChoice();
  const partner = choice && partnerById(choice.partner);
  if (!partner) return '';
  const place = partner.locations.find(l => l.id === choice.location);
  return partner.locations.length > 1 && place ? partner.name + ' · ' + tr(place.city) : partner.name;
}

/* ---- Signing in ---- */

function renderPartnerSignin() {
  const pick = q('#partner-pick'),
    place = q('#partner-location');
  const chosen = partnerById(pick.value) ? pick.value : partners[0].id,
    chosenPlace = place.value;
  pick.innerHTML = partners
    .map(p => '<option value="' + esc(p.id) + '" translate="no">' + esc(p.name) + '</option>')
    .join('');
  pick.value = chosen;
  const partner = partnerById(chosen);
  place.innerHTML = partner.locations
    .map(l => '<option value="' + esc(l.id) + '">' + esc(tr(l.city)) + '</option>')
    .join('');
  if (partner.locations.some(l => l.id === chosenPlace)) place.value = chosenPlace;
  // Only a chain asks for the place.
  q('#partner-location-row').hidden = partner.locations.length < 2;
}
function partnerSignIn(partnerId, locationId) {
  const partner = partnerById(partnerId);
  const place = partner && (partner.locations.length === 1 ? partner.locations[0].id : locationId);
  const box = q('#signin-error');
  if (!partner || !partner.locations.some(l => l.id === place)) {
    box.textContent = tr('Choose a partner and a location.');
    box.hidden = false;
    return null;
  }
  const account = PawsAuth.signIn('partner', { partner: partnerId, location: place });
  if (!account) {
    box.textContent = tr(
      'Your browser does not allow saving data, so the demo sign-in cannot work. Allow site storage or free up space, then try again.',
    );
    box.hidden = false;
    return null;
  }
  box.hidden = true;
  partnerView = null;
  const next = nextMemberRoute(new URLSearchParams(location.search).get('next'), account);
  navigate(next || defaultMemberRoute(account));
  return account;
}
q('#partner-pick').addEventListener('change', renderPartnerSignin);
q('#partner-signin-form').addEventListener('submit', e => {
  e.preventDefault();
  partnerSignIn(q('#partner-pick').value, q('#partner-location').value);
});

/* ---- Checking and redeeming ---- */

// Looks at a coupon and changes nothing. `text` is what the partner typed.
function partnerCheck(text) {
  const choice = PawsAuth.partnerChoice();
  if (!PawsAuth.has('partner') || !choice) return { ok: false, reason: 'not_allowed' };
  if (PawsLedger.normalizeCode(text) === '') return { ok: false, reason: 'empty' };
  loadSaved();
  return PawsLedger.checkCoupon(ledger, { code: text, partnerId: choice.partner, now: Date.now() });
}
// Redeems on the latest saved data. A coupon that was redeemed in another tab is refused.
function partnerRedeem(text) {
  const choice = PawsAuth.partnerChoice();
  const partner = choice && partnerById(choice.partner);
  if (!partner) return { ok: false, reason: 'not_allowed' };
  return commitLedger(['partner'], (state, actor, now) =>
    PawsLedger.redeemCoupon(state, {
      code: text,
      partnerId: partner.id,
      location: choice.location,
      locations: partner.locations.map(l => l.id),
      actor,
      now,
    }),
  );
}
// The redeemed coupons of the signed-in partner (every place), newest first. Only what the
// partner needs: no donor, no volunteer, no balances.
function partnerRedeemedList() {
  const choice = PawsAuth.partnerChoice();
  if (!PawsAuth.has('partner') || !choice) return [];
  return ledger.coupons
    .filter(c => c.partnerId === choice.partner && (c.status === 'redeemed' || c.status === 'paid'))
    .sort((a, b) => b.redeemedAt - a.redeemedAt)
    .map(c => ({
      id: c.id,
      item: c.item,
      price: c.price,
      location: c.redeemedLocation,
      at: c.redeemedAt,
    }));
}

const partnerErrors = {
  not_allowed: msg('Sign in as a partner to do this.'),
  empty: msg('Enter the coupon code.'),
  not_found: msg('No coupon was found for this code. Check the code and try again.'),
  another_partner: msg('This coupon is for another partner, so you cannot redeem it.'),
  cancelled: msg('This coupon was cancelled and cannot be used.'),
  invalid_location: msg('Choose one of your locations.'),
};
function partnerError(out) {
  if (out.reason === 'already_redeemed') {
    const choice = PawsAuth.partnerChoice();
    return tr('This coupon was already used at {place} on {date}.', {
      place: usedPlace({ partnerId: choice?.partner, redeemedLocation: out.location }),
      date: dateText(out.at) + ', ' + timeText(out.at),
    });
  }
  if (out.reason === 'expired')
    return tr('This coupon expired on {date}.', { date: dateText(out.expiresAt) });
  return tr(partnerErrors[out.reason] || deskErrors[out.reason] || msg('This could not be done.'));
}

// What the result area shows: null, { kind: 'found', code, item, price, expiresAt },
// { kind: 'done', item, price } or { kind: 'error', out }. It belongs to one partner place.
let partnerView = null;
const partnerOwner = () => {
  const choice = PawsAuth.partnerChoice();
  return choice ? choice.partner + '/' + choice.location : '';
};
function showPartnerView(view) {
  partnerView = view && { ...view, owner: partnerOwner() };
  renderPartnerResult();
}
const itemKind = item => tr(kindLabel[needById(item)?.kind] || msg('Product'));
function renderPartnerResult() {
  const view = partnerView && partnerView.owner === partnerOwner() ? partnerView : null;
  const input = q('#partner-code');
  if (view?.kind === 'error') input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
  let html = '';
  if (view?.kind === 'error')
    html = '<div class="care-card"><p class="notice">' + esc(partnerError(view.out)) + '</p></div>';
  else if (view?.kind === 'found')
    html =
      '<div class="care-card"><h3>' +
      esc(tr('This coupon can be redeemed')) +
      '</h3><p><b>' +
      esc(needLabel(view.item)) +
      '</b></p><p class="muted">' +
      esc(itemKind(view.item) + ' · ' + gelText(view.price)) +
      '</p><p>' +
      esc(tr('Valid until {date}', { date: dateText(view.expiresAt) })) +
      '</p><p class="muted">' +
      esc(tr('Hand over the item, then confirm. Checking has not changed anything yet.')) +
      '</p><div class="action-pair"><button class="btn" type="button" data-partner="redeem">' +
      esc(tr('Redeem coupon')) +
      '</button></div></div>';
  else if (view?.kind === 'done')
    html =
      '<div class="care-card"><h3>' +
      esc(tr('Coupon redeemed')) +
      '</h3><p><b>' +
      esc(needLabel(view.item)) +
      '</b></p><p class="muted">' +
      esc(itemKind(view.item) + ' · ' + gelText(view.price)) +
      '</p><p>' +
      esc(tr('The coupon cannot be used again.')) +
      '</p></div>';
  q('#partner-result').innerHTML = html;
}
function renderPartnerRedeemed() {
  const list = partnerRedeemedList();
  q('#partner-redeemed').innerHTML = list.length
    ? list
        .map(
          c =>
            '<article class="request-card"><div class="request-title"><strong>' +
            esc(needLabel(c.item)) +
            '</strong><span class="tag">' +
            esc(itemKind(c.item)) +
            '</span></div><p class="muted">' +
            esc(gelText(c.price)) +
            ' · ' +
            esc(usedPlace({ partnerId: PawsAuth.partnerChoice()?.partner, redeemedLocation: c.location })) +
            '</p><p>' +
            esc(dateText(c.at) + ', ' + timeText(c.at)) +
            '</p></article>',
        )
        .join('')
    : '<p class="muted">' + esc(tr('You have not redeemed any coupons yet.')) + '</p>';
}
// The settlements of the signed-in partner (every place), newest first, with the same coupons
// and totals the coordinator sees, and what is still owed. Nothing about donors, volunteers or
// balances; a server must check that the partner owns each settlement it returns.
function partnerSettlementData() {
  const choice = PawsAuth.partnerChoice();
  if (!PawsAuth.has('partner') || !choice) return null;
  const sum = PawsLedger.settlementSummary(ledger)[choice.partner] || { owed: 0, paid: 0 };
  const settlements = ledger.settlements
    .filter(s => s.partnerId === choice.partner)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(s => ({
      id: s.id,
      location: s.location,
      from: s.from,
      to: s.to,
      total: s.total,
      status: s.status,
      paidAt: s.paidAt,
      reference: s.reference ?? null,
      coupons: s.couponIds
        .map(i => ledger.coupons.find(c => c.id === i))
        .filter(Boolean)
        .map(c => ({ id: c.id, item: c.item, price: c.price, location: c.redeemedLocation, at: c.redeemedAt })),
    }));
  return { owed: sum.owed, paid: sum.paid, settlements };
}
function renderPartnerSettlements() {
  const data = partnerSettlementData();
  if (!data) return;
  const partnerId = PawsAuth.partnerChoice().partner;
  q('#partner-owed').innerHTML =
    '<div class="settle-sums"><p class="settle-owed">' +
    esc(tr('Still owed to you: {amount}', { amount: gelText(data.owed) })) +
    '</p><p class="settle-paid">' +
    esc(tr('Paid to you: {amount}', { amount: gelText(data.paid) })) +
    '</p></div>';
  q('#partner-settlements').innerHTML = data.settlements.length
    ? data.settlements
        .map(s => {
          const place = placeText(partnerId, s.location);
          return (
            '<article class="request-card"><div class="request-title"><strong>' +
            esc((place ? place + ' · ' : '') + periodText(s.from, s.to)) +
            '</strong><span class="tag">' +
            esc(s.status === 'paid' ? tr('Paid') : tr('Not paid yet')) +
            '</span></div><p class="settle-total">' +
            esc(couponCount(s.coupons.length, s.total)) +
            '</p>' +
            couponLines(s.coupons.map(c => ({ ...c, partnerId, redeemedLocation: c.location, redeemedAt: c.at }))) +
            (s.status === 'paid'
              ? '<p class="settle-paid">' +
                esc(tr('Paid on {date}', { date: dateText(s.paidAt) })) +
                '</p>' +
                (s.reference ? '<p>' + esc(tr('Payment reference: {reference}', { reference: s.reference })) + '</p>' : '')
              : '') +
            '</article>'
          );
        })
        .join('')
    : '<p class="muted">' + esc(tr('You have no settlements yet.')) + '</p>';
}
function renderPartnerDesk() {
  if (!PawsAuth.has('partner')) return;
  loadSaved();
  q('#partner-place').textContent = partnerPlaceName();
  renderPartnerResult();
  renderPartnerRedeemed();
  renderPartnerSettlements();
}

// Checks the code and shows the result. Used by the form and by scanning (partner-scan.js).
function runPartnerCheck(text) {
  const out = partnerCheck(text);
  showPartnerView(
    out.ok
      ? { kind: 'found', code: text, item: out.item, price: out.price, expiresAt: out.expiresAt }
      : { kind: 'error', out },
  );
  return out;
}
q('#partner-check-form').addEventListener('submit', e => {
  e.preventDefault();
  runPartnerCheck(q('#partner-code').value);
});
document.addEventListener('click', e => {
  const button = e.target?.closest?.('[data-partner="redeem"]');
  if (!button) return;
  runPartnerRedeem();
});
// Confirms the coupon that was checked. Pressing it again finds nothing left to confirm.
function runPartnerRedeem() {
  const view = partnerView;
  if (!view || view.kind !== 'found' || view.owner !== partnerOwner()) return null;
  const out = partnerRedeem(view.code);
  loadSaved();
  if (out.ok) {
    const c = ledger.coupons.find(x => x.id === out.couponId);
    showPartnerView({ kind: 'done', item: c.item, price: c.price });
    q('#partner-code').value = '';
  } else showPartnerView({ kind: 'error', out });
  renderPartnerRedeemed();
  q('#partner-code').focus();
  return out;
}
