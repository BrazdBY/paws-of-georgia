/* Settlements with partners (coordinator). Goods and services are given out before the partner
   is paid, so the coordinator picks a partner (and, for a chain, one place or all), a period
   and sees the redeemed coupons that are in no settlement yet, with a total. Creating a
   settlement fixes that list; marking it paid records a payment made outside this demo. The
   rules are in ledger.js; every change reads the latest saved ledger and applies one
   operation, so a coupon is in one settlement only, also with two tabs open. Role checks here
   are demo-only; a server must check the coordinator role for every one of these actions. */

/* ---- Reading the form ---- */

// "2026-03-05" as the start of that day on this device, or null when it is not a real day.
function dayStart(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof text === 'string' ? text : '');
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const same = d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
  return same ? d.getTime() : null;
}
// The day after `at`'s day, at its start (so a period "to" is the start of the day after).
function nextDayStart(at) {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}
// Both days are included: the period is [start of first day, start of the day after the last).
function settlementPeriod(fromText, toText) {
  const from = dayStart(fromText),
    last = dayStart(toText);
  if (from === null || last === null) return { ok: false, reason: 'no_period' };
  if (last < from) return { ok: false, reason: 'period_order' };
  return { ok: true, from, to: nextDayStart(last) };
}
const todayText = () => {
  const d = new Date();
  return (
    d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
  );
};

// What is chosen in the form: the partner, the place (null = every place) and the period.
function settleChoice() {
  const partner = partnerById(q('#settle-partner').value);
  const place = q('#settle-location').value;
  const location =
    partner && partner.locations.length > 1 && partner.locations.some(l => l.id === place) ? place : null;
  return { partner, location, period: settlementPeriod(q('#settle-from').value, q('#settle-to').value) };
}

/* ---- Changing the ledger ---- */

// The coupons that a settlement would hold now, on the latest saved data.
function settlementPreview(choice = settleChoice()) {
  if (!choice.partner) return { ok: false, reason: 'no_partner' };
  if (!choice.period.ok) return choice.period;
  loadSaved();
  return PawsLedger.settlementCandidates(ledger, {
    partnerId: choice.partner.id,
    location: choice.location,
    locations: choice.partner.locations.map(l => l.id),
    from: choice.period.from,
    to: choice.period.to,
  });
}
// The ids of the coupons in the list on the page, or null when no list is shown.
let shownCoupons = null;
// Creates the settlement on the latest saved data. `expected` holds the coupons shown on the
// page. Nothing is created for an empty period or when the list has changed since.
function createSettlementNow(choice = settleChoice(), expected = null) {
  if (!choice.partner) return { ok: false, reason: 'no_partner' };
  if (!choice.period.ok) return choice.period;
  return commitLedger(['coordinator'], (state, actor, now) =>
    PawsLedger.createSettlement(state, {
      id: idOf(),
      partnerId: choice.partner.id,
      location: choice.location,
      locations: choice.partner.locations.map(l => l.id),
      from: choice.period.from,
      to: choice.period.to,
      expected,
      actor,
      now,
    }),
  );
}
// Marks a settlement as paid once. `paidText` is a day ("2026-03-05"); `reference` is optional.
function paySettlementNow(settlementId, paidText, reference) {
  const paidOn = dayStart(paidText);
  if (paidOn === null) return { ok: false, reason: 'no_paid_day' };
  return commitLedger(['coordinator'], (state, actor, now) =>
    PawsLedger.markSettlementPaid(state, {
      settlementId,
      paidOn,
      reference: typeof reference === 'string' ? reference : null,
      actor,
      now,
    }),
  );
}

/* ---- Messages ---- */

const settleErrors = {
  no_partner: msg('Choose a partner.'),
  no_period: msg('Choose the first and the last day of the period.'),
  period_order: msg('The last day cannot be before the first day.'),
  no_paid_day: msg('Choose the day the payment was made.'),
  invalid_time: msg('The payment day cannot be in the future.'),
  invalid_reference: msg('The payment reference is too long.'),
  nothing_to_settle: msg('Nothing to settle: no redeemed coupons are waiting in this period. Nothing was created.'),
  list_changed: msg('The list of coupons has changed. Check the new list and total, then create the settlement.'),
  already_paid: msg('This settlement is already marked as paid.'),
  not_found: msg('This was changed in another tab or window. The page now shows how it is.'),
  invalid_location: msg('Choose one of the partner’s locations.'),
};
const settleError = out => tr(settleErrors[out.reason] || deskErrors[out.reason] || msg('This could not be done.'));
function setSettleStatus(text, error = false) {
  const status = q('#settle-status');
  status.textContent = text;
  status.classList.toggle('error', error);
  status.setAttribute('tabindex', '-1');
  status.focus({ preventScroll: true });
}

