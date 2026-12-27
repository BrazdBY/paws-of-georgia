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
  const back = ok(L.cancelCoupon(s, { couponId: 'c1', actor: 'coord', now: T0 + 1 }));
  assert.equal(back.coupons[0].status, 'cancelled');
  assert.equal(back.donations.reduce((t, d) => t + d.reserved + d.bReserved, 0), 0);
  assert.notEqual(JSON.stringify(back.donations), empty);
  assert.equal(back.donations.find(d => d.id === 'exact').reserved, 0);
  assert.equal(back.requests[0].status, 'approved');
  refuse(L.cancelCoupon(back, { couponId: 'c1', actor: 'coord', now: T0 }), 'wrong_status');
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
  const rejected = ok(L.rejectRequest(s, { requestId: 'r1', actor: 'bob', now: T0 }));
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
  const cancelled = ok(L.cancelCoupon(s, { couponId: 'c1', actor: 'coord', now: T0 }));
  refuse(redeem({}, cancelled), 'cancelled');
  refuse(L.cancelCoupon(done, { couponId: 'c1', actor: 'coord', now: T0 }), 'wrong_status');
  refuse(L.cancelCoupon(done, { couponId: 'x', actor: 'coord', now: T0 }), 'not_found');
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
  const undone = ok(L.undoRedemption(s, { couponId: 'c2', actor: 'coord', now: T0 + 6000 }));
  assert.equal(undone.coupons[1].status, 'issued');
  assert.equal(undone.coupons[1].redeemedAt, null);
  refuse(L.undoRedemption(undone, { couponId: 'c2', actor: 'coord', now: T0 }), 'wrong_status');
  const st = (o = {}) =>
    L.createSettlement(s, { id: 'st1', partnerId: 'shop-a', from: T0, to: T0 + 10000, actor: 'coord', now: T0 + 9000, ...o });
  refuse(st({ partnerId: 'shop-c' }), 'nothing_to_settle');
  refuse(st({ to: T0 + 2000 - 1500 }), 'nothing_to_settle');
  refuse(st({ to: T0 }), 'invalid_time');
  const settled = ok(st());
  assert.deepEqual(settled.settlements[0].couponIds, ['c1', 'c2']);
  assert.equal(settled.settlements[0].total, GEL(40));
  refuse(L.undoRedemption(settled, { couponId: 'c1', actor: 'coord', now: T0 }), 'in_settlement');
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
  refuse(L.cancelCoupon(paid, { couponId: 'c1', actor: 'coord', now: T0 }), 'wrong_status');
  refuse(L.redeemCoupon(paid, { code: 'S1', partnerId: 'shop-a', location: 'l', actor: 'a', now: T0 }), 'already_redeemed');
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
  const undone = ok(L.undoRedemption(s, { couponId: 'c1', actor: 'coord', now: T0 + 2 }));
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
  refuse(L.recordExpense(s, { expenseId: 'e1', actual: GEL(200) + 1, actor: 'coord', now: T0 }), 'exceeds_reserve');
  const recorded = ok(L.recordExpense(s, { expenseId: 'e1', actual: GEL(150), actor: 'coord', now: T0 + 1 }));
  assert.equal(balance(recorded, 'luna/vet').spent, GEL(150));
  assert.equal(balance(recorded, 'luna/vet').reserved, 0);
  assert.equal(balance(recorded, 'luna/vet').available, GEL(150));
  refuse(L.recordExpense(recorded, { expenseId: 'e1', actual: 1, actor: 'coord', now: T0 }), 'wrong_status');
  const cancelled = ok(L.cancelExpense(s, { expenseId: 'e1', actor: 'coord', now: T0 }));
  assert.equal(balance(cancelled, 'luna/vet').available, GEL(300));
  ok(issue(cancelled, { requestId: 'r1', price: GEL(10) }));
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
  m = ok(L.recordExpense(m, { expenseId: 'e1', actual: GEL(60), actor: 'coord', now: T0 }));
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
        r = L.undoRedemption(s, { couponId: pickOf(s.coupons).id, actor: 'coord', now });
        break;
      case 8:
        r = L.expireCoupons(s, { actor: 'system', now });
        break;
      case 9:
        r = rnd(2)
          ? L.cancelCoupon(s, { couponId: pickOf(s.coupons).id, actor: 'coord', now })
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
        r = L.recordExpense(s, { expenseId: pickOf(s.expenses).id, actual: rnd(amount + 1), actor: 'coord', now });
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
console.log('Ledger tests passed: coupons, budget, redemption, settlements, expenses and invariants.');
