/* Requests for help, the coordinator desk and coupons. The rules are in ledger.js; this file
   reads the saved ledger again before every change (the demo can be open in several tabs, so
   money reserved in one tab cannot be reserved again in another), applies one ledger
   operation, and saves the result in one write. Role checks here are demo-only; a server must
   check the role of the person for every one of these actions. */

/* ---- What can be requested ---- */

// Every product or service that a partner provides, with the agreed price in tetri.
function offers() {
  return needs.flatMap(n =>
    n.providers
      .map(p => ({
        key: n.id + '|' + p.partner,
        need: n,
        partner: partners.find(x => x.id === p.partner),
        price: p.price,
      }))
      .filter(o => o.partner),
  );
}
const offerFor = (need, partnerId) => offers().find(o => o.key === need + '|' + partnerId);
const partnerName = id => partners.find(p => p.id === id)?.name || String(id);
const gelText = tetri => tr('{price} GEL', { price: gelAmount(tetri) });
function requesterName(id) {
  const account = Object.values(demoAccounts).find(a => a.id === id);
  return account ? tr(account.name) : tr('A volunteer');
}

/* ---- Changing the ledger ---- */

// Runs `build(state, actor, now)` on the latest saved ledger. `build` returns a ledger result.
// Nothing is kept unless the whole result is saved.
function commitLedger(roles, build) {
  if (!PawsAuth.has(...roles)) return { ok: false, reason: 'not_allowed' };
  loadSaved();
  const out = build(ledger, PawsAuth.current().id, Date.now());
  if (!out.ok) return out;
  if (!savedImpact(records, careEvents, out.state)) return { ok: false, reason: 'storage' };
  ledger = out.state;
  return out;
}
// A random code from the browser's secure generator. There is no weaker fallback.
function newCouponCode() {
  const c = globalThis.crypto;
  if (!c || typeof c.getRandomValues !== 'function') return null;
  return PawsLedger.codeFromBytes(c.getRandomValues(new Uint8Array(64)));
}
function issueFor(state, request, actor, now) {
  const code = newCouponCode();
  if (!code) return { ok: false, reason: 'no_random' };
  return PawsLedger.issueCoupon(state, {
    couponId: idOf(),
    code,
    requestId: request.id,
    partnerId: request.partnerId,
    price: request.price,
    actor,
    now,
  });
}
const requestById = id => ledger.requests.find(r => r.id === id);
const couponsOf = id => ledger.coupons.filter(c => c.requestId === id);
const moneyFor = r => PawsLedger.fundsFor(ledger, r.dog, r.item);
const missingFor = r => Math.max(0, (r.price || 0) - moneyFor(r).total);

// A caregiver (or coordinator) asks for one item from one partner for one dog.
function createHelpRequest({ dog, offer, reason }) {
  const o = offers().find(x => x.key === offer);
  if (!dogConfig[dog]) return { ok: false, reason: 'no_dog' };
  if (!o) return { ok: false, reason: 'no_item' };
  return commitLedger(['caregiver', 'coordinator'], (state, actor, now) =>
    PawsLedger.createRequest(state, {
      id: idOf(),
      dog,
      item: o.need.id,
      partnerId: o.partner.id,
      price: o.price,
      reason,
      requester: actor,
      now,
    }),
  );
}
// Approval reserves the money and issues the coupon when there is enough. If not, the request
// stays approved and `missing` says how much is lacking.
function deskApprove(id) {
  let issued = false;
  const out = commitLedger(['coordinator'], (state, actor, now) => {
    const approved = PawsLedger.approveRequest(state, { requestId: id, actor, now });
    if (!approved.ok) return approved;
    const request = approved.state.requests.find(r => r.id === id);
    const coupon = issueFor(approved.state, request, actor, now);
    if (coupon.ok) {
      issued = true;
      return coupon;
    }
    return coupon.reason === 'insufficient_funds' ? approved : coupon;
  });
  const request = out.ok ? requestById(id) : null;
  return { ...out, issued, missing: request && !issued ? missingFor(request) : 0 };
}
// Issues the coupon of an approved request once the money is there.
function deskIssue(id) {
  return commitLedger(['coordinator'], (state, actor, now) => {
    const request = state.requests.find(r => r.id === id);
    if (!request) return { ok: false, reason: 'not_found' };
    return issueFor(state, request, actor, now);
  });
}
const deskRefuse = (id, reason) =>
  commitLedger(['coordinator'], (state, actor, now) =>
    PawsLedger.rejectRequest(state, { requestId: id, reason, actor, now }),
  );
