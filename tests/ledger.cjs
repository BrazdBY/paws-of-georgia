// Rules of assets/ledger.js (money and coupons). Run by tests/demo-smoke.cjs.
const assert = require('node:assert/strict');
const path = require('node:path');
const L = require(path.join(__dirname, '..', 'assets', 'ledger.js'));

const DAY = 24 * 60 * 60 * 1000;
const T0 = 1_000_000;
const GEL = n => n * 100;

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    Object.values(o).forEach(deepFreeze);
  }
  return o;
}
// Every call gets a frozen state, so an operation that changes its input throws.
let n = 0;
function ok(result) {
  assert.equal(result.ok, true, 'Expected success, got ' + JSON.stringify(result.reason));
  assert.deepEqual(L.checkInvariants(result.state), []);
  return deepFreeze(result.state);
}
function refuse(result, reason) {
  assert.equal(result.ok, false);
  assert.equal(result.reason, reason);
  return result;
}
const donate = (s, o) => ok(L.addDonation(s, { id: 'd' + ++n, actor: 'system', now: T0, ...o }));
// A request by `requester`, approved by someone else.
function approved(s, { dog = 'luna', item = 'food', id = 'r' + ++n } = {}) {
  s = ok(L.createRequest(s, { id, dog, item, requester: 'vol', now: T0 }));
  return ok(L.approveRequest(s, { requestId: id, actor: 'coord', now: T0 }));
}
const issue = (s, o) =>
  L.issueCoupon(s, {
    couponId: 'c' + ++n,
    code: 'CODE' + n,
    partnerId: 'shop-a',
    price: GEL(70),
    actor: 'coord',
    now: T0,
    ...o,
  });
const balance = (s, k) => L.balances(s).groups[k];

// Example: 100 GEL for food and a 70 GEL bag allow one coupon, then refuse the second.
{
  let s = donate(L.createState(), { item: 'food', amount: GEL(100) });
  s = approved(s, { id: 'r1' });
  s = approved(s, { id: 'r2' });
  s = ok(issue(s, { requestId: 'r1', couponId: 'c1', code: 'A1' }));
  assert.equal(balance(s, '*/food').available, GEL(30));
  const before = JSON.stringify(s);
  refuse(issue(s, { requestId: 'r2', couponId: 'c2', code: 'A2' }), 'insufficient_funds');
  assert.equal(JSON.stringify(s), before, 'A refusal changes nothing');
  assert.equal(L.createState().history.length, 0);
  // 40 GEL more arrive ...
  const more = donate(s, { item: 'food', amount: GEL(40) });
  ok(issue(more, { requestId: 'r2', couponId: 'c2', code: 'A2' }));
  // ... or are added from the budget.
  let b = donate(s, { amount: GEL(40) });
  refuse(issue(b, { requestId: 'r2', couponId: 'c2', code: 'A2' }), 'insufficient_funds');
  b = ok(L.moveToBudget(b, { amount: GEL(40), actor: 'coord', now: T0 }));
  const done = ok(issue(b, { requestId: 'r2', couponId: 'c2', code: 'A2' }));
  assert.equal(L.balances(done).budget.reserved, GEL(40));
  assert.equal(balance(done, '*/food').available, 0);
}

// Order of money, one coupon paid by several donations, purposes kept apart.
{
  let s = L.createState();
  s = donate(s, { id: 'budgetmoney', amount: GEL(100) });
  s = ok(L.moveToBudget(s, { amount: GEL(100), actor: 'coord', now: T0 }));
  s = donate(s, { id: 'dogonly', dog: 'luna', amount: GEL(10) });
  s = donate(s, { id: 'shared', item: 'food', amount: GEL(10) });
  s = donate(s, { id: 'exact', dog: 'luna', item: 'food', amount: GEL(10) });
  s = donate(s, { id: 'otherdog', dog: 'milo', item: 'food', amount: GEL(500) });
  s = donate(s, { id: 'otheritem', dog: 'luna', item: 'bed', amount: GEL(500) });
  s = approved(s, { id: 'r1' });
  s = ok(issue(s, { requestId: 'r1', couponId: 'c1', code: 'X1', price: GEL(35) }));
  const c = s.coupons[0];
  assert.deepEqual(
    c.allocations.map(a => [a.donationId, a.pool, a.amount]),
    [
      ['exact', 'direct', GEL(10)],
      ['shared', 'direct', GEL(10)],
      ['dogonly', 'direct', GEL(10)],
      ['budgetmoney', 'budget', GEL(5)],
    ],
  );
  assert.equal(balance(s, 'milo/food').reserved, 0);
  assert.equal(balance(s, 'luna/bed').reserved, 0);
  // Cancelling returns exactly these amounts to these donations.
  const empty = JSON.stringify(s.donations);
  const back = ok(L.cancelCoupon(s, { couponId: 'c1', reason: 'Mistake', actor: 'coord', now: T0 + 1 }));
  assert.equal(back.coupons[0].status, 'cancelled');
  assert.equal(back.donations.reduce((t, d) => t + d.reserved + d.bReserved, 0), 0);
  assert.notEqual(JSON.stringify(back.donations), empty);
  assert.equal(back.donations.find(d => d.id === 'exact').reserved, 0);
  assert.equal(back.requests[0].status, 'approved');
  refuse(L.cancelCoupon(back, { couponId: 'c1', reason: 'Mistake', actor: 'coord', now: T0 }), 'wrong_status');
  // The request can be paid again.
  ok(issue(back, { requestId: 'r1', couponId: 'c9', code: 'X9' }));
  // Money for another dog or item is never used.
  let t = donate(L.createState(), { dog: 'milo', item: 'food', amount: GEL(500) });
  t = donate(t, { dog: 'luna', item: 'bed', amount: GEL(500) });
  t = approved(t, { id: 'r1' });
  refuse(issue(t, { requestId: 'r1' }), 'insufficient_funds');
}

// The budget cannot exceed the free money in the general fund.
{
  let s = donate(L.createState(), { amount: GEL(50) });
  s = donate(s, { dog: 'luna', amount: GEL(500) });
  refuse(L.moveToBudget(s, { amount: GEL(51), actor: 'coord', now: T0 }), 'insufficient_funds');
  s = ok(L.moveToBudget(s, { amount: GEL(30), actor: 'coord', now: T0 }));
  refuse(L.moveToBudget(s, { amount: GEL(21), actor: 'coord', now: T0 }), 'insufficient_funds');
  s = ok(L.moveToBudget(s, { amount: GEL(20), actor: 'coord', now: T0 }));
  assert.equal(balance(s, '*/*').available, 0);
  assert.equal(L.balances(s).budget.available, GEL(50));
  refuse(L.moveToBudget(s, { amount: 0, actor: 'coord', now: T0 }), 'invalid_amount');
  // General money cannot be spent without moving it.
  s = approved(s, { id: 'rx', dog: 'zed', item: 'food' });
  ok(issue(s, { requestId: 'rx', price: GEL(50) }));
  refuse(issue(s, { requestId: 'rx', price: GEL(50) + 1 }), 'insufficient_funds');
  let g = donate(L.createState(), { amount: GEL(500) });
  g = approved(g, { id: 'rx' });
  refuse(issue(g, { requestId: 'rx' }), 'insufficient_funds');
}

// The price stays as it was when the coupon was issued.
{
  let s = donate(L.createState(), { item: 'food', amount: GEL(500) });
  s = approved(s, { id: 'r1' });
  s = ok(issue(s, { requestId: 'r1', couponId: 'c1', code: 'P1', price: GEL(70) }));
  s = approved(s, { id: 'r2' });
  s = ok(issue(s, { requestId: 'r2', couponId: 'c2', code: 'P2', price: GEL(90) }));
  assert.deepEqual(
    s.coupons.map(c => c.price),
    [GEL(70), GEL(90)],
  );
  assert.equal(balance(s, '*/food').reserved, GEL(160));
}

// Nobody approves their own request, whatever roles they have; other states are checked.
{
  let s = ok(L.createRequest(L.createState(), { id: 'r1', dog: 'luna', item: 'food', requester: 'ana', now: T0 }));
  refuse(L.approveRequest(s, { requestId: 'r1', actor: 'ana', now: T0 }), 'own_request');
  refuse(L.approveRequest(s, { requestId: 'nope', actor: 'bob', now: T0 }), 'not_found');
  refuse(issue(s, { requestId: 'r1' }), 'wrong_status');
  const rejected = ok(L.rejectRequest(s, { requestId: 'r1', reason: 'Not needed', actor: 'bob', now: T0 }));
  assert.equal(rejected.requests[0].status, 'rejected');
  refuse(L.approveRequest(rejected, { requestId: 'r1', actor: 'bob', now: T0 }), 'wrong_status');
  s = ok(L.approveRequest(s, { requestId: 'r1', actor: 'bob', now: T0 }));
  assert.equal(s.requests[0].approver, 'bob');
  refuse(L.approveRequest(s, { requestId: 'r1', actor: 'cy', now: T0 }), 'wrong_status');
}

