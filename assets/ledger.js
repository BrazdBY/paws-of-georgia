// Money and coupon rules. No DOM, storage, translated text, clock or random codes: the caller
// passes `now` (milliseconds) and every id and code. All amounts are integers in tetri
// (1 GEL = 100 tetri). Every operation takes a state and returns either
// { ok: true, state, ... } with a new state, or { ok: false, reason, ... } with a reason code.
// The state given is never changed. Synthetic data only.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PawsLedger = factory();
})(typeof globalThis === 'undefined' ? this : globalThis, function () {
  const COUPON_DAYS = 30;
  // "One day of food": 3.50 GEL, one twentieth of a 70 GEL bag.
  const DAYS_PER_BAG = 20;
  const DAY_OF_FOOD = 350;
  // The largest amount a donor can give in one gift, in whole US dollars.
  const MAX_GIFT_USD = 10000;
  const DAY = 24 * 60 * 60 * 1000;

  const clone = value => JSON.parse(JSON.stringify(value));
  const isAmount = n => Number.isSafeInteger(n) && n > 0;
  const isId = s => typeof s === 'string' && s !== '';
  const isTime = n => Number.isSafeInteger(n) && n >= 0;
  const fail = (reason, extra) => ({ ok: false, reason, ...extra });

  function createState() {
    return {
      donations: [],
      requests: [],
      coupons: [],
      expenses: [],
      settlements: [],
      history: [],
    };
  }

  // A donation: amount received; `moved` (general money moved into the site budget);
  // reserved/spent for direct use; and the same three for the budget slice of general money.
  const general = d => d.dog === null && d.item === null;
  const free = d => d.amount - d.moved - d.reserved - d.spent;
  const budgetFree = d => d.moved - d.bReserved - d.bSpent;

  // Run `body` on a copy. `body` returns a failure object, or an object with extra result
  // fields and `entry` (the history entry for the operation).
  function operate(state, actor, now, body) {
    if (!isId(actor)) return fail('invalid_actor');
    if (!isTime(now)) return fail('invalid_time');
    const draft = clone(state);
    const out = body(draft);
    if (out.ok === false) return out;
    const { entry, ...rest } = out;
    if (!entry) return { ok: true, state, ...rest };
    draft.history.push({
      seq: draft.history.length + 1,
      actor,
      action: entry.action,
      at: now,
      amount: entry.amount ?? 0,
      ref: entry.ref ?? null,
      ...(entry.detail ? { detail: entry.detail } : {}),
    });
    return { ok: true, state: draft, ...rest };
  }

  const exists = (list, id) => list.some(x => x.id === id);

  const isUsd = n => n === null || (Number.isSafeInteger(n) && n >= 0);
  const isRate = n => n === null || (typeof n === 'number' && Number.isFinite(n) && n > 0);

  // `amount` is in tetri. `usd` (whole dollars) and `rate` (lari per dollar) record what the
  // donor was shown and the rate used for it. `example` marks made-up donations.
  function addDonation(
    state,
    {
      id,
      dog = null,
      item = null,
      amount,
      donor = null,
      usd = null,
      rate = null,
      example = false,
      part = null,
      actor,
      now,
    },
  ) {
    return operate(state, actor, now, s => {
      if (!isId(id) || exists(s.donations, id)) return fail('invalid_id');
      if (!isAmount(amount)) return fail('invalid_amount');
      if ((dog !== null && !isId(dog)) || (item !== null && !isId(item))) return fail('invalid_purpose');
      if (!isUsd(usd)) return fail('invalid_usd');
      if (!isRate(rate)) return fail('invalid_rate');
      // `part: 'day'` marks a day of food, which adds up with others towards a bag.
      if (part !== null && (part !== 'day' || item !== 'food')) return fail('invalid_purpose');
      s.donations.push({
        id,
        dog,
        item,
        amount,
        donor,
        usd,
        rate,
        example: example === true,
        ...(part ? { part } : {}),
        moved: 0,
        reserved: 0,
        spent: 0,
        bReserved: 0,
        bSpent: 0,
      });
      return { entry: { action: 'donation_added', amount, ref: id } };
    });
  }

  // Reads the amount a donor typed, in whole US dollars. Returns { ok: true, usd } or
  // { ok: false, reason }: empty, not_a_number, not_positive, too_large or not_whole.
  function parseUsd(text) {
    const s = typeof text === 'string' ? text.trim() : '';
    if (s === '') return fail('empty');
    if (!/^[+-]?\d+(\.\d+)?$/.test(s)) return fail('not_a_number');
    const n = Number(s);
    if (n <= 0) return fail('not_positive');
    if (n > MAX_GIFT_USD) return fail('too_large');
    if (!Number.isInteger(n)) return fail('not_whole');
    return { ok: true, usd: n };
  }

  // The tetri that a whole-dollar amount is worth at `rate` lari per dollar.
  const tetriFromUsd = (usd, rate) => Math.round(usd * rate * 100);

  // Tetri given as days of food for one dog (dog = its id) or for the shared need (dog = null).
  function foodFunded(state, dog = null) {
    return state.donations
      .filter(d => d.part === 'day' && d.item === 'food' && d.dog === dog)
      .reduce((t, d) => t + d.amount, 0);
  }

  // Splits a donation that is larger than what is still needed. The surplus of a dog's need
  // stays with that dog; the surplus of a shared need goes to the general fund. Pure helper.
  function splitDonation({ dog = null, item = null, amount }, needed) {
    const whole = [{ dog, item, amount }];
    if (!isAmount(amount) || !Number.isSafeInteger(needed) || needed < 0 || amount <= needed) return whole;
    let surplus;
    if (dog !== null && item !== null) surplus = { dog, item: null, amount: amount - needed };
    else if (dog === null && item !== null) surplus = { dog: null, item: null, amount: amount - needed };
    else return whole;
    return needed === 0 ? [surplus] : [{ dog, item, amount: needed }, surplus];
  }

  // Moves free general money into the site budget (never more than the free general money).
  function moveToBudget(state, { amount, actor, now }) {
    return operate(state, actor, now, s => {
      if (!isAmount(amount)) return fail('invalid_amount');
      let left = amount;
      const pool = s.donations.filter(general);
      if (pool.reduce((t, d) => t + free(d), 0) < amount) return fail('insufficient_funds');
      for (const d of pool) {
        const part = Math.min(left, free(d));
        d.moved += part;
        left -= part;
      }
      return { entry: { action: 'budget_funded', amount } };
    });
  }

  // Which donations pay for (dog, item), in order: this dog and item; the shared need for the
  // item; this dog without an item; the site budget. Returns allocations or null.
  function plan(s, dog, item, amount) {
    const tiers = [
      s.donations.filter(d => d.dog === dog && d.item === item),
      s.donations.filter(d => d.dog === null && d.item === item),
      s.donations.filter(d => d.dog === dog && d.item === null),
    ];
    const out = [];
    let left = amount;
    for (const tier of tiers)
      for (const d of tier) {
        const part = Math.min(left, free(d));
        if (part > 0) out.push({ donationId: d.id, pool: 'direct', amount: part });
        left -= Math.max(part, 0);
      }
    for (const d of s.donations.filter(general)) {
      const part = Math.min(left, budgetFree(d));
      if (part > 0) out.push({ donationId: d.id, pool: 'budget', amount: part });
      left -= Math.max(part, 0);
    }
    return left === 0 ? out : null;
  }

  const donationOf = (s, id) => s.donations.find(d => d.id === id);
  function reserve(s, allocations) {
    for (const a of allocations) {
      const d = donationOf(s, a.donationId);
      d[a.pool === 'budget' ? 'bReserved' : 'reserved'] += a.amount;
    }
  }
  function release(s, allocations) {
    for (const a of allocations) {
      const d = donationOf(s, a.donationId);
      d[a.pool === 'budget' ? 'bReserved' : 'reserved'] -= a.amount;
    }
  }
  function spend(s, allocations) {
    for (const a of allocations) {
      const d = donationOf(s, a.donationId);
      d[a.pool === 'budget' ? 'bReserved' : 'reserved'] -= a.amount;
      d[a.pool === 'budget' ? 'bSpent' : 'spent'] += a.amount;
    }
  }

  // Reverses `spend`: a redemption undone puts the money back into the reserve.
  function unspend(s, allocations) {
    for (const a of allocations) {
      const d = donationOf(s, a.donationId);
      d[a.pool === 'budget' ? 'bReserved' : 'reserved'] += a.amount;
      d[a.pool === 'budget' ? 'bSpent' : 'spent'] -= a.amount;
    }
  }

  function createRequest(state, { id, dog, item, requester, actor = requester, now }) {
    return operate(state, actor, now, s => {
      if (!isId(id) || exists(s.requests, id)) return fail('invalid_id');
      if (!isId(dog) || !isId(item) || !isId(requester)) return fail('invalid_purpose');
      s.requests.push({
        id,
        dog,
        item,
        requester,
        approver: null,
        status: 'pending',
        payment: null,
        createdAt: now,
      });
      return { entry: { action: 'request_created', ref: id } };
    });
  }

  const requestOf = (s, id) => s.requests.find(r => r.id === id);

  function approveRequest(state, { requestId, actor, now }) {
    return operate(state, actor, now, s => {
      const r = requestOf(s, requestId);
      if (!r) return fail('not_found');
      if (r.requester === actor) return fail('own_request');
      if (r.status !== 'pending') return fail('wrong_status', { status: r.status });
      r.status = 'approved';
      r.approver = actor;
      return { entry: { action: 'request_approved', ref: r.id } };
    });
  }

  function rejectRequest(state, { requestId, actor, now }) {
    return operate(state, actor, now, s => {
      const r = requestOf(s, requestId);
      if (!r) return fail('not_found');
      if (r.status !== 'pending') return fail('wrong_status', { status: r.status });
      r.status = 'rejected';
      return { entry: { action: 'request_rejected', ref: r.id } };
    });
  }

  // Reserves the whole price at once, or fails and changes nothing.
  function issueCoupon(state, { couponId, code, requestId, partnerId, price, actor, now }) {
    return operate(state, actor, now, s => {
      if (!isId(couponId) || exists(s.coupons, couponId)) return fail('invalid_id');
      if (!isId(code) || s.coupons.some(c => c.code === code)) return fail('invalid_code');
      if (!isId(partnerId)) return fail('invalid_partner');
      if (!isAmount(price)) return fail('invalid_amount');
      const r = requestOf(s, requestId);
      if (!r) return fail('not_found');
      if (r.payment !== null) return fail('request_in_use', { payment: r.payment });
      if (r.status !== 'approved') return fail('wrong_status', { status: r.status });
      const allocations = plan(s, r.dog, r.item, price);
      if (!allocations) return fail('insufficient_funds');
      reserve(s, allocations);
      r.status = 'issued';
      r.payment = 'coupon';
      s.coupons.push({
        id: couponId,
        code,
        requestId,
        dog: r.dog,
        item: r.item,
        units: 1,
        partnerId,
        price,
        status: 'issued',
        issuedAt: now,
        expiresAt: now + COUPON_DAYS * DAY,
        allocations,
        redeemedAt: null,
        redeemedLocation: null,
        settlementId: null,
      });
      return { couponId, entry: { action: 'coupon_issued', amount: price, ref: couponId } };
    });
  }

  const couponOf = (s, id) => s.coupons.find(c => c.id === id);

  // Gives back the money of an unredeemed coupon to the donations it came from, and the
  // request to `approved`, so that it can be paid again.
  function closeCoupon(s, c, status) {
    release(s, c.allocations);
    c.status = status;
    const r = requestOf(s, c.requestId);
    r.status = 'approved';
    r.payment = null;
  }

  function cancelCoupon(state, { couponId, actor, now }) {
    return operate(state, actor, now, s => {
      const c = couponOf(s, couponId);
      if (!c) return fail('not_found');
      if (c.status !== 'issued') return fail('wrong_status', { status: c.status });
      closeCoupon(s, c, 'cancelled');
      return { entry: { action: 'coupon_cancelled', amount: c.price, ref: c.id } };
    });
  }

  // Marks every issued coupon past its date as expired and returns the money.
  function expireCoupons(state, { actor, now }) {
    return operate(state, actor, now, s => {
      let total = 0;
      const ids = [];
      for (const c of s.coupons)
        if (c.status === 'issued' && now >= c.expiresAt) {
          closeCoupon(s, c, 'expired');
          total += c.price;
          ids.push(c.id);
        }
      // Nothing expired: no change and no history entry.
      if (!ids.length) return { expired: ids, entry: null };
      return { expired: ids, entry: { action: 'coupons_expired', amount: total, detail: { ids } } };
    });
  }

  // A refusal has its own reason. A refusal changes nothing.
  function redeemCoupon(state, { code, partnerId, location, actor, now }) {
    return operate(state, actor, now, s => {
      if (!isId(location)) return fail('invalid_location');
      if (!isId(partnerId)) return fail('invalid_partner');
      const c = s.coupons.find(x => x.code === code);
      if (!c) return fail('not_found');
      if (c.partnerId !== partnerId) return fail('another_partner');
      if (c.status === 'cancelled') return fail('cancelled');
      if (c.status === 'redeemed' || c.status === 'paid')
        return fail('already_redeemed', { at: c.redeemedAt, location: c.redeemedLocation });
      if (c.status === 'expired' || now >= c.expiresAt) return fail('expired');
      // The money is spent at redemption; the project then owes it to the partner.
      spend(s, c.allocations);
      c.status = 'redeemed';
      c.redeemedAt = now;
      c.redeemedLocation = location;
      c.redeemedBy = actor;
      return { couponId: c.id, entry: { action: 'coupon_redeemed', amount: c.price, ref: c.id } };
    });
  }

  // The coordinator can undo a mistaken redemption until the coupon is in a settlement.
  function undoRedemption(state, { couponId, actor, now }) {
    return operate(state, actor, now, s => {
      const c = couponOf(s, couponId);
      if (!c) return fail('not_found');
      if (c.settlementId !== null) return fail('in_settlement');
      if (c.status !== 'redeemed') return fail('wrong_status', { status: c.status });
      unspend(s, c.allocations);
      c.status = 'issued';
      c.redeemedAt = null;
      c.redeemedLocation = null;
      delete c.redeemedBy;
      return { entry: { action: 'redemption_undone', amount: c.price, ref: c.id } };
    });
  }

  // A settlement lists the redeemed coupons of one partner redeemed in [from, to).
  function createSettlement(state, { id, partnerId, from, to, actor, now }) {
    return operate(state, actor, now, s => {
      if (!isId(id) || exists(s.settlements, id)) return fail('invalid_id');
      if (!isId(partnerId)) return fail('invalid_partner');
      if (!isTime(from) || !isTime(to) || to <= from) return fail('invalid_time');
      const coupons = s.coupons.filter(
        c =>
          c.status === 'redeemed' &&
          c.settlementId === null &&
          c.partnerId === partnerId &&
          c.redeemedAt >= from &&
          c.redeemedAt < to,
      );
      if (!coupons.length) return fail('nothing_to_settle');
      const total = coupons.reduce((t, c) => t + c.price, 0);
      for (const c of coupons) c.settlementId = id;
      s.settlements.push({
        id,
        partnerId,
        from,
        to,
        couponIds: coupons.map(c => c.id),
        total,
        status: 'open',
        paidAt: null,
      });
      return { settlementId: id, total, entry: { action: 'settlement_created', amount: total, ref: id } };
    });
  }

  function markSettlementPaid(state, { settlementId, actor, now }) {
    return operate(state, actor, now, s => {
      const st = s.settlements.find(x => x.id === settlementId);
      if (!st) return fail('not_found');
      if (st.status === 'paid') return fail('already_paid', { at: st.paidAt });
      for (const id of st.couponIds) {
        // Only records that the debt to the partner is paid; donation balances do not change.
        couponOf(s, id).status = 'paid';
      }
      st.status = 'paid';
      st.paidAt = now;
      return { entry: { action: 'settlement_paid', amount: st.total, ref: st.id } };
    });
  }

  // Expense recorded by the coordinator: first a maximum is reserved, then the actual amount.
  function reserveExpense(state, { id, requestId, max, payee = null, actor, now }) {
    return operate(state, actor, now, s => {
      if (!isId(id) || exists(s.expenses, id)) return fail('invalid_id');
      if (!isAmount(max)) return fail('invalid_amount');
      const r = requestOf(s, requestId);
      if (!r) return fail('not_found');
      if (r.payment !== null) return fail('request_in_use', { payment: r.payment });
      if (r.status !== 'approved') return fail('wrong_status', { status: r.status });
      const allocations = plan(s, r.dog, r.item, max);
      if (!allocations) return fail('insufficient_funds');
      reserve(s, allocations);
      r.status = 'issued';
      r.payment = 'expense';
      s.expenses.push({
        id,
        requestId,
        payee,
        max,
        actual: null,
        status: 'reserved',
        allocations,
        spentAllocations: [],
        recordedAt: null,
      });
      return { expenseId: id, entry: { action: 'expense_reserved', amount: max, ref: id } };
    });
  }

  function recordExpense(state, { expenseId, actual, actor, now }) {
    return operate(state, actor, now, s => {
      const e = s.expenses.find(x => x.id === expenseId);
      if (!e) return fail('not_found');
      if (e.status !== 'reserved') return fail('wrong_status', { status: e.status });
      if (!Number.isSafeInteger(actual) || actual < 0) return fail('invalid_amount');
      if (actual > e.max) return fail('exceeds_reserve', { max: e.max });
      // Spend in the order of the reserve; the unspent part returns to where it came from.
      let left = actual;
      const used = [];
      const back = [];
      for (const a of e.allocations) {
        const part = Math.min(left, a.amount);
        left -= part;
        if (part > 0) used.push({ ...a, amount: part });
        if (a.amount > part) back.push({ ...a, amount: a.amount - part });
      }
      spend(s, used);
      release(s, back);
      e.spentAllocations = used;
      e.actual = actual;
      e.status = 'recorded';
      e.recordedAt = now;
      return { entry: { action: 'expense_recorded', amount: actual, ref: e.id } };
    });
  }

  // Cancels an expense that was reserved but not recorded; the request can be paid again.
  function cancelExpense(state, { expenseId, actor, now }) {
    return operate(state, actor, now, s => {
      const e = s.expenses.find(x => x.id === expenseId);
      if (!e) return fail('not_found');
      if (e.status !== 'reserved') return fail('wrong_status', { status: e.status });
      release(s, e.allocations);
      e.status = 'cancelled';
      const r = requestOf(s, e.requestId);
      r.status = 'approved';
      r.payment = null;
      return { entry: { action: 'expense_cancelled', amount: e.max, ref: e.id } };
    });
  }

  const key = d => (d.dog ?? '*') + '/' + (d.item ?? '*');

  // received = available + reserved + spent for every purpose and for the budget. For the
  // general fund, money moved into the budget counts as `spent` there and as `received` in
  // the budget.
  function balances(state) {
    const groups = {};
    const budget = { received: 0, reserved: 0, spent: 0, available: 0 };
    for (const d of state.donations) {
      const g = (groups[key(d)] ??= { received: 0, reserved: 0, spent: 0, available: 0 });
      g.received += d.amount;
      g.reserved += d.reserved;
      g.spent += general(d) ? d.moved : d.spent;
      g.available += d.amount - d.reserved - (general(d) ? d.moved : d.spent);
      budget.received += d.moved;
      budget.reserved += d.bReserved;
      budget.spent += d.bSpent;
      budget.available += budgetFree(d);
    }
    // Owed: redeemed and not yet paid. Paid: settled with the partner.
    const partners = {};
    for (const c of state.coupons) {
      if (c.status !== 'redeemed' && c.status !== 'paid') continue;
      const p = (partners[c.partnerId] ??= { owed: 0, paid: 0 });
      p[c.status === 'paid' ? 'paid' : 'owed'] += c.price;
    }
    return { groups, budget, partners };
  }

  // Returns a list of broken rules (empty when the state is sound).
  function checkInvariants(state) {
    const problems = [];
    for (const d of state.donations) {
      for (const f of ['amount', 'moved', 'reserved', 'spent', 'bReserved', 'bSpent'])
        if (!Number.isSafeInteger(d[f]) || d[f] < 0) problems.push(d.id + ': ' + f + ' is not valid');
      if (free(d) < 0) problems.push(d.id + ': more used than received');
      if (budgetFree(d) < 0) problems.push(d.id + ': budget overspent');
      if (!general(d) && (d.moved || d.bReserved || d.bSpent)) problems.push(d.id + ': budget on purpose money');
    }
    const { groups, budget } = balances(state);
    for (const [k, g] of Object.entries(groups))
      if (g.available < 0 || g.received !== g.available + g.reserved + g.spent)
        problems.push(k + ': balance broken');
    if (budget.available < 0 || budget.received !== budget.available + budget.reserved + budget.spent)
      problems.push('budget: balance broken');
    return problems;
  }

  // True when saved data has the shape of a ledger and keeps every rule. Used before saved data
  // is trusted, so that a damaged ledger is replaced instead of breaking the site.
  function isSound(state) {
    try {
      if (!state || typeof state !== 'object' || Array.isArray(state)) return false;
      const lists = Object.keys(createState());
      if (!lists.every(k => Array.isArray(state[k]))) return false;
      const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x);
      if (!lists.every(k => state[k].every(plain))) return false;
      const ids = new Set();
      for (const d of state.donations) {
        if (!isId(d.id) || ids.has(d.id)) return false;
        ids.add(d.id);
        if (!(d.dog === null || isId(d.dog)) || !(d.item === null || isId(d.item))) return false;
        for (const f of ['moved', 'reserved', 'spent', 'bReserved', 'bSpent'])
          if (!Number.isSafeInteger(d[f]) || d[f] < 0) return false;
        if (!isAmount(d.amount) || !isUsd(d.usd ?? null) || !isRate(d.rate ?? null)) return false;
      }
      return checkInvariants(state).length === 0;
    } catch {
      return false;
    }
  }

  return {
    COUPON_DAYS,
    DAYS_PER_BAG,
    DAY_OF_FOOD,
    MAX_GIFT_USD,
    parseUsd,
    tetriFromUsd,
    foodFunded,
    createState,
    isSound,
    addDonation,
    splitDonation,
    moveToBudget,
    createRequest,
    approveRequest,
    rejectRequest,
    issueCoupon,
    cancelCoupon,
    expireCoupons,
    redeemCoupon,
    undoRedemption,
    createSettlement,
    markSettlementPaid,
    reserveExpense,
    recordExpense,
    cancelExpense,
    balances,
    checkInvariants,
  };
});
