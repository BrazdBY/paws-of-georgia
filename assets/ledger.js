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

  // A written reason: not empty, at most MAX_REASON characters. Returns the trimmed text or null.
  const MAX_REASON = 500;
  function cleanReason(text) {
    const t = typeof text === 'string' ? text.trim() : '';
    return t !== '' && t.length <= MAX_REASON ? t : null;
  }

  // `partnerId` and `price` (tetri) say which partner provides the item and at what price; the
  // coupon is issued for exactly these. `reason` is why the volunteer needs the item.
  function createRequest(
    state,
    { id, dog, item, requester, partnerId = null, price = null, reason = null, actor = requester, now },
  ) {
    return operate(state, actor, now, s => {
      if (!isId(id) || exists(s.requests, id)) return fail('invalid_id');
      if (!isId(dog) || !isId(item) || !isId(requester)) return fail('invalid_purpose');
      if (partnerId !== null && !isId(partnerId)) return fail('invalid_partner');
      if (price !== null && !isAmount(price)) return fail('invalid_amount');
      const why = reason === null ? null : cleanReason(reason);
      if (reason !== null && why === null) return fail('invalid_reason');
      s.requests.push({
        id,
        dog,
        item,
        requester,
        partnerId,
        price,
        reason: why,
        refusal: null,
        approver: null,
        status: 'pending',
        payment: null,
        createdAt: now,
      });
      return { entry: { action: 'request_created', ref: id } };
    });
  }

  // Coupon codes. The full code is random and carries no name or amount; the short form is
  // its first characters, written in groups, and is what a person types. No character looks
  // like another (no 0 O 1 I L U); letter case, spaces and dashes are ignored when reading.
  const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
  const CODE_LENGTH = 20;
  const SHORT_LENGTH = 8;
  const normalizeCode = text =>
    (typeof text === 'string' ? text : '').toUpperCase().replace(/[\s-]+/g, '');
  const shortOf = code => normalizeCode(code).slice(0, SHORT_LENGTH);
  const sameShort = (a, b) => shortOf(a) === shortOf(b);
  // The short form as shown: "ABCD-EFGH".
  const formatShort = code => shortOf(code).replace(/(.{4})(?=.)/g, '$1-');
  // Makes a code from random bytes given by the caller (crypto.getRandomValues). A byte that
  // would make some characters likelier than others is skipped. Returns null when the bytes
  // are not enough: give more (64 are plenty).
  function codeFromBytes(bytes, length = CODE_LENGTH) {
    const limit = 256 - (256 % CODE_ALPHABET.length);
    let out = '';
    for (const b of bytes) {
      if (out.length === length) break;
      if (Number.isInteger(b) && b >= 0 && b < limit) out += CODE_ALPHABET[b % CODE_ALPHABET.length];
    }
    return out.length === length ? out : null;
  }
  // The coupon that a typed code (full or short) belongs to, or null.
  function findCoupon(state, text) {
    const t = normalizeCode(text);
    if (t.length < SHORT_LENGTH) return null;
    return (
      state.coupons.find(c => normalizeCode(c.code) === t) ||
      (t.length === SHORT_LENGTH ? state.coupons.find(c => shortOf(c.code) === t) : null) ||
      null
    );
  }

  // The money that can pay for (dog, item) now, in the order it is used: money given for this
  // dog and item; for the item; for the dog; the site budget.
  function fundsFor(state, dog, item) {
    const total = list => list.reduce((t, d) => t + free(d), 0);
    const ds = state.donations;
    const parts = [
      { purpose: 'dog_item', amount: total(ds.filter(d => d.dog === dog && d.item === item)) },
      { purpose: 'item', amount: total(ds.filter(d => d.dog === null && d.item === item)) },
      { purpose: 'dog', amount: total(ds.filter(d => d.dog === dog && d.item === null)) },
      { purpose: 'budget', amount: ds.reduce((t, d) => t + budgetFree(d), 0) },
    ].filter(p => p.amount > 0);
    return { total: parts.reduce((t, p) => t + p.amount, 0), parts };
  }

  // What the coordinator can still move: the free general fund and the free site budget.
  function fundSummary(state) {
    return {
      fund: state.donations.filter(general).reduce((t, d) => t + free(d), 0),
      budget: state.donations.reduce((t, d) => t + budgetFree(d), 0),
    };
  }

  // Reads an amount in lari typed by the coordinator ("12", "12.5", "12.50") as tetri.
  const MAX_GEL = 1000000;
  function parseGel(text) {
    const s = typeof text === 'string' ? text.trim() : '';
    if (s === '') return fail('empty');
    if (!/^[+-]?\d+(\.\d+)?$/.test(s)) return fail('not_a_number');
    const n = Number(s);
    if (n <= 0) return fail('not_positive');
    if (n > MAX_GEL) return fail('too_large');
    if (!/^[+-]?\d+(\.\d{1,2})?$/.test(s)) return fail('too_many_decimals');
    return { ok: true, tetri: Math.round(n * 100) };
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

  // A request is refused with a written reason, while it is pending or approved but not paid.
  function rejectRequest(state, { requestId, reason, actor, now }) {
    return operate(state, actor, now, s => {
      const why = cleanReason(reason);
      if (why === null) return fail('invalid_reason');
      const r = requestOf(s, requestId);
      if (!r) return fail('not_found');
      if (r.status !== 'pending' && !(r.status === 'approved' && r.payment === null))
        return fail('wrong_status', { status: r.status });
      r.status = 'rejected';
      r.refusal = why;
      return { entry: { action: 'request_rejected', ref: r.id } };
    });
  }

  // Reserves the whole price at once, or fails and changes nothing.
  function issueCoupon(state, { couponId, code, requestId, partnerId, price, actor, now }) {
    return operate(state, actor, now, s => {
      if (!isId(couponId) || exists(s.coupons, couponId)) return fail('invalid_id');
      if (!isId(code) || s.coupons.some(c => c.code === code || sameShort(c.code, code)))
        return fail('invalid_code');
      if (!isId(partnerId)) return fail('invalid_partner');
      if (!isAmount(price)) return fail('invalid_amount');
      const r = requestOf(s, requestId);
      if (!r) return fail('not_found');
      // A request that names its partner and price is paid exactly so.
      if (r.partnerId !== null && r.partnerId !== partnerId) return fail('invalid_partner');
      if (r.price !== null && r.price !== price) return fail('invalid_amount');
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

  // A coupon is cancelled with a written reason; the money goes back where it came from.
  function cancelCoupon(state, { couponId, reason, actor, now }) {
    return operate(state, actor, now, s => {
      const why = cleanReason(reason);
      if (why === null) return fail('invalid_reason');
      const c = couponOf(s, couponId);
      if (!c) return fail('not_found');
      if (c.status !== 'issued') return fail('wrong_status', { status: c.status });
      closeCoupon(s, c, 'cancelled');
      c.cancelReason = why;
      return {
        entry: { action: 'coupon_cancelled', amount: c.price, ref: c.id, detail: { reason: why } },
      };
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

  // The coupon that `text` (full or short code, any case, spaces and dashes allowed) belongs to.
  const couponForText = (s, text) =>
    (typeof text === 'string' ? s.coupons.find(x => x.code === text) : null) || findCoupon(s, text);

  // Why a coupon cannot be redeemed by `partnerId` at `now`, or null when it can. The reasons
  // are: not_found, another_partner, cancelled, already_redeemed (with `at` and `location`)
  // and expired (with `expiresAt`).
  function redeemRefusal(c, partnerId, now) {
    if (!c) return fail('not_found');
    if (c.partnerId !== partnerId) return fail('another_partner');
    if (c.status === 'cancelled') return fail('cancelled');
    if (c.status === 'redeemed' || c.status === 'paid')
      return fail('already_redeemed', { at: c.redeemedAt, location: c.redeemedLocation });
    if (c.status === 'expired' || now >= c.expiresAt) return fail('expired', { expiresAt: c.expiresAt });
    return null;
  }

  // Looks at a coupon for a partner and changes nothing (the state is not even copied).
  // Returns { ok: true, couponId, item, price, expiresAt } or a refusal.
  function checkCoupon(state, { code, partnerId, now }) {
    if (!isTime(now)) return fail('invalid_time');
    if (!isId(partnerId)) return fail('invalid_partner');
    const c = couponForText(state, code);
    const refusal = redeemRefusal(c, partnerId, now);
    if (refusal) return refusal;
    return { ok: true, couponId: c.id, item: c.item, price: c.price, expiresAt: c.expiresAt };
  }

  // `code` is what the partner typed. `locations`, when given, lists the places of the partner;
  // the coupon is redeemed at one of them. A refusal has its own reason and changes nothing, so
  // a coupon is redeemed once, however often or from wherever it is tried.
  function redeemCoupon(state, { code, partnerId, location, locations, actor, now }) {
    return operate(state, actor, now, s => {
      if (!isId(location) || (Array.isArray(locations) && !locations.includes(location)))
        return fail('invalid_location');
      if (!isId(partnerId)) return fail('invalid_partner');
      const c = couponForText(s, code);
      const refusal = redeemRefusal(c, partnerId, now);
      if (refusal) return refusal;
      // The money is spent at redemption; the project then owes it to the partner.
      spend(s, c.allocations);
      c.status = 'redeemed';
      c.redeemedAt = now;
      c.redeemedLocation = location;
      c.redeemedBy = actor;
      return { couponId: c.id, entry: { action: 'coupon_redeemed', amount: c.price, ref: c.id } };
    });
  }

  // The coordinator can undo a mistaken redemption, with a written reason, until the coupon is
  // in a settlement. The money is reserved for the coupon again.
  function undoRedemption(state, { couponId, reason, actor, now }) {
    return operate(state, actor, now, s => {
      const why = cleanReason(reason);
      if (why === null) return fail('invalid_reason');
      const c = couponOf(s, couponId);
      if (!c) return fail('not_found');
      if (c.settlementId !== null) return fail('in_settlement');
      if (c.status !== 'redeemed') return fail('wrong_status', { status: c.status });
      unspend(s, c.allocations);
      c.status = 'issued';
      c.redeemedAt = null;
      c.redeemedLocation = null;
      delete c.redeemedBy;
      // What was reported about the redemption goes with it.
      delete c.result;
      delete c.verifiedAt;
      delete c.verifiedBy;
      return {
        entry: { action: 'redemption_undone', amount: c.price, ref: c.id, detail: { reason: why } },
      };
    });
  }

  const isJpeg = p =>
    typeof p === 'string' && p.startsWith('data:image/jpeg;base64,') && p.length <= MAX_PHOTO;
  const wasRedeemed = c => c.status === 'redeemed' || c.status === 'paid';

  // After a redemption the person who asked for the item adds what they received: a photo
  // (a JPEG data URL, already made small by the caller), a note, or both. It can be replaced
  // until the coordinator has confirmed it; a photo or note that is not given (null) keeps the
  // one sent before.
  function addResult(state, { couponId, photo = null, note = null, actor, now }) {
    return operate(state, actor, now, s => {
      const c = couponOf(s, couponId);
      if (!c) return fail('not_found');
      const r = requestOf(s, c.requestId);
      if (!r || r.requester !== actor) return fail('not_requester');
      if (!wasRedeemed(c)) return fail('wrong_status', { status: c.status });
      if (c.verifiedAt) return fail('already_verified');
      if (photo !== null && !isJpeg(photo)) return fail('invalid_photo');
      const text = note === null ? null : cleanReason(note);
      if (note !== null && String(note).trim() !== '' && text === null) return fail('invalid_reason');
      // What is not given is kept; an empty note ('') clears the note.
      const keptPhoto = photo ?? c.result?.photo ?? null;
      const keptNote = note === null ? (c.result?.note ?? null) : text;
      if (keptPhoto === null && keptNote === null) return fail('empty_result');
      c.result = { photo: keptPhoto, note: keptNote, at: now, by: actor };
      return { entry: { action: 'result_added', ref: c.id } };
    });
  }

  // A coordinator confirms the result. The person who asked for the item cannot.
  function confirmResult(state, { couponId, actor, now }) {
    return operate(state, actor, now, s => {
      const c = couponOf(s, couponId);
      if (!c) return fail('not_found');
      const r = requestOf(s, c.requestId);
      if (r && r.requester === actor) return fail('own_result');
      if (!wasRedeemed(c)) return fail('wrong_status', { status: c.status });
      if (c.verifiedAt) return fail('already_verified');
      if (!c.result) return fail('no_result');
      c.verifiedAt = now;
      c.verifiedBy = actor;
      return { entry: { action: 'result_confirmed', ref: c.id } };
    });
  }

  // The redeemed coupons of `partnerId` that are in no settlement yet and were redeemed in
  // [from, to): `from` is included, `to` is not. `location` (a place id) limits them to one
  // place of the partner; null means every place. Changes nothing; used both to show a
  // preview and to create a settlement, so the two always agree. Returns
  // { ok: true, coupons, total } or a refusal (invalid_partner, invalid_time, invalid_location).
  function settlementCandidates(state, { partnerId, location = null, locations, from, to }) {
    if (!isId(partnerId)) return fail('invalid_partner');
    if (!isTime(from) || !isTime(to) || to <= from) return fail('invalid_time');
    if (location !== null && (!isId(location) || (Array.isArray(locations) && !locations.includes(location))))
      return fail('invalid_location');
    const coupons = state.coupons.filter(
      c =>
        c.status === 'redeemed' &&
        c.settlementId === null &&
        c.partnerId === partnerId &&
        (location === null || c.redeemedLocation === location) &&
        c.redeemedAt >= from &&
        c.redeemedAt < to,
    );
    return { ok: true, coupons, total: coupons.reduce((t, c) => t + c.price, 0) };
  }

  // A settlement fixes the list and the total of those coupons. A coupon is put in one
  // settlement only: once it has a settlementId it is never listed again, so creating the same
  // settlement twice (also from another tab, on the latest data) finds nothing the second time.
  // `expected`, when given, holds the ids of the coupons the coordinator saw: if the list is
  // different by now, nothing is created and the new list has to be looked at first.
  function createSettlement(
    state,
    { id, partnerId, location = null, locations, from, to, expected = null, actor, now },
  ) {
    return operate(state, actor, now, s => {
      if (!isId(id) || exists(s.settlements, id)) return fail('invalid_id');
      const found = settlementCandidates(s, { partnerId, location, locations, from, to });
      if (!found.ok) return found;
      if (!found.coupons.length) return fail('nothing_to_settle');
      const ids = found.coupons.map(c => c.id);
      if (expected !== null && (expected.length !== ids.length || !ids.every(i => expected.includes(i))))
        return fail('list_changed');
      for (const c of s.coupons) if (ids.includes(c.id)) c.settlementId = id;
      s.settlements.push({
        id,
        partnerId,
        location,
        from,
        to,
        couponIds: ids,
        total: found.total,
        status: 'open',
        createdAt: now,
        paidAt: null,
        reference: null,
      });
      return {
        settlementId: id,
        total: found.total,
        entry: { action: 'settlement_created', amount: found.total, ref: id },
      };
    });
  }

  const MAX_REFERENCE = 100;
  // A settlement is paid once. `paidOn` is the day the coordinator says the payment was made
  // (milliseconds; default `now`; not in the future); `reference` is an optional note such as a
  // transfer number. No payment is made by this operation: it only records one.
  function markSettlementPaid(state, { settlementId, paidOn = null, reference = null, actor, now }) {
    return operate(state, actor, now, s => {
      const st = s.settlements.find(x => x.id === settlementId);
      if (!st) return fail('not_found');
      if (st.status === 'paid') return fail('already_paid', { at: st.paidAt });
      const at = paidOn === null ? now : paidOn;
      if (!isTime(at) || at > now) return fail('invalid_time');
      const note = typeof reference === 'string' ? reference.trim() : '';
      if (reference !== null && (typeof reference !== 'string' || note.length > MAX_REFERENCE))
        return fail('invalid_reference');
      for (const id of st.couponIds) {
        // Only records that the debt to the partner is paid; donation balances do not change.
        couponOf(s, id).status = 'paid';
      }
      st.status = 'paid';
      st.paidAt = at;
      st.reference = note === '' ? null : note;
      return { entry: { action: 'settlement_paid', amount: st.total, ref: st.id } };
    });
  }

  // What the project owes and has paid to each partner (tetri). `redeemed` is the price of
  // every coupon handed out; the money for it is already spent from donations. `unsettled` is
  // the part in no settlement yet, `open` the part in settlements not yet paid, `paid` the part
  // in paid settlements. owed = unsettled + open. Redeemed is not the same as paid.
  function settlementSummary(state) {
    const out = {};
    for (const c of state.coupons) {
      if (c.status !== 'redeemed' && c.status !== 'paid') continue;
      const p = (out[c.partnerId] ??= { redeemed: 0, unsettled: 0, open: 0, paid: 0, owed: 0 });
      p.redeemed += c.price;
      if (c.status === 'paid') p.paid += c.price;
      else {
        p.owed += c.price;
        p[c.settlementId === null ? 'unsettled' : 'open'] += c.price;
      }
    }
    return out;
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
        paidOn: null,
        receipt: null,
        photo: null,
      });
      return { expenseId: id, entry: { action: 'expense_reserved', amount: max, ref: id } };
    });
  }

  // `actual` (tetri) is what was really paid, never more than the reserved maximum: a higher
  // price needs a new approval. `paidOn` is the day of the payment (milliseconds; default `now`;
  // not in the future). `receipt` is the reference on the receipt (required, never public).
  // `photo` is an optional receipt photo as a JPEG data URL, already made small by the caller.
  const MAX_PHOTO = 300000;
  function recordExpense(state, { expenseId, actual, paidOn = null, receipt, photo = null, actor, now }) {
    return operate(state, actor, now, s => {
      const e = s.expenses.find(x => x.id === expenseId);
      if (!e) return fail('not_found');
      if (e.status !== 'reserved') return fail('wrong_status', { status: e.status });
      if (!Number.isSafeInteger(actual) || actual < 0) return fail('invalid_amount');
      if (actual > e.max) return fail('exceeds_reserve', { max: e.max });
      const at = paidOn === null ? now : paidOn;
      if (!isTime(at) || at > now) return fail('invalid_time');
      const ref = typeof receipt === 'string' ? receipt.trim() : '';
      if (ref === '' || ref.length > MAX_REFERENCE) return fail('invalid_reference');
      if (
        photo !== null &&
        (typeof photo !== 'string' ||
          !photo.startsWith('data:image/jpeg;base64,') ||
          photo.length > MAX_PHOTO)
      )
        return fail('invalid_photo');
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
      e.paidOn = at;
      e.receipt = ref;
      e.photo = photo;
      e.status = 'recorded';
      e.recordedAt = now;
      return { entry: { action: 'expense_recorded', amount: actual, ref: e.id } };
    });
  }

  // Releases a reserve that is no longer needed (an expense reserved but not recorded): the
  // money goes back where it came from and the request can be paid again.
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

  // The path of one donor's gift (the ledger donations in `donationIds`), in tetri. `available`
  // is not yet committed to anything, `reserved` is held for a coupon or an expense, `spent`
  // was really used (a coupon redeemed, an expense recorded) and `confirmed` is the part of
  // that for coupons whose result a coordinator has confirmed. A coupon past its date counts
  // as expired at `now`, so its money is shown as available again.
  // `uses` lists every coupon and expense the gift paid for (newest first), with the gift's
  // `share` and the `total` of the item. Only the gift's own share is given; who else paid is
  // not. The result (note and photo) of a coupon is given only once it is confirmed.
  function giftTrail(state, { donationIds, now }) {
    const ids = new Set(donationIds);
    const gift = state.donations.filter(d => ids.has(d.id));
    const shareOf = list => (list || []).filter(a => ids.has(a.donationId)).reduce((t, a) => t + a.amount, 0);
    const uses = [];
    let lapsed = 0;
    let confirmed = 0;
    for (const c of state.coupons) {
      const share = shareOf(c.allocations);
      if (!share) continue;
      const verified = wasRedeemed(c) && Boolean(c.verifiedAt);
      let status = c.status === 'paid' ? 'redeemed' : c.status;
      if (status === 'issued' && now >= c.expiresAt) {
        status = 'expired';
        lapsed += share;
      }
      if (verified) confirmed += share;
      uses.push({
        kind: 'coupon',
        item: c.item,
        dog: c.dog,
        partnerId: c.partnerId,
        at: wasRedeemed(c) ? c.redeemedAt : c.issuedAt,
        status,
        verified,
        share,
        total: c.price,
        result: verified && c.result ? { note: c.result.note ?? null, photo: c.result.photo ?? null } : null,
      });
    }
    for (const e of state.expenses) {
      const recorded = e.status === 'recorded';
      const share = shareOf(recorded ? e.spentAllocations : e.allocations);
      if (!share) continue;
      const r = requestOf(state, e.requestId);
      const reservedAt = state.history.find(h => h.action === 'expense_reserved' && h.ref === e.id);
      uses.push({
        kind: 'expense',
        item: r ? r.item : null,
        dog: r ? r.dog : null,
        partnerId: null,
        at: recorded ? (e.paidOn ?? e.recordedAt) : (reservedAt ? reservedAt.at : null),
        status: e.status,
        verified: false,
        share,
        total: recorded ? e.actual : e.max,
        result: null,
      });
    }
    uses.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
    const amount = gift.reduce((t, d) => t + d.amount, 0);
    const spent = gift.reduce((t, d) => t + d.spent + d.bSpent, 0);
    const reserved = gift.reduce((t, d) => t + d.reserved + d.bReserved, 0) - lapsed;
    return { amount, available: amount - reserved - spent, reserved, spent, confirmed, uses };
  }

  // What the public may see of the items a dog has received: the item, the day and whether a
  // coordinator confirmed the result. No price, code, partner, name or receipt. The photo of
  // the volunteer is given only after the confirmation. `recorded` marks an expense that the
  // coordinator paid and recorded: nobody confirms it separately. Newest first.
  function receivedItems(state, dog) {
    const out = [];
    for (const c of state.coupons) {
      if (c.dog !== dog || !wasRedeemed(c)) continue;
      const verified = Boolean(c.verifiedAt);
      const photo = verified && isJpeg(c.result?.photo) ? c.result.photo : null;
      out.push({ item: c.item, at: c.redeemedAt, verified, photo });
    }
    for (const e of state.expenses) {
      const r = requestOf(state, e.requestId);
      if (e.status !== 'recorded' || !r || r.dog !== dog) continue;
      out.push({ item: r.item, at: e.paidOn ?? e.recordedAt, verified: false, photo: null, recorded: true });
    }
    return out.sort((a, b) => b.at - a.at);
  }

  // The money of the whole demo, in tetri: received = available + reserved + spent. `owed` is
  // what was redeemed at partners and is not yet paid to them (it is part of `spent`).
  function totals(state) {
    const t = { received: 0, available: 0, reserved: 0, spent: 0, owed: 0 };
    for (const d of state.donations) {
      t.received += d.amount;
      t.reserved += d.reserved + d.bReserved;
      t.spent += d.spent + d.bSpent;
    }
    t.available = t.received - t.reserved - t.spent;
    for (const c of state.coupons) if (c.status === 'redeemed') t.owed += c.price;
    return t;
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
    // A coupon is in one settlement only, and a settlement lists exactly its coupons.
    for (const st of state.settlements) {
      const own = state.coupons.filter(c => c.settlementId === st.id);
      if (own.length !== st.couponIds.length || !own.every(c => st.couponIds.includes(c.id)))
        problems.push(st.id + ': coupons do not match');
      if (own.reduce((t, c) => t + c.price, 0) !== st.total) problems.push(st.id + ': total does not match');
      if (own.some(c => c.status !== (st.status === 'paid' ? 'paid' : 'redeemed')))
        problems.push(st.id + ': coupon status does not match');
    }
    for (const c of state.coupons)
      if (c.settlementId !== null && c.settlementId !== undefined && !exists(state.settlements, c.settlementId))
        problems.push(c.id + ': settlement not found');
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
      const requestStates = ['pending', 'approved', 'issued', 'rejected'];
      for (const r of state.requests) {
        if (!isId(r.id) || !isId(r.dog) || !isId(r.item) || !isId(r.requester)) return false;
        if (!requestStates.includes(r.status)) return false;
      }
      for (const c of state.coupons) {
        if (!isId(c.id) || !isId(c.code) || !isId(c.requestId) || !Array.isArray(c.allocations))
          return false;
        if (!Number.isSafeInteger(c.price) || c.price <= 0) return false;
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
    MAX_REASON,
    CODE_ALPHABET,
    CODE_LENGTH,
    SHORT_LENGTH,
    normalizeCode,
    formatShort,
    codeFromBytes,
    findCoupon,
    fundsFor,
    fundSummary,
    parseGel,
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
    checkCoupon,
    redeemCoupon,
    undoRedemption,
    addResult,
    confirmResult,
    giftTrail,
    receivedItems,
    totals,
    MAX_REFERENCE,
    settlementCandidates,
    createSettlement,
    markSettlementPaid,
    settlementSummary,
    MAX_PHOTO,
    reserveExpense,
    recordExpense,
    cancelExpense,
    balances,
    checkInvariants,
  };
});