// Redemption: once, own partner only, any location, not after expiry; each refusal has a reason.
{
  let s = donate(L.createState(), { item: 'food', amount: GEL(500) });
  s = approved(s, { id: 'r1' });
  s = ok(issue(s, { requestId: 'r1', couponId: 'c1', code: 'R1', partnerId: 'shop-a' }));
  assert.equal(s.coupons[0].expiresAt, T0 + 30 * DAY);
  const redeem = (o, st = s) =>
    L.redeemCoupon(st, { code: 'R1', partnerId: 'shop-a', location: 'tbilisi-1', actor: 'clerk', now: T0 + DAY, ...o });
  refuse(redeem({ code: 'ZZZ' }), 'not_found');
  refuse(redeem({ partnerId: 'shop-b' }), 'another_partner');
  refuse(redeem({ now: T0 + 30 * DAY }), 'expired');
  refuse(redeem({ now: T0 + 31 * DAY }), 'expired');
  const done = ok(redeem({ location: 'batumi-2' }));
  assert.equal(done.coupons[0].status, 'redeemed');
  assert.equal(done.coupons[0].redeemedAt, T0 + DAY);
  assert.equal(done.coupons[0].redeemedLocation, 'batumi-2');
  const again = refuse(redeem({ location: 'tbilisi-1', now: T0 + 2 * DAY }, done), 'already_redeemed');
  assert.equal(again.at, T0 + DAY);
  assert.equal(again.location, 'batumi-2');
  refuse(redeem({ partnerId: 'shop-b' }, done), 'another_partner');
  // Expiry returns the money, and an expired coupon says "expired".
  const late = ok(L.expireCoupons(done, { actor: 'system', now: T0 + 40 * DAY }));
  assert.equal(late.coupons[0].status, 'redeemed', 'A redeemed coupon does not expire');
  const lapsed = ok(L.expireCoupons(s, { actor: 'system', now: T0 + 30 * DAY }));
  assert.equal(lapsed.coupons[0].status, 'expired');
  assert.equal(balance(lapsed, '*/food').available, GEL(500));
  assert.equal(lapsed.requests[0].status, 'approved');
  refuse(redeem({ now: T0 + DAY }, lapsed), 'expired');
  const soon = ok(L.expireCoupons(s, { actor: 'system', now: T0 + 29 * DAY }));
  assert.equal(soon.coupons[0].status, 'issued');
  // Cancelled coupons are refused with their own reason.
  const cancelled = ok(L.cancelCoupon(s, { couponId: 'c1', reason: 'Lost', actor: 'coord', now: T0 }));
  refuse(redeem({}, cancelled), 'cancelled');
  refuse(L.cancelCoupon(done, { couponId: 'c1', reason: 'Lost', actor: 'coord', now: T0 }), 'wrong_status');
  refuse(L.cancelCoupon(done, { couponId: 'x', reason: 'Lost', actor: 'coord', now: T0 }), 'not_found');
}

// A mistaken redemption can be undone until the coupon is in a settlement.
// A coupon enters one settlement only; a settlement is paid once.
{
  let s = donate(L.createState(), { item: 'food', amount: GEL(500) });
  for (const [i, partner] of [['1', 'shop-a'], ['2', 'shop-a'], ['3', 'shop-b']]) {
    s = approved(s, { id: 'r' + i });
    s = ok(issue(s, { requestId: 'r' + i, couponId: 'c' + i, code: 'S' + i, partnerId: partner, price: GEL(20) }));
  }
  const redeem = (st, i, partnerId, now) =>
    ok(L.redeemCoupon(st, { code: 'S' + i, partnerId, location: 'loc', actor: 'clerk', now }));
  s = redeem(s, '1', 'shop-a', T0 + 1000);
  s = redeem(s, '2', 'shop-a', T0 + 5000);
  s = redeem(s, '3', 'shop-b', T0 + 1000);
  refuse(L.undoRedemption(s, { couponId: 'c2', actor: 'coord', now: T0 + 6000 }), 'invalid_reason');
  refuse(L.undoRedemption(s, { couponId: 'c2', reason: '  ', actor: 'coord', now: T0 + 6000 }), 'invalid_reason');
  const undone = ok(L.undoRedemption(s, { couponId: 'c2', reason: 'Wrong item', actor: 'coord', now: T0 + 6000 }));
  assert.deepEqual(undone.history.at(-1).detail, { reason: 'Wrong item' });
  assert.equal(undone.coupons[1].status, 'issued');
  assert.equal(undone.coupons[1].redeemedAt, null);
  refuse(L.undoRedemption(undone, { couponId: 'c2', reason: 'Again', actor: 'coord', now: T0 }), 'wrong_status');
  const st = (o = {}) =>
    L.createSettlement(s, { id: 'st1', partnerId: 'shop-a', from: T0, to: T0 + 10000, actor: 'coord', now: T0 + 9000, ...o });
  refuse(st({ partnerId: 'shop-c' }), 'nothing_to_settle');
  refuse(st({ to: T0 + 2000 - 1500 }), 'nothing_to_settle');
  refuse(st({ to: T0 }), 'invalid_time');
  const settled = ok(st());
  assert.deepEqual(settled.settlements[0].couponIds, ['c1', 'c2']);
  assert.equal(settled.settlements[0].total, GEL(40));
  refuse(L.undoRedemption(settled, { couponId: 'c1', reason: 'Late', actor: 'coord', now: T0 }), 'in_settlement');
  refuse(
    L.createSettlement(settled, { id: 'st2', partnerId: 'shop-a', from: T0, to: T0 + 10000, actor: 'coord', now: T0 }),
    'nothing_to_settle',
  );
  const paid = ok(L.markSettlementPaid(settled, { settlementId: 'st1', actor: 'coord', now: T0 + 9500 }));
  assert.equal(paid.settlements[0].status, 'paid');
  assert.deepEqual(
    paid.coupons.map(c => c.status),
    ['paid', 'paid', 'redeemed'],
  );
  assert.equal(balance(paid, '*/food').spent, GEL(60));
  assert.equal(balance(paid, '*/food').reserved, 0);
  assert.deepEqual(L.balances(paid).partners, {
    'shop-a': { owed: 0, paid: GEL(40) },
    'shop-b': { owed: GEL(20), paid: 0 },
  });
  assert.equal(JSON.stringify(paid.donations), JSON.stringify(settled.donations), 'Paying changes no donation balance');
  const twice = refuse(L.markSettlementPaid(paid, { settlementId: 'st1', actor: 'coord', now: T0 }), 'already_paid');
  assert.equal(twice.at, T0 + 9500);
  refuse(L.markSettlementPaid(paid, { settlementId: 'none', actor: 'coord', now: T0 }), 'not_found');
  refuse(L.cancelCoupon(paid, { couponId: 'c1', reason: 'Lost', actor: 'coord', now: T0 }), 'wrong_status');
  refuse(L.redeemCoupon(paid, { code: 'S1', partnerId: 'shop-a', location: 'l', actor: 'a', now: T0 }), 'already_redeemed');
}