const deskCancel = (couponId, reason) =>
  commitLedger(['coordinator'], (state, actor, now) =>
    PawsLedger.cancelCoupon(state, { couponId, reason, actor, now }),
  );
// Undoes a mistaken redemption, with a reason, until the coupon is in a settlement.
const deskUndo = (couponId, reason) =>
  commitLedger(['coordinator'], (state, actor, now) =>
    PawsLedger.undoRedemption(state, { couponId, reason, actor, now }),
  );
// A coordinator confirms what the volunteer reported after a redemption. The ledger refuses
// the person who asked for the item.
const deskConfirm = couponId =>
  commitLedger(['coordinator'], (state, actor, now) =>
    PawsLedger.confirmResult(state, { couponId, actor, now }),
  );
// Approves without issuing a coupon, so that the coordinator can still choose between a
// coupon and a recorded expense.
const deskApproveOnly = id =>
  commitLedger(['coordinator'], (state, actor, now) =>
    PawsLedger.approveRequest(state, { requestId: id, actor, now }),
  );
// A recorded expense is for a vet or trainer that is not a partner, or a price not known in
// advance. The maximum is reserved only if that much is free for the purpose.
function deskReserveExpense(requestId, maxText) {
  const max = PawsLedger.parseGel(maxText);
  if (!max.ok) return max;
  return commitLedger(['coordinator'], (state, actor, now) =>
    PawsLedger.reserveExpense(state, { id: idOf(), requestId, max: max.tetri, actor, now }),
  );
}
// `fields`: actual (lari text), date ("2026-03-05"), receipt (reference) and photo (a JPEG data
// URL or null, made by photoToJpeg).
function deskRecordExpense(expenseId, { actual, date, receipt, photo = null }) {
  const amount = PawsLedger.parseGel(actual);
  if (!amount.ok) return amount;
  const paidOn = dayStart(date);
  if (paidOn === null) return { ok: false, reason: 'no_date' };
  return commitLedger(['coordinator'], (state, actor, now) =>
    PawsLedger.recordExpense(state, {
      expenseId,
      actual: amount.tetri,
      paidOn,
      receipt,
      photo,
      actor,
      now,
    }),
  );
}
const deskReleaseExpense = expenseId =>
  commitLedger(['coordinator'], (state, actor, now) =>
    PawsLedger.cancelExpense(state, { expenseId, actor, now }),
  );
function deskMove(text) {
  const amount = PawsLedger.parseGel(text);
  if (!amount.ok) return amount;
  return commitLedger(['coordinator'], (state, actor, now) =>
    PawsLedger.moveToBudget(state, { amount: amount.tetri, actor, now }),
  );
}

/* ---- Messages ---- */

const deskErrors = {
  not_allowed: msg('Sign in as a coordinator to do this.'),
  own_request: msg('You cannot approve your own request. Another coordinator must decide on it.'),
  wrong_status: msg('This was changed in another tab or window. The page now shows how it is.'),
  request_in_use: msg('This was changed in another tab or window. The page now shows how it is.'),
  not_found: msg('This was changed in another tab or window. The page now shows how it is.'),
  insufficient_funds: msg('There is not enough free money for this.'),
  invalid_reason: msg('Write a reason first.'),
  storage: msg('Unable to save demo data on this device. Try resetting the demo.'),
  no_random: msg('This browser cannot make a safe coupon code.'),
  empty: msg('Enter an amount in lari.'),
  not_a_number: msg('The amount must be a number, for example 25.50.'),
  not_positive: msg('The amount must be more than zero.'),
  too_large: msg('That amount is too large.'),
  too_many_decimals: msg('Use at most two decimals.'),
  invalid_amount: msg('The amount must be more than zero.'),
  own_result: msg('You cannot confirm the result of your own request. Another coordinator must confirm it.'),
  no_result: msg('The volunteer has not added a result yet.'),
  already_verified: msg('This result is already confirmed.'),
  in_settlement: msg('This coupon is already in a settlement, so the redemption cannot be undone.'),
  exceeds_reserve: msg(
    'The amount is more than the reserved maximum of {max}. A higher amount needs a new approval: release this reserve and decide again with a higher maximum.',
  ),
  invalid_time: msg('The date cannot be in the future.'),
  no_date: msg('Choose the date of the payment.'),
  invalid_reference: msg('Write the receipt reference (at most 100 characters).'),
  invalid_photo: msg('The receipt photo could not be used. Choose another one.'),
};
const deskError = out =>
  tr(deskErrors[out.reason] || msg('This could not be done.'), {
    max: Number.isSafeInteger(out.max) ? gelText(out.max) : '',
  });