/* ---- Showing ---- */

const couponCount = (n, total) =>
  tr('{n} coupon, total {total}|{n} coupons, total {total}', { n, total: gelText(total) });
function placeText(partnerId, location) {
  const partner = partnerById(partnerId);
  const place = partner?.locations.find(l => l.id === location);
  return partner && partner.locations.length > 1 ? (place ? tr(place.city) : tr('All locations')) : '';
}
// The days of a period as shown: the last day is the day before `to`.
const periodText = (from, to) =>
  dateText(from) === dateText(to - 1) ? dateText(from) : dateText(from) + ' – ' + dateText(to - 1);
function couponLines(coupons) {
  return (
    '<ul class="settle-coupons">' +
    coupons
      .map(
        c =>
          '<li>' +
          esc(needLabel(c.item) + ' · ' + gelText(c.price) + ' · ' + usedPlace(c) + ' · ' + dateText(c.redeemedAt) + ', ' + timeText(c.redeemedAt)) +
          '</li>',
      )
      .join('') +
    '</ul>'
  );
}
function renderSettlePreview() {
  const box = q('#settle-preview');
  shownCoupons = null;
  if (!q('#settle-from').value && !q('#settle-to').value) {
    box.innerHTML = '';
    return;
  }
  const out = settlementPreview();
  if (!out.ok) {
    box.innerHTML = '<div class="care-card"><p class="notice">' + esc(settleError(out)) + '</p></div>';
    return;
  }
  shownCoupons = out.coupons.map(c => c.id);
  box.innerHTML = out.coupons.length
    ? '<div class="care-card"><h3>' +
      esc(tr('Redeemed coupons not in a settlement')) +
      '</h3><p class="settle-total">' +
      esc(couponCount(out.coupons.length, out.total)) +
      '</p>' +
      couponLines(out.coupons) +
      '<p class="muted">' +
      esc(tr('Creating a settlement fixes this list and total. These coupons cannot be in another settlement.')) +
      '</p><div class="action-pair"><button class="btn small" type="button" data-settle="create">' +
      esc(tr('Create settlement')) +
      '</button></div></div>'
    : '<div class="care-card"><p class="notice">' +
      esc(tr('No redeemed coupons are waiting for a settlement in this period. Nothing can be created.')) +
      '</p></div>';
}
function settlementCard(st) {
  const id = esc(st.id),
    title = 'settle-title-' + id,
    coupons = st.couponIds.map(i => ledger.coupons.find(c => c.id === i)).filter(Boolean);
  const place = placeText(st.partnerId, st.location);
  const paid = st.status === 'paid';
  return (
    '<article class="request-card"><div class="request-title"><strong id="' +
    title +
    '" translate="no">' +
    esc(partnerName(st.partnerId)) +
    '</strong><span class="tag">' +
    esc(paid ? tr('Paid') : tr('Not paid yet')) +
    '</span></div><p class="muted">' +
    esc((place ? place + ' · ' : '') + periodText(st.from, st.to)) +
    '</p><p class="settle-total">' +
    esc(couponCount(coupons.length, st.total)) +
    '</p>' +
    couponLines(coupons) +
    (paid
      ? '<p class="settle-paid">' +
        esc(tr('Paid on {date}', { date: dateText(st.paidAt) })) +
        '</p>' +
        (st.reference ? '<p>' + esc(tr('Payment reference: {reference}', { reference: st.reference })) + '</p>' : '')
      : '<label for="paid-on-' +
        id +
        '">' +
        esc(tr('Day of payment')) +
        '</label><input id="paid-on-' +
        id +
        '" type="date" data-settle-field value="' +
        esc(todayText()) +
        '" max="' +
        esc(todayText()) +
        '"><label for="paid-ref-' +
        id +
        '">' +
        esc(tr('Payment reference (optional)')) +
        '</label><input id="paid-ref-' +
        id +
        '" type="text" data-settle-field maxlength="' +
        PawsLedger.MAX_REFERENCE +
        '" autocomplete="off"><div class="action-pair"><button class="btn small" type="button" data-settle="pay" data-id="' +
        id +
        '" aria-describedby="' +
        title +
        '">' +
        esc(tr('Mark as paid')) +
        '</button></div>') +
    '</article>'
  );
}
function renderSettlements() {
  if (!PawsAuth.has('coordinator')) return;
  loadSaved();
  const typed = {};
  document.querySelectorAll('#settlements [data-settle-field]').forEach(el => {
    if (el.value) typed[el.id] = el.value;
  });
  // The partner and place lists, keeping what was chosen.
  const pick = q('#settle-partner'),
    place = q('#settle-location');
  const chosen = partnerById(pick.value) ? pick.value : partners[0].id,
    chosenPlace = place.value;
  pick.innerHTML = partners
    .map(p => '<option value="' + esc(p.id) + '" translate="no">' + esc(p.name) + '</option>')
    .join('');
  pick.value = chosen;
  const partner = partnerById(chosen);
  place.innerHTML =
    '<option value="">' +
    esc(tr('All locations')) +
    '</option>' +
    partner.locations.map(l => '<option value="' + esc(l.id) + '">' + esc(tr(l.city)) + '</option>').join('');
  place.value = partner.locations.some(l => l.id === chosenPlace) ? chosenPlace : '';
  // Only a chain asks for a place.
  q('#settle-location-row').hidden = partner.locations.length < 2;
  renderSettlePreview();
  const mine = [...ledger.settlements].sort((a, b) => b.createdAt - a.createdAt);
  q('#settle-list').innerHTML = mine.length
    ? mine.map(settlementCard).join('')
    : '<p class="muted">' + esc(tr('No settlements yet.')) + '</p>';
  for (const [id, value] of Object.entries(typed)) {
    const el = q('#' + id);
    if (el) el.value = value;
  }
  const sums = PawsLedger.settlementSummary(ledger);
  q('#settle-partners').innerHTML = partners
    .map(p => {
      const s = sums[p.id] || { redeemed: 0, unsettled: 0, open: 0, paid: 0, owed: 0 };
      return (
        '<article class="request-card"><div class="request-title"><strong translate="no">' +
        esc(p.name) +
        '</strong></div><div class="settle-sums"><p>' +
        esc(tr('Spent on redeemed coupons: {amount}', { amount: gelText(s.redeemed) })) +
        '</p><p class="settle-owed">' +
        esc(tr('Owed, not paid yet: {amount}', { amount: gelText(s.owed) })) +
        '</p><p class="muted">' +
        esc(tr('Not in a settlement yet: {amount}', { amount: gelText(s.unsettled) })) +
        '</p><p class="muted">' +
        esc(tr('In settlements not paid yet: {amount}', { amount: gelText(s.open) })) +
        '</p><p class="settle-paid">' +
        esc(tr('Paid: {amount}', { amount: gelText(s.paid) })) +
        '</p></div></article>'
      );
    })
    .join('');
}