// Settling with a partner: totals, locations, the edges of a period, repeated creation and payment.
{
  let s = donate(L.createState(), { item: 'food', amount: GEL(1000) });
  const places = ['a-1', 'a-2'];
  // [coupon, partner, place, price in GEL, redeemed at]
  const rows = [
    ['1', 'shop-a', 'a-1', 10, T0 + 100],
    ['2', 'shop-a', 'a-2', 20, T0 + 200],
    ['3', 'shop-a', 'a-1', 30, T0 + 300],
    ['4', 'shop-a', 'a-1', 40, T0 + 400],
    ['5', 'shop-b', 'b-1', 50, T0 + 200],
  ];
  for (const [i, partner, , price] of rows) {
    s = approved(s, { id: 'q' + i });
    s = ok(issue(s, { requestId: 'q' + i, couponId: 'k' + i, code: 'SETTLE' + i, partnerId: partner, price: GEL(price) }));
  }
  s = ok(L.issueCoupon(approved(s, { id: 'q6' }), { couponId: 'k6', code: 'SETTLE6', requestId: 'q6', partnerId: 'shop-a', price: GEL(5), actor: 'coord', now: T0 }));
  for (const [i, partner, place, , at] of rows)
    s = ok(L.redeemCoupon(s, { code: 'SETTLE' + i, partnerId: partner, location: place, actor: 'clerk', now: at }));
  // k6 stays issued: it is not owed and never listed.
  const preview = o => L.settlementCandidates(s, { partnerId: 'shop-a', from: T0, to: T0 + 1000, ...o });
  const idsOf = r => r.coupons.map(c => c.id);

  // Totals: every redeemed coupon of the partner, none of another partner or an unredeemed one.
  assert.deepEqual(idsOf(preview()), ['k1', 'k2', 'k3', 'k4']);
  assert.equal(preview().total, GEL(100));
  // A preview changes nothing.
  assert.equal(L.createState().settlements.length, 0);
  assert.equal(s.settlements.length, 0);
  // Locations: one place, all places (null), and a place the partner does not have.
  assert.deepEqual(idsOf(preview({ location: 'a-1' })), ['k1', 'k3', 'k4']);
  assert.equal(preview({ location: 'a-1' }).total, GEL(80));
  assert.deepEqual(idsOf(preview({ location: null })), ['k1', 'k2', 'k3', 'k4']);
  assert.equal(preview({ location: 'a-2' }).total, GEL(20));
  refuse(preview({ location: 'zz', locations: places }), 'invalid_location');
  assert.deepEqual(idsOf(preview({ location: 'b-1' })), [], 'Another partner place gives nothing');
  // The edges of a period: `from` is included, `to` is not.
  assert.deepEqual(idsOf(preview({ from: T0 + 100, to: T0 + 400 })), ['k1', 'k2', 'k3']);
  assert.deepEqual(idsOf(preview({ from: T0 + 101, to: T0 + 401 })), ['k2', 'k3', 'k4']);
  assert.deepEqual(idsOf(preview({ from: T0 + 400, to: T0 + 401 })), ['k4']);
  assert.deepEqual(idsOf(preview({ from: T0 + 401, to: T0 + 500 })), []);
  assert.deepEqual(idsOf(preview({ from: T0, to: T0 + 100 })), []);
  refuse(preview({ from: T0 + 5, to: T0 + 5 }), 'invalid_time');
  refuse(preview({ from: T0 + 6, to: T0 + 5 }), 'invalid_time');
  refuse(preview({ partnerId: '' }), 'invalid_partner');

  // An empty period creates nothing, and no history entry.
  const empty = L.createSettlement(s, { id: 'e1', partnerId: 'shop-a', from: T0 + 500, to: T0 + 900, actor: 'coord', now: T0 + 1000 });
  refuse(empty, 'nothing_to_settle');
  assert.equal(s.settlements.length, 0);
  refuse(L.createSettlement(s, { id: 'e2', partnerId: 'shop-a', location: 'a-2', from: T0 + 250, to: T0 + 900, actor: 'coord', now: T0 + 1000 }), 'nothing_to_settle');

  // One place only: its coupons are fixed with their total; the others stay unsettled.
  // A list that is not the one the coordinator saw is refused.
  refuse(L.createSettlement(s, { id: 'e3', partnerId: 'shop-a', from: T0, to: T0 + 1000, expected: ['other'], actor: 'coord', now: T0 + 1000 }), 'list_changed');
  const one = ok(L.createSettlement(s, { id: 'st-1', partnerId: 'shop-a', location: 'a-1', locations: places, from: T0, to: T0 + 1000, actor: 'coord', now: T0 + 1000 }));
  assert.deepEqual(one.settlements[0].couponIds, ['k1', 'k3', 'k4']);
  assert.equal(one.settlements[0].total, GEL(80));
  assert.equal(one.settlements[0].location, 'a-1');
  assert.equal(one.settlements[0].status, 'open');
  assert.equal(one.settlements[0].reference, null);
  assert.deepEqual(one.coupons.map(c => c.settlementId), ['st-1', null, 'st-1', 'st-1', null, null]);
  assert.deepEqual(L.settlementSummary(one)['shop-a'], { redeemed: GEL(100), unsettled: GEL(20), open: GEL(80), paid: 0, owed: GEL(100) });
  // Repeated creation: the same coupons are in one settlement only, even from a stale view.
  refuse(L.createSettlement(one, { id: 'st-2', partnerId: 'shop-a', location: 'a-1', from: T0, to: T0 + 1000, actor: 'coord', now: T0 + 1001 }), 'nothing_to_settle');
  refuse(L.createSettlement(one, { id: 'st-1', partnerId: 'shop-a', from: T0, to: T0 + 1000, actor: 'coord', now: T0 + 1001 }), 'invalid_id');
  // A wider settlement now holds only what is left.
  const two = ok(L.createSettlement(one, { id: 'st-2', partnerId: 'shop-a', from: T0, to: T0 + 1000, actor: 'coord', now: T0 + 1002 }));
  assert.deepEqual(two.settlements[1].couponIds, ['k2']);
  assert.equal(two.settlements[1].total, GEL(20));
  assert.deepEqual(two.coupons.map(c => c.settlementId), ['st-1', 'st-2', 'st-1', 'st-1', null, null]);
  assert.equal(JSON.stringify(two.settlements[0]), JSON.stringify(one.settlements[0]), 'A settlement is fixed once made');

  // Payment: a date and an optional reference; once only.
  refuse(L.markSettlementPaid(two, { settlementId: 'st-1', paidOn: T0 + 5000, actor: 'coord', now: T0 + 2000 }), 'invalid_time');
  refuse(L.markSettlementPaid(two, { settlementId: 'st-1', paidOn: -1, actor: 'coord', now: T0 + 2000 }), 'invalid_time');
  refuse(L.markSettlementPaid(two, { settlementId: 'st-1', reference: 'x'.repeat(L.MAX_REFERENCE + 1), actor: 'coord', now: T0 + 2000 }), 'invalid_reference');
  refuse(L.markSettlementPaid(two, { settlementId: 'st-1', reference: 7, actor: 'coord', now: T0 + 2000 }), 'invalid_reference');
  const paid = ok(L.markSettlementPaid(two, { settlementId: 'st-1', paidOn: T0 + 1500, reference: '  Transfer 42  ', actor: 'coord', now: T0 + 2000 }));
  assert.equal(paid.settlements[0].status, 'paid');
  assert.equal(paid.settlements[0].paidAt, T0 + 1500);
  assert.equal(paid.settlements[0].reference, 'Transfer 42');
  assert.deepEqual(paid.settlements[0].couponIds, ['k1', 'k3', 'k4']);
  assert.equal(paid.settlements[0].total, GEL(80));
  assert.equal(paid.settlements[1].status, 'open', 'Another settlement is not paid');
  assert.deepEqual(paid.coupons.map(c => c.status), ['paid', 'redeemed', 'paid', 'paid', 'redeemed', 'issued']);
  // Owed and spent are not paid: spent is the same before and after payment.
  assert.deepEqual(L.settlementSummary(paid)['shop-a'], { redeemed: GEL(100), unsettled: 0, open: GEL(20), paid: GEL(80), owed: GEL(20) });
  assert.deepEqual(L.settlementSummary(paid)['shop-b'], { redeemed: GEL(50), unsettled: GEL(50), open: 0, paid: 0, owed: GEL(50) });
  assert.equal(JSON.stringify(paid.donations), JSON.stringify(two.donations), 'Paying changes no donation balance');
  // Repeated payment is refused and changes nothing (date and reference stay).
  const again = refuse(L.markSettlementPaid(paid, { settlementId: 'st-1', paidOn: T0 + 1800, reference: 'Other', actor: 'coord', now: T0 + 2100 }), 'already_paid');
  assert.equal(again.at, T0 + 1500);
  assert.equal(paid.settlements[0].reference, 'Transfer 42');
  // No reference and no date: today (now), and the reference is empty.
  const plain = ok(L.markSettlementPaid(paid, { settlementId: 'st-2', reference: '   ', actor: 'coord', now: T0 + 2200 }));
  assert.equal(plain.settlements[1].paidAt, T0 + 2200);
  assert.equal(plain.settlements[1].reference, null);
  // A paid coupon is not listed again, and the broken-rule check notices a damaged list.
  assert.deepEqual(idsOf(L.settlementCandidates(plain, { partnerId: 'shop-a', from: 0, to: T0 + 5000 })), []);
  const broken = JSON.parse(JSON.stringify(plain));
  broken.settlements[0].total += 1;
  assert.ok(L.checkInvariants(broken).some(p => /total does not match/.test(p)));
  const dup = JSON.parse(JSON.stringify(plain));
  dup.coupons[1].settlementId = 'st-1';
  assert.ok(L.checkInvariants(dup).some(p => /do not match/.test(p)));
}

// Money is spent at redemption; payment only settles the debt to the partner.
{
  let s = donate(L.createState(), { item: 'food', amount: GEL(100) });
  s = approved(s, { id: 'r1' });
  s = ok(issue(s, { requestId: 'r1', couponId: 'c1', code: 'M1', price: GEL(70) }));
  assert.equal(balance(s, '*/food').reserved, GEL(70));
  s = ok(L.redeemCoupon(s, { code: 'M1', partnerId: 'shop-a', location: 'l', actor: 'clerk', now: T0 + 1 }));
  const red = s;
  assert.equal(balance(s, '*/food').spent, GEL(70));
  assert.equal(balance(s, '*/food').reserved, 0);
  assert.deepEqual(L.balances(s).partners['shop-a'], { owed: GEL(70), paid: 0 });
  const undone = ok(L.undoRedemption(s, { couponId: 'c1', reason: 'Mistake', actor: 'coord', now: T0 + 2 }));
  assert.equal(balance(undone, '*/food').reserved, GEL(70));
  assert.equal(balance(undone, '*/food').spent, 0);
  assert.deepEqual(L.balances(undone).partners, {});
  s = ok(L.createSettlement(red, { id: 'st1', partnerId: 'shop-a', from: 0, to: T0 + 10, actor: 'coord', now: T0 + 3 }));
  s = ok(L.markSettlementPaid(s, { settlementId: 'st1', actor: 'coord', now: T0 + 4 }));
  assert.equal(balance(s, '*/food').spent, GEL(70));
  assert.deepEqual(L.balances(s).partners['shop-a'], { owed: 0, paid: GEL(70) });
}

// expireCoupons adds no history entry when nothing expired.
{
  let s = donate(L.createState(), { item: 'food', amount: GEL(100) });
  const none = ok(L.expireCoupons(s, { actor: 'system', now: T0 }));
  assert.equal(none.history.length, s.history.length);
  s = approved(s, { id: 'r1' });
  s = ok(issue(s, { requestId: 'r1', code: 'E1' }));
  const same = ok(L.expireCoupons(s, { actor: 'system', now: T0 + DAY }));
  assert.equal(same.history.length, s.history.length);
  const gone = ok(L.expireCoupons(s, { actor: 'system', now: T0 + 30 * DAY }));
  assert.equal(gone.history.length, s.history.length + 1);
}