/* ---- My requests ---- */

function statusOf(r) {
  const coupons = couponsOf(r.id);
  const live = coupons.find(c => ['issued', 'redeemed', 'paid'].includes(c.status));
  if (r.status === 'rejected') return { label: tr('Refused'), note: tr('Reason for refusal: {reason}', { reason: esc(r.refusal || '') }) };
  if (r.status === 'pending') return { label: tr('Pending'), note: '' };
  if (live && live.status === 'issued')
    return {
      label: tr('Coupon issued'),
      note: tr('Short code: {code} · valid until {date}', {
        code: esc(PawsLedger.formatShort(live.code)),
        date: esc(dateText(live.expiresAt)),
      }),
    };
  if (live) return { label: tr('Coupon used'), note: '' };
  // Paid with a recorded expense. The amount and the receipt stay with the coordinator.
  if (r.payment === 'expense')
    return {
      label: ledger.expenses.some(e => e.requestId === r.id && e.status === 'recorded')
        ? tr('Paid by the coordinator')
        : tr('Approved'),
      note: tr('The coordinator pays for this directly, so there is no coupon.'),
    };
  const last = coupons.filter(c => c.status === 'cancelled' || c.status === 'expired').at(-1);
  const why =
    last?.status === 'cancelled'
      ? tr('The coupon was cancelled. Reason: {reason}', { reason: esc(last.cancelReason || '') })
      : last
        ? tr('The coupon expired.')
        : '';
  return {
    label: tr('Approved'),
    note: [why, tr('The coupon will be issued when there is enough money.')].filter(Boolean).join(' '),
  };
}
function requestSummary(r) {
  return (
    '<p class="muted">' +
    esc(partnerName(r.partnerId)) +
    ' · ' +
    (r.price ? esc(gelText(r.price)) : '') +
    '</p>'
  );
}
function showRequestPrice() {
  const o = offers().find(x => x.key === q('#request-item').value);
  q('#request-price').textContent = o
    ? tr('Price: {price} at {partner}', { price: gelText(o.price), partner: o.partner.name })
    : '';
}
function renderRequests(dogParam) {
  const account = PawsAuth.current();
  const dogSelect = q('#request-dog'),
    itemSelect = q('#request-item');
  const dog = dogConfig[dogParam] ? dogParam : dogSelect.value,
    item = itemSelect.value;
  dogSelect.innerHTML = Object.keys(dogConfig)
    .map(id => '<option value="' + esc(id) + '">' + esc(dogLabel(id)) + '</option>')
    .join('');
  itemSelect.innerHTML = offers()
    .map(
      o =>
        '<option value="' +
        esc(o.key) +
        '">' +
        esc(tr(o.need.name) + ' · ' + o.partner.name + ' · ' + gelText(o.price)) +
        '</option>',
    )
    .join('');
  if (dogConfig[dog]) dogSelect.value = dog;
  if (offers().some(o => o.key === item)) itemSelect.value = item;
  showRequestPrice();
  const mine = account
    ? ledger.requests.filter(r => r.requester === account.id).sort((a, b) => b.createdAt - a.createdAt)
    : [];
  q('#request-list').innerHTML = mine.length
    ? mine
        .map(r => {
          const s = statusOf(r);
          return (
            '<article class="request-card"><div class="request-title"><strong>' +
            esc(dogLabel(r.dog)) +
            ' · ' +
            esc(needLabel(r.item)) +
            '</strong><span class="tag">' +
            esc(s.label) +
            '</span></div>' +
            requestSummary(r) +
            (r.reason ? '<p>' + esc(r.reason) + '</p>' : '') +
            (s.note ? '<p class="muted">' + s.note + '</p>' : '') +
            '</article>'
          );
        })
        .join('')
    : '<p class="muted">' + tr('No requests yet.') + '</p>';
}
q('#request-item').addEventListener('change', showRequestPrice);
q('#request-form').addEventListener('submit', e => {
  e.preventDefault();
  const status = q('#request-status');
  const show = (text, error) => {
    status.textContent = text;
    status.classList.toggle('error', error);
  };
  const reason = q('#request-reason').value;
  if (!dogConfig[q('#request-dog').value]) return show(tr('Choose a dog.'), true);
  if (!offers().some(o => o.key === q('#request-item').value))
    return show(tr('Choose a product or service.'), true);
  if (!reason.trim()) return show(tr('Write why this is needed.'), true);
  const out = createHelpRequest({
    dog: q('#request-dog').value,
    offer: q('#request-item').value,
    reason,
  });
  if (!out.ok)
    return show(
      out.reason === 'invalid_reason' ? tr('Write why this is needed.') : deskError(out),
      true,
    );
  q('#request-reason').value = '';
  show(tr('Request sent. A coordinator will decide on it.'), false);
  renderRequests();
});