/* ---- Actions ---- */

q('#settle-form').addEventListener('submit', e => {
  e.preventDefault();
  const choice = settleChoice();
  if (!choice.period.ok) {
    setSettleStatus(settleError(choice.period), true);
    return;
  }
  setSettleStatus('');
  renderSettlements();
});
for (const id of ['#settle-partner', '#settle-location', '#settle-from', '#settle-to'])
  q(id).addEventListener('change', renderSettlements);

function runSettleAction(action, id) {
  let out, done;
  if (action === 'create') {
    // An empty list is refused by the rules (nothing_to_settle) and creates nothing.
    out = createSettlementNow(settleChoice(), shownCoupons);
    if (out.ok)
      done = tr('Settlement created: {summary}.', {
        summary: couponCount(ledger.settlements.find(s => s.id === out.settlementId).couponIds.length, out.total),
      });
  } else if (action === 'pay') {
    const day = q('#paid-on-' + id),
      ref = q('#paid-ref-' + id);
    out = paySettlementNow(id, day ? day.value : '', ref ? ref.value : '');
    done = tr('Marked as paid. No real payment was made by this page.');
  } else return null;
  // After a refusal because of an old page, the page shows what is true now.
  loadSaved();
  renderSettlements();
  setSettleStatus(out.ok ? done : settleError(out), !out.ok);
  return out;
}
document.addEventListener('click', e => {
  const button = e.target?.closest?.('[data-settle]');
  if (!button) return;
  runSettleAction(button.dataset.settle, button.dataset.id);
});