// Expenses: reserve a maximum, record the actual; one request is paid only once.
{
  let s = donate(L.createState(), { id: 'big', dog: 'luna', item: 'vet', amount: GEL(300) });
  s = approved(s, { id: 'r1', item: 'vet' });
  s = ok(L.reserveExpense(s, { id: 'e1', requestId: 'r1', max: GEL(200), payee: 'vet-x', actor: 'coord', now: T0 }));
  assert.equal(balance(s, 'luna/vet').reserved, GEL(200));
  refuse(issue(s, { requestId: 'r1', price: GEL(10) }), 'request_in_use');
  refuse(L.reserveExpense(s, { id: 'e2', requestId: 'r1', max: GEL(10), actor: 'coord', now: T0 }), 'request_in_use');
  // Above the maximum is refused (a new approval is needed); nothing changes.
  const over = L.recordExpense(s, { expenseId: 'e1', actual: GEL(200) + 1, receipt: 'R-1', actor: 'coord', now: T0 });
  refuse(over, 'exceeds_reserve');
  assert.equal(over.max, GEL(200));
  // A receipt reference, a real date and a JPEG photo are needed.
  const rec = { expenseId: 'e1', actual: GEL(150), receipt: 'R-1', actor: 'coord', now: T0 + 5 };
  refuse(L.recordExpense(s, { ...rec, receipt: undefined }), 'invalid_reference');
  refuse(L.recordExpense(s, { ...rec, receipt: '   ' }), 'invalid_reference');
  refuse(L.recordExpense(s, { ...rec, receipt: 'x'.repeat(L.MAX_REFERENCE + 1) }), 'invalid_reference');
  refuse(L.recordExpense(s, { ...rec, paidOn: T0 + 6 }), 'invalid_time');
  refuse(L.recordExpense(s, { ...rec, photo: 'http://example.com/a.jpg' }), 'invalid_photo');
  refuse(L.recordExpense(s, { ...rec, photo: 'data:image/jpeg;base64,' + 'A'.repeat(L.MAX_PHOTO) }), 'invalid_photo');
  const recorded = ok(
    L.recordExpense(s, { ...rec, actual: GEL(150), paidOn: T0 + 2, photo: 'data:image/jpeg;base64,AAAA', now: T0 + 5 }),
  );
  assert.equal(recorded.expenses[0].paidOn, T0 + 2);
  assert.equal(recorded.expenses[0].receipt, 'R-1');
  assert.equal(recorded.expenses[0].photo, 'data:image/jpeg;base64,AAAA');
  // The full maximum is allowed; nothing is left to return.
  const full = ok(L.recordExpense(s, { ...rec, actual: GEL(200) }));
  assert.equal(balance(full, 'luna/vet').available, GEL(100));
  assert.deepEqual(L.checkInvariants(recorded), []);
  assert.equal(balance(recorded, 'luna/vet').spent, GEL(150));
  assert.equal(balance(recorded, 'luna/vet').reserved, 0);
  assert.equal(balance(recorded, 'luna/vet').available, GEL(150));
  refuse(L.recordExpense(recorded, { expenseId: 'e1', actual: 1, receipt: 'R', actor: 'coord', now: T0 }), 'wrong_status');
  // A recorded expense cannot be released, and a request paid by expense cannot get a coupon.
  refuse(L.cancelExpense(recorded, { expenseId: 'e1', actor: 'coord', now: T0 }), 'wrong_status');
  refuse(issue(recorded, { requestId: 'r1', price: GEL(10) }), 'request_in_use');
  refuse(L.reserveExpense(recorded, { id: 'e3', requestId: 'r1', max: GEL(10), actor: 'coord', now: T0 }), 'request_in_use');
  // A released reserve gives everything back and the request can be paid again, once.
  const cancelled = ok(L.cancelExpense(s, { expenseId: 'e1', actor: 'coord', now: T0 }));
  assert.equal(balance(cancelled, 'luna/vet').available, GEL(300));
  assert.equal(balance(cancelled, 'luna/vet').reserved, 0);
  refuse(L.cancelExpense(cancelled, { expenseId: 'e1', actor: 'coord', now: T0 }), 'wrong_status');
  refuse(L.recordExpense(cancelled, { ...rec }), 'wrong_status');
  const again = ok(issue(cancelled, { requestId: 'r1', price: GEL(10) }));
  refuse(L.reserveExpense(again, { id: 'e4', requestId: 'r1', max: GEL(10), actor: 'coord', now: T0 }), 'request_in_use');
  // The maximum is reserved only when that much is available for the purpose.
  refuse(L.reserveExpense(cancelled, { id: 'e5', requestId: 'r1', max: GEL(300) + 1, actor: 'coord', now: T0 }), 'insufficient_funds');
  // The reverse: a coupon blocks an expense.
  let c = approved(donate(L.createState(), { item: 'vet', amount: GEL(300) }), { id: 'r1', item: 'vet' });
  c = ok(issue(c, { requestId: 'r1', price: GEL(10) }));
  refuse(L.reserveExpense(c, { id: 'e1', requestId: 'r1', max: GEL(10), actor: 'coord', now: T0 }), 'request_in_use');
  // An expense cannot reserve more than is available. The unspent part returns to its origin.
  let m = donate(L.createState(), { id: 'a', dog: 'luna', item: 'vet', amount: GEL(50) });
  m = donate(m, { id: 'b', item: 'vet', amount: GEL(50) });
  m = approved(m, { id: 'r1', item: 'vet' });
  refuse(L.reserveExpense(m, { id: 'e1', requestId: 'r1', max: GEL(101), actor: 'coord', now: T0 }), 'insufficient_funds');
  m = ok(L.reserveExpense(m, { id: 'e1', requestId: 'r1', max: GEL(100), actor: 'coord', now: T0 }));
  m = ok(L.recordExpense(m, { expenseId: 'e1', actual: GEL(60), receipt: 'R-2', actor: 'coord', now: T0 }));
  assert.deepEqual(
    m.donations.map(d => [d.id, d.spent, d.reserved]),
    [['a', GEL(50), 0], ['b', GEL(10), 0]],
  );
  // The reserve keeps the maximum; the real share taken from each donation is stored apart.
  const e = m.expenses[0];
  assert.deepEqual(e.allocations.map(a => [a.donationId, a.amount]), [['a', GEL(50)], ['b', GEL(50)]]);
  assert.deepEqual(e.spentAllocations.map(a => [a.donationId, a.amount]), [['a', GEL(50)], ['b', GEL(10)]]);
  assert.equal(e.spentAllocations.reduce((t, a) => t + a.amount, 0), e.actual);
}

// Splitting a donation larger than the need.
{
  assert.deepEqual(L.splitDonation({ dog: 'luna', item: 'food', amount: 100 }, 70), [
    { dog: 'luna', item: 'food', amount: 70 },
    { dog: 'luna', item: null, amount: 30 },
  ]);
  assert.deepEqual(L.splitDonation({ dog: null, item: 'food', amount: 100 }, 70), [
    { dog: null, item: 'food', amount: 70 },
    { dog: null, item: null, amount: 30 },
  ]);
  assert.deepEqual(L.splitDonation({ dog: null, item: 'food', amount: 100 }, 0), [
    { dog: null, item: null, amount: 100 },
  ]);
  assert.equal(L.splitDonation({ dog: 'luna', item: 'food', amount: 50 }, 70).length, 1);
  assert.equal(L.splitDonation({ dog: 'luna', item: null, amount: 500 }, 70).length, 1);
}

// Invalid input is refused; the history is only appended to and says who, what, when, amount.
{
  const s0 = L.createState();
  refuse(L.addDonation(s0, { id: 'a', amount: 1.5, actor: 'x', now: T0 }), 'invalid_amount');
  refuse(L.addDonation(s0, { id: 'a', amount: 100, actor: '', now: T0 }), 'invalid_actor');
  refuse(L.addDonation(s0, { id: 'a', amount: 100, actor: 'x', now: 'soon' }), 'invalid_time');
  let s = ok(L.addDonation(s0, { id: 'a', amount: 100, actor: 'x', now: T0 }));
  refuse(L.addDonation(s, { id: 'a', amount: 100, actor: 'x', now: T0 }), 'invalid_id');
  const h1 = s.history.slice();
  s = ok(L.moveToBudget(s, { amount: 40, actor: 'coord', now: T0 + 5 }));
  assert.deepEqual(s.history.slice(0, 1), h1);
  assert.deepEqual(s.history[1], {
    seq: 2,
    actor: 'coord',
    action: 'budget_funded',
    at: T0 + 5,
    amount: 40,
    ref: null,
  });
}

// A donation keeps the dollars shown to the donor and the rate used; examples are marked.
{
  const s0 = L.createState();
  const d = ok(L.addDonation(s0, { id: 'a', item: 'food', amount: GEL(70), usd: 26, rate: 2.7, example: true, donor: 'alex', actor: 'x', now: T0 })).donations[0];
  assert.equal(d.usd, 26);
  assert.equal(d.rate, 2.7);
  assert.equal(d.example, true);
  const plain = ok(L.addDonation(s0, { id: 'b', amount: 100, actor: 'x', now: T0 })).donations[0];
  assert.deepEqual([plain.usd, plain.rate, plain.example], [null, null, false]);
  refuse(L.addDonation(s0, { id: 'c', amount: 100, usd: 1.5, actor: 'x', now: T0 }), 'invalid_usd');
  refuse(L.addDonation(s0, { id: 'c', amount: 100, usd: -1, actor: 'x', now: T0 }), 'invalid_usd');
  refuse(L.addDonation(s0, { id: 'c', amount: 100, rate: 0, actor: 'x', now: T0 }), 'invalid_rate');
  refuse(L.addDonation(s0, { id: 'c', amount: 100, rate: '2.7', actor: 'x', now: T0 }), 'invalid_rate');
}