/* ---- Coordinator desk ---- */

const purposeNames = {
  dog_item: msg('Given for {dog} and this item'),
  item: msg('Given for this item, for any dog'),
  dog: msg('Given for {dog}, for any use'),
  budget: msg('Site budget'),
};
function moneyHtml(r) {
  const funds = moneyFor(r),
    missing = missingFor(r);
  return (
    '<p><b>' +
    esc(tr('Money available for this: {amount}', { amount: gelText(funds.total) })) +
    '</b></p>' +
    (funds.parts.length
      ? '<ul class="muted">' +
        funds.parts
          .map(
            p =>
              '<li>' +
              esc(tr(purposeNames[p.purpose], { dog: dogLabel(r.dog) })) +
              ': ' +
              esc(gelText(p.amount)) +
              '</li>',
          )
          .join('') +
        '</ul>'
      : '') +
    '<p class="' +
    (missing ? 'desk-short' : 'desk-enough') +
    '">' +
    esc(
      missing
        ? tr('Not enough money. Missing: {amount}.', { amount: gelText(missing) })
        : tr('Enough money: the coupon can be issued now.'),
    ) +
    '</p>'
  );
}
function deskCard(r, kind) {
  const id = esc(r.id),
    title = 'desk-title-' + id,
    own = r.requester === PawsAuth.current()?.id,
    missing = missingFor(r);
  return (
    '<article class="request-card"><div class="request-title"><strong id="' +
    title +
    '">' +
    esc(dogLabel(r.dog)) +
    ' · ' +
    esc(needLabel(r.item)) +
    '</strong></div>' +
    requestSummary(r) +
    '<p class="muted">' +
    esc(tr('Requested by {name}', { name: requesterName(r.requester) })) +
    '</p>' +
    (r.reason ? '<p>' + esc(tr('Reason: {reason}', { reason: r.reason })) + '</p>' : '') +
    moneyHtml(r) +
    (kind === 'waiting' && missing && dogConfig[r.dog]
      ? '<p class="muted">' +
        esc(tr('Donors can fund the missing amount on the dog’s page.')) +
        ' <a href="/paws-of-georgia/dogs/' +
        esc(r.dog) +
        '">' +
        esc(tr('{dog}’s journey', { dog: dogLabel(r.dog) })) +
        '</a></p>'
      : '') +
    (kind === 'pending' && own
      ? '<p class="notice" id="own-' + id + '">' +
        esc(tr('You cannot approve your own request. Another coordinator must decide on it.')) +
        '</p>'
      : '') +
    (kind === 'waiting'
      ? '<label for="max-' +
        id +
        '">' +
        esc(tr('Maximum for a recorded expense (GEL)')) +
        '</label><input id="max-' +
        id +
        '" data-max data-keep type="text" inputmode="decimal" autocomplete="off"><div class="action-pair"><button class="btn sec small" type="button" data-desk="reserve-expense" data-id="' +
        id +
        '" aria-describedby="' +
        title +
        '">' +
        esc(tr('Reserve for a recorded expense')) +
        '</button></div>'
      : '') +
    '<label for="reason-' +
    id +
    '">' +
    esc(tr('Reason (needed to refuse)')) +
    '</label><textarea id="reason-' +
    id +
    '" data-reason="' +
    id +
    '" maxlength="500" rows="2"></textarea><div class="action-pair">' +
    (kind === 'pending'
      ? '<button class="btn small" type="button" data-desk="approve" data-id="' +
        id +
        '" aria-describedby="' +
        title +
        (own ? ' own-' + id : '') +
        '"' +
        (own ? ' disabled' : '') +
        '>' +
        esc(tr('Approve')) +
        '</button><button class="btn sec small" type="button" data-desk="approve-only" data-id="' +
        id +
        '" aria-describedby="' +
        title +
        (own ? ' own-' + id : '') +
        '"' +
        (own ? ' disabled' : '') +
        '>' +
        esc(tr('Approve without a coupon')) +
        '</button>'
      : '<button class="btn small" type="button" data-desk="issue" data-id="' +
        id +
        '" aria-describedby="' +
        title +
        '"' +
        (missing ? ' disabled' : '') +
        '>' +
        esc(tr('Issue coupon')) +
        '</button>') +
    '<button class="btn sec small" type="button" data-desk="refuse" data-id="' +
    id +
    '" aria-describedby="' +
    title +
    '">' +
    esc(tr('Refuse')) +
    '</button></div></article>'
  );
}
function couponCard(c) {
  const r = requestById(c.requestId),
    id = esc(c.id),
    title = 'desk-coupon-' + id;
  return (
    '<article class="request-card"><div class="request-title"><strong id="' +
    title +
    '">' +
    esc(r ? dogLabel(r.dog) + ' · ' + needLabel(r.item) : '') +
    '</strong></div><p class="muted">' +
    esc(partnerName(c.partnerId)) +
    ' · ' +
    esc(gelText(c.price)) +
    '</p><p>' +
    esc(
      tr('Short code: {code} · valid until {date}', {
        code: PawsLedger.formatShort(c.code),
        date: dateText(c.expiresAt),
      }),
    ) +
    '</p><label for="cancel-' +
    id +
    '">' +
    esc(tr('Reason (needed to cancel)')) +
    '</label><textarea id="cancel-' +
    id +
    '" data-reason="' +
    id +
    '" maxlength="500" rows="2"></textarea><div class="action-pair"><button class="btn sec small" type="button" data-desk="cancel" data-id="' +
    id +
    '" aria-describedby="' +
    title +
    '">' +
    esc(tr('Cancel coupon')) +
    '</button></div></article>'
  );
}
// A redeemed coupon that is not yet in a settlement can still be undone.
function redeemedCard(c) {
  const r = requestById(c.requestId),
    id = esc(c.id),
    title = 'desk-redeemed-' + id;
  return (
    '<article class="request-card"><div class="request-title"><strong id="' +
    title +
    '">' +
    esc(r ? dogLabel(r.dog) + ' · ' + needLabel(r.item) : needLabel(c.item)) +
    '</strong></div><p class="muted">' +
    esc(usedPlace(c) + ' · ' + gelText(c.price)) +
    '</p><p>' +
    esc(dateText(c.redeemedAt) + ', ' + timeText(c.redeemedAt)) +
    '</p><label for="undo-' +
    id +
    '">' +
    esc(tr('Reason (needed to undo)')) +
    '</label><textarea id="undo-' +
    id +
    '" data-reason="' +
    id +
    '" maxlength="500" rows="2"></textarea><div class="action-pair"><button class="btn sec small" type="button" data-desk="undo" data-id="' +
    id +
    '" aria-describedby="' +
    title +
    '">' +
    esc(tr('Undo redemption')) +
    '</button></div></article>'
  );
}
// A redeemed coupon whose result the volunteer reported. The person who asked for the item
// cannot confirm it (the ledger refuses too); the button is switched off for them.
function resultCard(c) {
  const r = requestById(c.requestId),
    id = esc(c.id),
    title = 'desk-result-' + id,
    own = r?.requester === PawsAuth.current()?.id;
  return (
    '<article class="request-card"><div class="request-title"><strong id="' +
    title +
    '">' +
    esc(r ? dogLabel(r.dog) + ' · ' + needLabel(r.item) : needLabel(c.item)) +
    '</strong></div><p class="muted">' +
    esc(
      tr('Requested by {name}', { name: r ? requesterName(r.requester) : tr('A volunteer') }) +
        ' · ' +
        usedPlace(c) +
        ' · ' +
        dateText(c.redeemedAt),
    ) +
    '</p>' +
    (c.result?.note ? '<p>' + esc(tr('Note: {note}', { note: c.result.note })) + '</p>' : '') +
    (c.result?.photo && safePhoto(c.result.photo)
      ? '<img class="receipt-photo" src="' + esc(c.result.photo) + '" alt="' + esc(tr('Photo of the result')) + '">'
      : '') +
    (own
      ? '<p class="notice" id="own-result-' +
        id +
        '">' +
        esc(tr('You cannot confirm the result of your own request. Another coordinator must confirm it.')) +
        '</p>'
      : '') +
    '<div class="action-pair"><button class="btn small" type="button" data-desk="confirm" data-id="' +
    id +
    '" aria-describedby="' +
    title +
    (own ? ' own-result-' + id : '') +
    '"' +
    (own ? ' disabled' : '') +
    '>' +
    esc(tr('Confirm result')) +
    '</button></div></article>'
  );
}
// A reserved expense waits for the real amount, the date and the receipt.
function expenseCard(e) {
  const r = requestById(e.requestId),
    id = esc(e.id),
    title = 'desk-expense-' + id;
  const field = (name, label, control) =>
    '<label for="exp-' + name + '-' + id + '">' + esc(tr(label)) + '</label>' + control;
  return (
    '<article class="request-card"><div class="request-title"><strong id="' +
    title +
    '">' +
    esc(r ? dogLabel(r.dog) + ' · ' + needLabel(r.item) : '') +
    '</strong></div><p class="muted">' +
    esc(tr('Reserved up to {amount}', { amount: gelText(e.max) })) +
    '</p>' +
    field(
      'actual',
      msg('Amount actually paid (GEL)'),
      '<input id="exp-actual-' +
        id +
        '" data-field="actual" data-keep type="text" inputmode="decimal" autocomplete="off">',
    ) +
    field(
      'date',
      msg('Date of payment'),
      '<input id="exp-date-' +
        id +
        '" data-field="date" data-keep type="date" max="' +
        esc(todayText()) +
        '" value="' +
        esc(todayText()) +
        '">',
    ) +
    field(
      'receipt',
      msg('Receipt reference'),
      '<input id="exp-receipt-' +
        id +
        '" data-field="receipt" data-keep type="text" maxlength="100" autocomplete="off">',
    ) +
    field(
      'photo',
      msg('Receipt photo (optional)'),
      '<input id="exp-photo-' + id + '" data-field="photo" type="file" accept="image/*">',
    ) +
    '<div class="action-pair"><button class="btn small" type="button" data-expense="record" data-id="' +
    id +
    '" aria-describedby="' +
    title +
    '">' +
    esc(tr('Record expense')) +
    '</button><button class="btn sec small" type="button" data-expense="release" data-id="' +
    id +
    '" aria-describedby="' +
    title +
    '">' +
    esc(tr('Release reserve')) +
    '</button></div></article>'
  );
}
// A recorded expense, with its private receipt. Shown on the coordinator desk only.
function recordedExpenseCard(e) {
  const r = requestById(e.requestId);
  return (
    '<article class="request-card"><div class="request-title"><strong>' +
    esc(r ? dogLabel(r.dog) + ' · ' + needLabel(r.item) : '') +
    '</strong></div><p>' +
    esc(
      tr('Paid {amount} of the {max} reserved. Returned: {rest}.', {
        amount: gelText(e.actual),
        max: gelText(e.max),
        rest: gelText(e.max - e.actual),
      }),
    ) +
    '</p><p class="muted">' +
    esc(
      tr('Paid on {date} · Receipt: {reference}', {
        date: dateText(e.paidOn ?? e.recordedAt),
        reference: e.receipt || '',
      }),
    ) +
    '</p>' +
    (/^data:image\/jpeg;base64,/.test(e.photo || '')
      ? '<img class="receipt-photo" src="' + esc(e.photo) + '" alt="' + esc(tr('Receipt photo')) + '">'
      : '') +
    '</article>'
  );
}
function renderDesk() {
  // Reasons and amounts that were being typed stay when the page is drawn again.
  const typed = {};
  document.querySelectorAll('#desk [data-reason], #desk [data-keep]').forEach(el => {
    if (el.value) typed[el.id] = el.value;
  });
  const waiting = r => r.status === 'approved' && r.payment === null;
  const pending = ledger.requests.filter(r => r.status === 'pending');
  const approved = ledger.requests.filter(waiting);
  const issued = ledger.coupons.filter(c => c.status === 'issued');
  const list = (items, html, empty) =>
    items.length ? items.map(html).join('') : '<p class="muted">' + esc(tr(empty)) + '</p>';
  q('#desk-pending').innerHTML = list(
    pending,
    r => deskCard(r, 'pending'),
    msg('Nothing to decide.'),
  );
  q('#desk-waiting').innerHTML = list(
    approved,
    r => deskCard(r, 'waiting'),
    msg('Nothing is waiting for money.'),
  );
  q('#desk-coupons').innerHTML = list(issued, couponCard, msg('No coupons are issued.'));
  const redeemed = ledger.coupons.filter(c => c.status === 'redeemed' && c.settlementId === null);
  q('#desk-redeemed').innerHTML = list(
    redeemed,
    redeemedCard,
    msg('No redeemed coupons can be undone.'),
  );
  q('#desk-results').innerHTML = list(
    ledger.coupons.filter(c => (c.status === 'redeemed' || c.status === 'paid') && c.result && !c.verifiedAt),
    resultCard,
    msg('No results are waiting to be confirmed.'),
  );
  q('#desk-expenses').innerHTML = list(
    ledger.expenses.filter(e => e.status === 'reserved'),
    expenseCard,
    msg('No expenses are waiting to be recorded.'),
  );
  q('#desk-recorded').innerHTML = list(
    ledger.expenses.filter(e => e.status === 'recorded'),
    recordedExpenseCard,
    msg('No expenses are recorded yet.'),
  );
  const sum = PawsLedger.fundSummary(ledger);
  q('#desk-funds').innerHTML =
    '<p><b>' +
    esc(tr('General fund, free: {amount}', { amount: gelText(sum.fund) })) +
    '</b></p><p><b>' +
    esc(tr('Site budget, free: {amount}', { amount: gelText(sum.budget) })) +
    '</b></p>';
  for (const [id, value] of Object.entries(typed)) {
    const el = q('#' + id);
    if (el) el.value = value;
  }
}
function setDeskStatus(text, error = false) {
  const status = q('#desk-status');
  status.textContent = text;
  status.classList.toggle('error', error);
  status.setAttribute('tabindex', '-1');
  status.focus({ preventScroll: true });
}
// Draws again what shows money or requests, after a change.
function refreshAfterMoney() {
  renderDesk();
  renderRequests();
  renderDogCards();
  refreshDogPage();
}
function runDeskAction(action, id, reason) {
  let out, done;
  if (action === 'approve') {
    out = deskApprove(id);
    done = out.issued
      ? tr('Approved. The coupon is issued.')
      : tr('Approved. Not enough money yet: {amount} is missing.', { amount: gelText(out.missing) });
  } else if (action === 'approve-only') {
    out = deskApproveOnly(id);
    done = tr(
      'Approved. Issue the coupon or reserve a recorded expense under Approved, waiting for money.',
    );
  } else if (action === 'reserve-expense') {
    // For this action `reason` holds the maximum typed, in lari.
    out = deskReserveExpense(id, reason);
    done = tr('Money is reserved for a recorded expense.');
  } else if (action === 'issue') {
    out = deskIssue(id);
    done = tr('The coupon is issued.');
  } else if (action === 'refuse') {
    out = deskRefuse(id, reason);
    done = tr('Request refused.');
  } else if (action === 'cancel') {
    out = deskCancel(id, reason);
    done = tr('Coupon cancelled. The money is back where it came from.');
  } else if (action === 'confirm') {
    out = deskConfirm(id);
    done = tr('Result confirmed. Donors who paid for it now see Verified.');
  } else if (action === 'undo') {
    out = deskUndo(id, reason);
    done = tr('Redemption undone. The money is reserved for the coupon again.');
  } else return null;
  // After a refusal because of an old page, the page shows what is true now.
  loadSaved();
  refreshAfterMoney();
  setDeskStatus(out.ok ? done : deskError(out), !out.ok);
  return out;
}
document.addEventListener('click', e => {
  const button = e.target?.closest?.('[data-desk]');
  if (!button) return;
  const card = button.closest('article');
  const field = button.dataset.desk === 'reserve-expense' ? '[data-max]' : '[data-reason]';
  const reason = card?.querySelector(field)?.value ?? '';
  runDeskAction(button.dataset.desk, button.dataset.id, reason);
});
// Recording an expense reads the receipt photo first, so it is not synchronous.
async function runExpenseAction(action, id, card) {
  const value = name => card?.querySelector('[data-field=' + name + ']')?.value ?? '';
  let out, done;
  if (action === 'release') {
    out = deskReleaseExpense(id);
    done = tr('Reserve released. The money is back where it came from.');
  } else if (action === 'record') {
    let photo = null;
    const file = card?.querySelector('[data-field=photo]')?.files?.[0];
    if (file) {
      try {
        photo = await photoToJpeg(file);
      } catch {
        out = { ok: false, reason: 'invalid_photo' };
      }
    }
    out ??= deskRecordExpense(id, {
      actual: value('actual'),
      date: value('date'),
      receipt: value('receipt'),
      photo,
    });
    const e = out.ok ? out.state.expenses.find(x => x.id === id) : null;
    done = e
      ? e.max > e.actual
        ? tr('Expense recorded. {amount} went back where it came from.', {
            amount: gelText(e.max - e.actual),
          })
        : tr('Expense recorded.')
      : '';
  } else return null;
  loadSaved();
  refreshAfterMoney();
  setDeskStatus(out.ok ? done : deskError(out), !out.ok);
  return out;
}
document.addEventListener('click', e => {
  const button = e.target?.closest?.('[data-expense]');
  if (!button) return;
  runExpenseAction(button.dataset.expense, button.dataset.id, button.closest('article'));
});
q('#desk-move-form').addEventListener('submit', e => {
  e.preventDefault();
  const input = q('#desk-move-amount'),
    status = q('#desk-move-status');
  const moved = PawsLedger.parseGel(input.value);
  const out = deskMove(input.value);
  loadSaved();
  if (!out.ok) {
    status.textContent = deskError(out);
    input.setAttribute('aria-invalid', 'true');
    input.focus();
    return;
  }
  status.textContent = '';
  input.removeAttribute('aria-invalid');
  input.value = '';
  refreshAfterMoney();
  setDeskStatus(tr('Moved {amount} to the site budget.', { amount: gelText(moved.tetri) }));
});