// Saved ledger data is trusted only when it has the right shape and keeps every rule.
{
  const good = donate(L.createState(), { id: 'g1', item: 'food', amount: GEL(70), usd: 26, rate: 2.7 });
  assert.equal(L.isSound(L.createState()), true);
  assert.equal(L.isSound(JSON.parse(JSON.stringify(good))), true);
  const broken = mutate => {
    const copy = JSON.parse(JSON.stringify(good));
    mutate(copy);
    return L.isSound(copy);
  };
  for (const bad of [undefined, null, 'ledger', 5, [], {}, { donations: 'x' }])
    assert.equal(L.isSound(bad), false, JSON.stringify(bad));
  assert.equal(broken(s => delete s.history), false);
  assert.equal(broken(s => (s.requests = {})), false);
  assert.equal(broken(s => s.coupons.push(7)), false);
  assert.equal(broken(s => (s.donations[0].spent = GEL(71))), false, 'More used than received');
  assert.equal(broken(s => (s.donations[0].amount = 'a lot')), false);
  assert.equal(broken(s => (s.donations[0].amount = 0)), false);
  assert.equal(broken(s => (s.donations[0].reserved = -1)), false);
  assert.equal(broken(s => (s.donations[0].dog = 5)), false);
  assert.equal(broken(s => (s.donations[0].rate = 'x')), false);
  assert.equal(broken(s => s.donations.push({ ...s.donations[0] })), false, 'Duplicate id');
  assert.equal(broken(s => (s.donations[0].moved = 1)), false, 'Budget on purpose money');
}

// A long sequence of mixed operations: no balance goes negative and the sums always agree.
{
  let seed = 12345;
  const rnd = k => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor(seed / 65536) % k;
  };
  const dogs = ['luna', 'milo'],
    items = ['food', 'vet'],
    partners = ['shop-a', 'shop-b'];
  let s = L.createState(),
    now = T0,
    id = 0,
    applied = 0,
    refused = 0,
    historyLength = 0;
  const codes = [];
  const next = () => 'g' + ++id;
  for (let step = 0; step < 600; step++) {
    now += rnd(3 * DAY);
    const pick = a => a[rnd(a.length)];
    const pickOf = list => (list.length ? list[rnd(list.length)] : { id: 'none', code: 'none' });
    const amount = (1 + rnd(120)) * 100;
    let r;
    switch (rnd(13)) {
      case 0:
      case 1:
        r = L.addDonation(s, {
          id: next(),
          dog: rnd(2) ? pick(dogs) : null,
          item: rnd(2) ? pick(items) : null,
          amount,
          actor: 'system',
          now,
        });
        break;
      case 2:
        r = L.moveToBudget(s, { amount, actor: 'coord', now });
        break;
      case 3:
        r = L.createRequest(s, { id: next(), dog: pick(dogs), item: pick(items), requester: pick(['ana', 'bob']), now });
        break;
      case 4:
        r = L.approveRequest(s, { requestId: pickOf(s.requests).id, actor: pick(['ana', 'bob', 'coord']), now });
        break;
      case 5: {
        const code = 'K' + id++;
        codes.push(code);
        r = L.issueCoupon(s, {
          couponId: next(),
          code,
          requestId: pickOf(s.requests).id,
          partnerId: pick(partners),
          price: amount,
          actor: 'coord',
          now,
        });
        break;
      }
      case 6:
        r = L.redeemCoupon(s, {
          code: codes.length ? pick(codes) : 'none',
          partnerId: pick(partners),
          location: 'loc' + rnd(3),
          actor: 'clerk',
          now,
        });
        break;
      case 7:
        r = L.undoRedemption(s, { couponId: pickOf(s.coupons).id, reason: 'Mistake', actor: 'coord', now });
        break;
      case 8:
        r = L.expireCoupons(s, { actor: 'system', now });
        break;
      case 9:
        r = rnd(2)
          ? L.cancelCoupon(s, { couponId: pickOf(s.coupons).id, reason: 'Test', actor: 'coord', now })
          : L.cancelExpense(s, { expenseId: pickOf(s.expenses).id, actor: 'coord', now });
        break;
      case 10:
        r = rnd(2)
          ? L.createSettlement(s, { id: next(), partnerId: pick(partners), from: 0, to: now + 1, actor: 'coord', now })
          : L.markSettlementPaid(s, { settlementId: pickOf(s.settlements).id, actor: 'coord', now });
        break;
      case 11:
        r = L.reserveExpense(s, { id: next(), requestId: pickOf(s.requests).id, max: amount, actor: 'coord', now });
        break;
      default:
        r = L.recordExpense(s, { expenseId: pickOf(s.expenses).id, actual: rnd(amount + 1), receipt: 'R', actor: 'coord', now });
    }
    if (r.ok) {
      applied++;
      s = deepFreeze(r.state);
      const quiet = r.expired && r.expired.length === 0;
      assert.equal(s.history.length, historyLength + (quiet ? 0 : 1), 'Each operation adds one entry');
      historyLength = s.history.length;
    } else refused++;
    assert.deepEqual(L.checkInvariants(s), [], 'Step ' + step);
    const { groups, budget } = L.balances(s);
    for (const g of [...Object.values(groups), budget]) {
      assert.ok(g.available >= 0 && g.reserved >= 0 && g.spent >= 0);
      assert.equal(g.received, g.available + g.reserved + g.spent);
    }
  }
  assert.ok(applied > 150 && refused > 50, 'The sequence must mix successes and refusals');
  assert.ok(s.coupons.length > 5 && s.settlements.length > 0, 'The sequence must reach coupons and settlements');
  assert.deepEqual(
    s.history.map(h => h.seq),
    s.history.map((h, i) => i + 1),
  );
}
// Amounts typed by a donor, and days of food.
{
  const parse = text => L.parseUsd(text);
  assert.deepEqual(parse('10'), { ok: true, usd: 10 });
  assert.deepEqual(parse(' 25.00 '), { ok: true, usd: 25 });
  assert.deepEqual(parse('10000'), { ok: true, usd: L.MAX_GIFT_USD });
  const reasons = {
    '': 'empty',
    '   ': 'empty',
    abc: 'not_a_number',
    '1e3': 'not_a_number',
    '1,000': 'not_a_number',
    '$5': 'not_a_number',
    '0': 'not_positive',
    '0.00': 'not_positive',
    '-1': 'not_positive',
    '-0.5': 'not_positive',
    '10001': 'too_large',
    '99999999999999999999999999999': 'too_large',
    ['1' + '0'.repeat(400)]: 'too_large',
    '12.5': 'not_whole',
    '0.5': 'not_whole',
  };
  for (const [text, reason] of Object.entries(reasons)) refuse(parse(text), reason);
  for (const bad of [null, undefined, 5, {}]) refuse(parse(bad), 'empty');
  assert.equal(L.tetriFromUsd(10, 2.7), 2700);
  assert.equal(L.tetriFromUsd(25, 2.7), 6750);
  assert.equal(L.DAY_OF_FOOD * L.DAYS_PER_BAG, GEL(70));
  // Days of food add up per dog and for the shared need, and only for the food item.
  let s = L.createState();
  s = donate(s, { id: 'day-1', dog: 'luna', item: 'food', amount: 350, part: 'day' });
  s = donate(s, { id: 'day-2', dog: 'luna', item: 'food', amount: 700, part: 'day' });
  s = donate(s, { id: 'day-3', dog: null, item: 'food', amount: 350, part: 'day' });
  s = donate(s, { id: 'bag', dog: 'luna', item: 'food', amount: GEL(70) });
  s = donate(s, { id: 'gift', dog: 'luna', item: null, amount: 1000 });
  assert.equal(L.foodFunded(s, 'luna'), 1050);
  assert.equal(L.foodFunded(s, null), 350);
  assert.equal(L.foodFunded(s, 'milo'), 0);
  assert.equal(s.donations.find(d => d.id === 'bag').part, undefined);
  refuse(L.addDonation(s, { id: 'x1', dog: 'luna', item: 'exam', amount: 350, part: 'day', actor: 'a', now: T0 }), 'invalid_purpose');
  refuse(L.addDonation(s, { id: 'x2', dog: 'luna', item: null, amount: 350, part: 'day', actor: 'a', now: T0 }), 'invalid_purpose');
  refuse(L.addDonation(s, { id: 'x3', dog: 'luna', item: 'food', amount: 350, part: 'week', actor: 'a', now: T0 }), 'invalid_purpose');
  assert.equal(L.isSound(s), true);
  // A gift of days larger than what the bag still lacks: the rest stays with the dog, or goes
  // to the general fund for the shared need.
  const dog = L.splitDonation({ dog: 'luna', item: 'food', amount: 8750 }, 5950);
  assert.deepEqual(dog, [
    { dog: 'luna', item: 'food', amount: 5950 },
    { dog: 'luna', item: null, amount: 2800 },
  ]);
  assert.deepEqual(L.splitDonation({ dog: null, item: 'food', amount: 8750 }, 5950), [
    { dog: null, item: 'food', amount: 5950 },
    { dog: null, item: null, amount: 2800 },
  ]);
  assert.deepEqual(L.splitDonation({ dog: 'luna', item: 'food', amount: 350 }, 350), [{ dog: 'luna', item: 'food', amount: 350 }]);
  assert.deepEqual(L.splitDonation({ dog: null, item: 'food', amount: 350 }, 0), [{ dog: null, item: null, amount: 350 }]);
}

// Requests with a partner, a price and a reason; refusals and cancellations need a reason.
{
  const request = (s, o = {}) =>
    L.createRequest(s, {
      id: 'q1', dog: 'luna', item: 'food', requester: 'vol', partnerId: 'shop-a', price: GEL(70),
      reason: '  She has run out of food  ', now: T0, ...o,
    });
  const s0 = ok(request(L.createState()));
  assert.equal(s0.requests[0].reason, 'She has run out of food');
  assert.equal(s0.requests[0].partnerId, 'shop-a');
  assert.equal(s0.requests[0].price, GEL(70));
  refuse(request(L.createState(), { reason: '   ' }), 'invalid_reason');
  refuse(request(L.createState(), { reason: 'x'.repeat(L.MAX_REASON + 1) }), 'invalid_reason');
  refuse(request(L.createState(), { price: 0 }), 'invalid_amount');
  refuse(request(L.createState(), { partnerId: '' }), 'invalid_partner');

  // Refusal needs a reason, and keeps it. An approved request that has no money can still be refused.
  refuse(L.rejectRequest(s0, { requestId: 'q1', reason: ' ', actor: 'coord', now: T0 }), 'invalid_reason');
  refuse(L.rejectRequest(s0, { requestId: 'q1', actor: 'coord', now: T0 }), 'invalid_reason');
  const refused = ok(L.rejectRequest(s0, { requestId: 'q1', reason: 'Too expensive', actor: 'coord', now: T0 }));
  assert.equal(refused.requests[0].status, 'rejected');
  assert.equal(refused.requests[0].refusal, 'Too expensive');
  refuse(L.rejectRequest(refused, { requestId: 'q1', reason: 'Again', actor: 'coord', now: T0 }), 'wrong_status');
  const waiting = ok(L.approveRequest(s0, { requestId: 'q1', actor: 'coord', now: T0 }));
  assert.equal(ok(L.rejectRequest(waiting, { requestId: 'q1', reason: 'Changed', actor: 'coord', now: T0 })).requests[0].status, 'rejected');
  // Their own request cannot be approved, whatever the other state.
  refuse(L.approveRequest(s0, { requestId: 'q1', actor: 'vol', now: T0 }), 'own_request');

  // Too little money: the request stays approved, nothing is reserved, and the funds can be read.
  let s = donate(waiting, { dog: 'luna', amount: GEL(20) });
  assert.deepEqual(L.fundsFor(s, 'luna', 'food'), { total: GEL(20), parts: [{ purpose: 'dog', amount: GEL(20) }] });
  const failed = refuse(issue(s, { requestId: 'q1', couponId: 'c1', code: 'ABCDEFGH', partnerId: 'shop-a', price: GEL(70) }), 'insufficient_funds');
  assert.equal(failed.ok, false);
  assert.equal(s.requests[0].status, 'approved');
  assert.equal(L.balances(s).groups['luna/*'].reserved, 0);
  // The coupon is for the partner and price of the request only.
  refuse(issue(s, { requestId: 'q1', partnerId: 'shop-b', price: GEL(70) }), 'invalid_partner');
  refuse(issue(s, { requestId: 'q1', partnerId: 'shop-a', price: GEL(10) }), 'invalid_amount');
  // The missing money arrives, then the coupon can be issued.
  s = donate(s, { dog: 'luna', amount: GEL(50) });
  s = ok(issue(s, { requestId: 'q1', couponId: 'c1', code: 'ABCDEFGH', partnerId: 'shop-a', price: GEL(70) }));
  assert.equal(s.requests[0].status, 'issued');
  assert.equal(L.fundsFor(s, 'luna', 'food').total, 0);
  // The same request cannot be paid twice (a second tab with the same request).
  refuse(issue(s, { requestId: 'q1', couponId: 'c2', code: 'JKMNPQRS', partnerId: 'shop-a', price: GEL(70) }), 'request_in_use');

  // Cancelling needs a reason; the money returns to where it came from.
  const before = JSON.stringify(s.donations);
  refuse(L.cancelCoupon(s, { couponId: 'c1', actor: 'coord', now: T0 }), 'invalid_reason');
  refuse(L.cancelCoupon(s, { couponId: 'c1', reason: '  ', actor: 'coord', now: T0 }), 'invalid_reason');
  const cancelled = ok(L.cancelCoupon(s, { couponId: 'c1', reason: 'Dog was adopted', actor: 'coord', now: T0 + 5 }));
  assert.equal(cancelled.coupons[0].cancelReason, 'Dog was adopted');
  assert.equal(cancelled.history.at(-1).detail.reason, 'Dog was adopted');
  assert.equal(L.fundsFor(cancelled, 'luna', 'food').total, GEL(70));
  assert.notEqual(JSON.stringify(cancelled.donations), before);
  assert.equal(L.balances(cancelled).groups['luna/*'].reserved, 0);
}

// Fund and budget: only free general money moves, never more than is free.
{
  let s = donate(L.createState(), { amount: GEL(100) });
  s = donate(s, { item: 'food', amount: GEL(500) });
  s = donate(s, { dog: 'luna', amount: GEL(500) });
  assert.deepEqual(L.fundSummary(s), { fund: GEL(100), budget: 0 });
  refuse(L.moveToBudget(s, { amount: GEL(100) + 1, actor: 'coord', now: T0 }), 'insufficient_funds');
  refuse(L.moveToBudget(s, { amount: 0, actor: 'coord', now: T0 }), 'invalid_amount');
  refuse(L.moveToBudget(s, { amount: 1.5, actor: 'coord', now: T0 }), 'invalid_amount');
  s = ok(L.moveToBudget(s, { amount: GEL(60), actor: 'coord', now: T0 }));
  assert.deepEqual(L.fundSummary(s), { fund: GEL(40), budget: GEL(60) });
  refuse(L.moveToBudget(s, { amount: GEL(41), actor: 'coord', now: T0 }), 'insufficient_funds');
  // The budget pays after the money meant for the dog and item (it is the last resort).
  assert.deepEqual(
    L.fundsFor(s, 'milo', 'food').parts,
    [{ purpose: 'item', amount: GEL(500) }, { purpose: 'budget', amount: GEL(60) }],
  );
  // A reserved part of the budget cannot be moved again or counted as free.
  s = approved(s, { id: 'r1', dog: 'milo', item: 'toy' });
  s = ok(issue(s, { requestId: 'r1', couponId: 'cb', code: 'BUDGETAA', price: GEL(45) }));
  assert.deepEqual(L.fundSummary(s), { fund: GEL(40), budget: GEL(15) });
  s = ok(L.moveToBudget(s, { amount: GEL(40), actor: 'coord', now: T0 }));
  assert.deepEqual(L.fundSummary(s), { fund: 0, budget: GEL(55) });
  refuse(L.moveToBudget(s, { amount: 1, actor: 'coord', now: T0 }), 'insufficient_funds');
  // Cancelling gives the budget money back to the budget.
  s = ok(L.cancelCoupon(s, { couponId: 'cb', reason: 'Not needed', actor: 'coord', now: T0 }));
  assert.deepEqual(L.fundSummary(s), { fund: 0, budget: GEL(100) });
  // Amounts in lari typed by the coordinator.
  assert.deepEqual(L.parseGel('12'), { ok: true, tetri: 1200 });
  assert.deepEqual(L.parseGel(' 12.5 '), { ok: true, tetri: 1250 });
  assert.deepEqual(L.parseGel('0.07'), { ok: true, tetri: 7 });
  for (const [text, reason] of Object.entries({
    '': 'empty', abc: 'not_a_number', '1,5': 'not_a_number', '0': 'not_positive', '-3': 'not_positive',
    '1000001': 'too_large', '1.005': 'too_many_decimals',
  }))
    refuse(L.parseGel(text), reason);
}