/* ---- Dog page: requests that wait for money ---- */

// The whole dollars that give at least `missing` tetri, at the planning rate.
function usdToCover(missing) {
  let usd = Math.max(1, Math.ceil(missing / 100 / planningRate));
  while (PawsLedger.tetriFromUsd(usd, planningRate) < missing) usd++;
  return Math.min(usd, PawsLedger.MAX_GIFT_USD);
}
// Approved requests of this dog that lack money. The page is public, so it shows only the
// item, the partner and the amount: never who asked or why.
function fundingNeedsHtml(dog) {
  const waiting = ledger.requests.filter(
    r => r.dog === dog && r.status === 'approved' && r.payment === null && missingFor(r) > 0,
  );
  if (!waiting.length) return '';
  return (
    '<div class="gift-box"><h4>' +
    esc(tr('Requests waiting for money')) +
    '</h4>' +
    waiting
      .map(r => {
        const missing = missingFor(r),
          usd = usdToCover(missing);
        return (
          '<div class="sponsor-line"><div><strong>' +
          esc(needLabel(r.item)) +
          '</strong><small>' +
          esc(
            tr('{item} from {partner}: {amount} is still needed.', {
              item: needLabel(r.item),
              partner: partnerName(r.partnerId),
              amount: gelText(missing),
            }),
          ) +
          '</small></div><button class="btn" type="button" data-fund-request="' +
          esc(r.id) +
          '">' +
          esc(tr('Fund {amount}', { amount: fmt(usd) })) +
          '</button></div>'
        );
      })
      .join('') +
    '</div>'
  );
}
document.addEventListener('click', e => {
  const button = e.target?.closest?.('[data-fund-request]');
  if (!button) return;
  loadSaved();
  const r = requestById(button.dataset.fundRequest);
  if (!r || !dogConfig[r.dog]) return;
  const missing = missingFor(r);
  if (!missing) return;
  const error = addGift(r.dog, usdToCover(missing));
  if (error) toast(error);
  refreshDogPage();
});