// Coupon codes: random, no look-alike characters, nothing about people or money, easy to type.
{
  const crypto = require('node:crypto');
  const make = () => L.codeFromBytes(crypto.getRandomValues(new Uint8Array(64)));
  const a = make();
  assert.equal(a.length, L.CODE_LENGTH);
  assert.match(a, new RegExp('^[' + L.CODE_ALPHABET + ']+$'));
  assert.doesNotMatch(L.CODE_ALPHABET, /[01OILU]/);
  assert.notEqual(a, make());
  assert.equal(new Set(Array.from({ length: 200 }, make)).size, 200);
  // The same bytes give the same code (the caller supplies randomness); too few bytes give none.
  assert.equal(L.codeFromBytes([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]), 'ABCDEFGHJKMNPQRSTVWX');
  assert.equal(L.codeFromBytes([1, 2, 3]), null);
  // Bytes that would favour some characters are skipped.
  assert.equal(L.codeFromBytes([255, 250, 240, 0], 1), 'A');
  // Every character is possible and used about equally.
  const counts = {};
  for (let i = 0; i < 2000; i++) for (const ch of make()) counts[ch] = (counts[ch] || 0) + 1;
  assert.equal(Object.keys(counts).length, L.CODE_ALPHABET.length);
  const mean = (2000 * L.CODE_LENGTH) / L.CODE_ALPHABET.length;
  for (const n of Object.values(counts)) assert.ok(n > mean * 0.8 && n < mean * 1.2);
  // Short form: first characters in groups; letter case, spaces and dashes are ignored.
  assert.equal(L.formatShort('ABCDEFGHJKMNPQRSTVWX'), 'ABCD-EFGH');
  assert.equal(L.normalizeCode(' abcd-efgh \n'), 'ABCDEFGH');
  let s = donate(L.createState(), { dog: 'luna', amount: GEL(500) });
  s = approved(s, { id: 'r1' });
  s = ok(issue(s, { requestId: 'r1', couponId: 'c1', code: 'ABCDEFGHJKMNPQRSTVWX' }));
  for (const typed of ['ABCDEFGHJKMNPQRSTVWX', 'abcd efgh jkmn pqrs tvwx', 'abcd-efgh', ' AbCdEfGh ']) {
    assert.equal(L.findCoupon(s, typed)?.id, 'c1', typed);
  }
  for (const typed of ['', 'ABCDEFG', 'ABCDEFGX', 'ABCDEFGHJ', null]) assert.equal(L.findCoupon(s, typed), null, String(typed));
  // A new coupon cannot take a short form that is already used.
  s = approved(s, { id: 'r2' });
  refuse(issue(s, { requestId: 'r2', couponId: 'c2', code: 'ABCDEFGHXXXXXXXXXXXX' }), 'invalid_code');
  // The code says nothing about the dog, item, partner or price.
  const c = s.coupons[0];
  const text = c.code.toLowerCase();
  for (const word of ['luna', 'food', 'shop', String(c.price)]) assert.ok(!text.includes(word));
}

// A partner checks a coupon (nothing changes) and redeems it once, whatever way the code is typed.
{
  let s = donate(L.createState(), { item: 'food', amount: GEL(100) });
  s = approved(s, { id: 'r1' });
  s = ok(issue(s, { requestId: 'r1', couponId: 'c1', code: 'ABCDEFGHJKMNPQRSTVWX' }));
  const check = (st, o = {}) => L.checkCoupon(st, { code: 'abcd-efgh', partnerId: 'shop-a', now: T0 + 1, ...o });
  const before = JSON.stringify(s);
  const seen = check(s);
  assert.deepEqual(
    { ok: seen.ok, item: seen.item, price: seen.price, expiresAt: seen.expiresAt },
    { ok: true, item: 'food', price: GEL(70), expiresAt: T0 + 30 * DAY },
  );
  assert.equal(JSON.stringify(s), before, 'Checking changes nothing');
  refuse(check(s, { code: 'ZZZZZZZZ' }), 'not_found');
  refuse(check(s, { code: 'ABCD' }), 'not_found');
  refuse(check(s, { partnerId: 'shop-b' }), 'another_partner');
  assert.equal(refuse(check(s, { now: T0 + 30 * DAY }), 'expired').expiresAt, T0 + 30 * DAY);
  const redeem = (st, o = {}) =>
    L.redeemCoupon(st, { code: ' abcd efgh ', partnerId: 'shop-a', location: 'a1', locations: ['a1', 'a2'], actor: 'clerk', now: T0 + 5, ...o });
  refuse(redeem(s, { location: 'b1' }), 'invalid_location');
  refuse(redeem(s, { partnerId: 'shop-b' }), 'another_partner');
  const done = ok(redeem(s));
  assert.equal(done.coupons[0].redeemedLocation, 'a1');
  assert.equal(done.coupons[0].redeemedAt, T0 + 5);
  assert.equal(balance(done, '*/food').spent, GEL(70));
  assert.equal(balance(done, '*/food').reserved, 0);
  // Again, by the short or the full code: refused, and it says where and when.
  for (const code of ['ABCDEFGH', 'abcdefghjkmnpqrstvwx']) {
    const twice = refuse(redeem(done, { code, location: 'a2', now: T0 + 9 }), 'already_redeemed');
    assert.deepEqual([twice.at, twice.location], [T0 + 5, 'a1']);
    refuse(check(done, { code }), 'already_redeemed');
  }
  assert.equal(done.history.filter(h => h.action === 'coupon_redeemed').length, 1);
  // A cancelled coupon is refused as cancelled.
  const cancelled = ok(L.cancelCoupon(s, { couponId: 'c1', reason: 'No', actor: 'coord', now: T0 + 2 }));
  refuse(check(cancelled), 'cancelled');
  refuse(redeem(cancelled), 'cancelled');
}
// The path of a gift: a coupon paid by two donors, the result and its confirmation, what money
// comes back, and what the public may see.
{
  const PHOTO = 'data:image/jpeg;base64,AAAA';
  const trail = (s, ids, now = T0 + 10) => L.giftTrail(s, { donationIds: ids, now });
  let s = L.createState();
  s = ok(L.addDonation(s, { id: 'alex-1', item: 'food', amount: GEL(40), donor: 'alex', actor: 'alex', now: T0 }));
  s = ok(L.addDonation(s, { id: 'bea-1', item: 'food', amount: GEL(50), donor: 'bea', actor: 'bea', now: T0 }));
  s = approved(s, { id: 'rs' });
  s = ok(issue(s, { requestId: 'rs', couponId: 'cs', code: 'SHAREDCODE2345678AB' }));
  // Two donors paid: each sees only the own share and the total of the item.
  const mineA = trail(s, ['alex-1']);
  assert.deepEqual(
    [mineA.amount, mineA.available, mineA.reserved, mineA.spent, mineA.confirmed],
    [GEL(40), 0, GEL(40), 0, 0],
  );
  assert.equal(mineA.uses.length, 1);
  assert.deepEqual(
    [mineA.uses[0].status, mineA.uses[0].share, mineA.uses[0].total, mineA.uses[0].verified],
    ['issued', GEL(40), GEL(70), false],
  );
  const mineB = trail(s, ['bea-1']);
  assert.deepEqual([mineB.reserved, mineB.available, mineB.uses[0].share], [GEL(30), GEL(20), GEL(30)]);
  assert.doesNotMatch(JSON.stringify(mineA), /bea|SHAREDCODE/, 'No other donor and no code');
  // A gift that paid for nothing has no uses.
  assert.deepEqual(trail(s, ['nothing']).uses, []);

  // Nothing can be added before the coupon is redeemed.
  refuse(L.addResult(s, { couponId: 'cs', note: 'Hi', actor: 'vol', now: T0 + 1 }), 'wrong_status');
  refuse(L.confirmResult(s, { couponId: 'cs', actor: 'coord', now: T0 + 1 }), 'wrong_status');
  s = ok(L.redeemCoupon(s, { code: 'SHAREDCODE2345678AB', partnerId: 'shop-a', location: 'a1', actor: 'clerk', now: T0 + 2 }));
  const spentA = trail(s, ['alex-1']);
  assert.deepEqual([spentA.reserved, spentA.spent, spentA.confirmed], [0, GEL(40), 0]);
  assert.equal(spentA.uses[0].status, 'redeemed');
  assert.equal(L.totals(s).owed, GEL(70));

  // The result: only the person who asked for the item adds it; a photo must be a small JPEG.
  refuse(L.addResult(s, { couponId: 'cs', note: 'Hi', actor: 'someone', now: T0 + 3 }), 'not_requester');
  refuse(L.addResult(s, { couponId: 'nope', note: 'Hi', actor: 'vol', now: T0 + 3 }), 'not_found');
  refuse(L.addResult(s, { couponId: 'cs', actor: 'vol', now: T0 + 3 }), 'empty_result');
  refuse(L.addResult(s, { couponId: 'cs', note: '   ', actor: 'vol', now: T0 + 3 }), 'empty_result');
  refuse(L.addResult(s, { couponId: 'cs', note: 'x'.repeat(501), actor: 'vol', now: T0 + 3 }), 'invalid_reason');
  refuse(L.addResult(s, { couponId: 'cs', photo: 'https://example.com/a.jpg', actor: 'vol', now: T0 + 3 }), 'invalid_photo');
  refuse(L.addResult(s, { couponId: 'cs', photo: 'data:image/png;base64,AAAA', actor: 'vol', now: T0 + 3 }), 'invalid_photo');
  refuse(L.confirmResult(s, { couponId: 'cs', actor: 'coord', now: T0 + 3 }), 'no_result');
  s = ok(L.addResult(s, { couponId: 'cs', photo: PHOTO, note: 'Eating well', actor: 'vol', now: T0 + 4 }));
  // A later note keeps the photo; nothing is public or shown to donors before the confirmation.
  s = ok(L.addResult(s, { couponId: 'cs', note: 'Eating very well', actor: 'vol', now: T0 + 5 }));
  assert.equal(s.coupons[0].result.photo, PHOTO);
  assert.equal(s.coupons[0].result.note, 'Eating very well');
  // A photo alone keeps the note; an empty note clears it, and then a photo or note is needed.
  s = ok(L.addResult(s, { couponId: 'cs', photo: PHOTO, actor: 'vol', now: T0 + 5 }));
  assert.equal(s.coupons[0].result.note, 'Eating very well');
  const cleared = ok(L.addResult(s, { couponId: 'cs', note: '', actor: 'vol', now: T0 + 5 }));
  assert.equal(cleared.coupons[0].result.note, null);
  assert.equal(cleared.coupons[0].result.photo, PHOTO);
  assert.equal(trail(s, ['alex-1']).uses[0].result, null);
  assert.equal(trail(s, ['alex-1']).uses[0].verified, false);
  assert.deepEqual(L.receivedItems(s, 'luna'), [{ item: 'food', at: T0 + 2, verified: false, photo: null }]);

  // The person who asked cannot confirm; another person can, once.
  refuse(L.confirmResult(s, { couponId: 'cs', actor: 'vol', now: T0 + 6 }), 'own_result');
  assert.equal(s.coupons[0].verifiedAt, undefined);
  const before = JSON.stringify(s);
  s = ok(L.confirmResult(s, { couponId: 'cs', actor: 'coord', now: T0 + 7 }));
  refuse(L.confirmResult(s, { couponId: 'cs', actor: 'coord2', now: T0 + 8 }), 'already_verified');
  refuse(L.addResult(s, { couponId: 'cs', note: 'Changed', actor: 'vol', now: T0 + 9 }), 'already_verified');
  assert.notEqual(JSON.stringify(s), before);
  const doneA = trail(s, ['alex-1']);
  assert.deepEqual([doneA.spent, doneA.confirmed], [GEL(40), GEL(40)]);
  assert.equal(doneA.uses[0].verified, true);
  assert.deepEqual(doneA.uses[0].result, { note: 'Eating very well', photo: PHOTO });
  assert.equal(trail(s, ['bea-1']).confirmed, GEL(30));
  // After a settlement and a payment the coupon is still a verified, used one.
  const later = ok(L.createSettlement(s, { id: 'st1', partnerId: 'shop-a', from: 0, to: T0 + 100, actor: 'coord', now: T0 + 50 }));
  const paid = ok(L.markSettlementPaid(later, { settlementId: 'st1', actor: 'coord', now: T0 + 60 }));
  assert.deepEqual(
    [trail(paid, ['alex-1']).uses[0].status, trail(paid, ['alex-1']).uses[0].verified, L.totals(paid).owed],
    ['redeemed', true, 0],
  );

  // What the public gets: item, day, whether confirmed, and the photo only after confirmation.
  const shown = L.receivedItems(s, 'luna');
  assert.deepEqual(shown, [{ item: 'food', at: T0 + 2, verified: true, photo: PHOTO }]);
  assert.deepEqual(Object.keys(shown[0]).sort(), ['at', 'item', 'photo', 'verified']);
  assert.deepEqual(L.receivedItems(s, 'milo'), []);
  assert.doesNotMatch(
    JSON.stringify(shown),
    /SHAREDCODE|alex|bea|vol|coord|clerk|shop-a|7000|Eating/,
    'No code, name, partner, price or note',
  );

  // Undoing the redemption takes the result and the confirmation with it.
  const undone = ok(L.undoRedemption(s, { couponId: 'cs', reason: 'Mistake', actor: 'coord', now: T0 + 20 }));
  assert.equal(undone.coupons[0].result, undefined);
  assert.equal(undone.coupons[0].verifiedAt, undefined);
  assert.deepEqual(L.receivedItems(undone, 'luna'), []);
  assert.deepEqual([trail(undone, ['alex-1']).confirmed, trail(undone, ['alex-1']).reserved], [0, GEL(40)]);
}
// A coupon that is cancelled or has expired gives the money back: the donor sees it available.
{
  let s = donate(L.createState(), { item: 'food', amount: GEL(70), donor: 'alex' });
  const id = s.donations[0].id;
  s = approved(s, { id: 'r1' });
  s = ok(issue(s, { requestId: 'r1', couponId: 'c1', code: 'BACKCODE12345678ABC' }));
  const live = L.giftTrail(s, { donationIds: [id], now: T0 + 1 });
  assert.deepEqual([live.available, live.reserved], [0, GEL(70)]);
  // Past its date the money is shown as available even before the expiry is saved.
  const late = L.giftTrail(s, { donationIds: [id], now: T0 + 30 * DAY });
  assert.deepEqual([late.available, late.reserved, late.spent, late.uses[0].status], [GEL(70), 0, 0, 'expired']);
  const expired = ok(L.expireCoupons(s, { actor: 'system', now: T0 + 30 * DAY }));
  const gone = L.giftTrail(expired, { donationIds: [id], now: T0 + 30 * DAY });
  assert.deepEqual([gone.available, gone.reserved, gone.uses[0].status, gone.uses[0].share], [GEL(70), 0, 'expired', GEL(70)]);
  const cancelled = ok(L.cancelCoupon(s, { couponId: 'c1', reason: 'No', actor: 'coord', now: T0 + 2 }));
  const back = L.giftTrail(cancelled, { donationIds: [id], now: T0 + 3 });
  assert.deepEqual([back.available, back.reserved, back.uses[0].status], [GEL(70), 0, 'cancelled']);
  assert.deepEqual(L.receivedItems(cancelled, 'luna'), [], 'Nothing was received');
  // The money can pay for the request again.
  const again = ok(issue(cancelled, { requestId: 'r1', couponId: 'c2', code: 'AGAINCODE2345678ABC' }));
  assert.equal(L.giftTrail(again, { donationIds: [id], now: T0 + 3 }).uses.length, 2);
}
// An expense also appears on the path of the gift, without a receipt or a payee.
{
  let s = donate(L.createState(), { dog: 'luna', amount: GEL(50), donor: 'alex' });
  const id = s.donations[0].id;
  s = approved(s, { id: 'r1', item: 'exam' });
  s = ok(L.reserveExpense(s, { id: 'e1', requestId: 'r1', max: GEL(40), payee: 'Secret Vet', actor: 'coord', now: T0 + 1 }));
  let t = L.giftTrail(s, { donationIds: [id], now: T0 + 2 });
  assert.deepEqual([t.reserved, t.available, t.uses[0].kind, t.uses[0].status], [GEL(40), GEL(10), 'expense', 'reserved']);
  s = ok(L.recordExpense(s, { expenseId: 'e1', actual: GEL(30), receipt: 'R-1', actor: 'coord', now: T0 + 3 }));
  t = L.giftTrail(s, { donationIds: [id], now: T0 + 4 });
  assert.deepEqual([t.spent, t.reserved, t.available, t.confirmed, t.uses[0].status, t.uses[0].share], [GEL(30), 0, GEL(20), 0, 'recorded', GEL(30)]);
  assert.doesNotMatch(JSON.stringify(t), /Secret Vet|R-1/);
  assert.deepEqual(L.receivedItems(s, 'luna'), [{ item: 'exam', at: T0 + 3, verified: false, photo: null, recorded: true }]);
}
// The totals match the ledger.
{
  let s = L.createState();
  s = ok(L.addDonation(s, { id: 'g', amount: GEL(100), actor: 'system', now: T0 }));
  s = ok(L.addDonation(s, { id: 'f', item: 'food', amount: GEL(70), actor: 'system', now: T0 }));
  s = ok(L.addDonation(s, { id: 'l', dog: 'luna', amount: GEL(25), actor: 'system', now: T0 }));
  s = ok(L.moveToBudget(s, { amount: GEL(30), actor: 'coord', now: T0 }));
  s = approved(s, { id: 'r1' });
  s = approved(s, { id: 'r2', item: 'leash' });
  s = ok(issue(s, { requestId: 'r1', couponId: 'c1', code: 'TOTALS1CODE2345678A' }));
  s = ok(issue(s, { requestId: 'r2', couponId: 'c2', code: 'TOTALS2CODE2345678A', price: GEL(20) }));
  s = ok(L.redeemCoupon(s, { code: 'TOTALS1CODE2345678A', partnerId: 'shop-a', location: 'a1', actor: 'clerk', now: T0 + 1 }));
  const t = L.totals(s);
  const b = L.balances(s);
  const sum = f => Object.values(b.groups).reduce((x, g) => x + g[f], 0);
  assert.equal(t.received, sum('received'));
  assert.equal(t.reserved, sum('reserved') + b.budget.reserved);
  // Money moved into the budget is not spent; in the groups it counts as spent, and as received in the budget.
  assert.equal(t.spent, sum('spent') - b.budget.received + b.budget.spent);
  assert.equal(t.received, t.available + t.reserved + t.spent);
  assert.equal(t.owed, Object.values(L.settlementSummary(s)).reduce((x, p) => x + p.owed, 0));
  assert.deepEqual([t.received, t.reserved, t.spent, t.owed], [GEL(195), GEL(20), GEL(70), GEL(70)]);
  // Paying the partner clears what is owed; spent stays the same.
  s = ok(L.createSettlement(s, { id: 'st', partnerId: 'shop-a', from: 0, to: T0 + 100, actor: 'coord', now: T0 + 5 }));
  s = ok(L.markSettlementPaid(s, { settlementId: 'st', actor: 'coord', now: T0 + 6 }));
  assert.deepEqual([L.totals(s).spent, L.totals(s).owed], [GEL(70), 0]);
}
console.log('Ledger tests passed: coupons, budget, redemption, settlements, expenses and invariants.');
