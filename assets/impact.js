/* Scoped donations, evidence, caregiver timeline and donor dashboard. */
const copyData = x => JSON.parse(JSON.stringify(x));
// Browsers that used an earlier version of the demo still have old photo addresses in
// saved updates (Pexels links, then local .jpg files); point those at the current files.
const localPhoto = p => {
  const old = /^\/assets\/photos\/([a-z]+)\.jpg$/.exec(p)?.[1];
  if (old) return '/paws-of-georgia/assets/photos/' + old + '.webp';
  const id = /^https:\/\/images\.pexels\.com\/photos\/(\d+)\//.exec(p)?.[1];
  const dog = { 9513912: 'luna', 16252668: 'milo', 11683908: 'sunny' }[id];
  return dog ? dogConfig[dog].photo : p;
};
// The ledger (assets/ledger.js) is the source for new donations. It is saved in the same stored
// object as the records, so a donation is saved completely or not at all.
function freshLedger() {
  let state = PawsLedger.createState();
  for (const d of seedLedgerDonations) {
    const out = PawsLedger.addDonation(state, {
      ...d,
      rate: planningRate,
      example: true,
      actor: 'system',
      now: Date.parse('2026-12-19T00:00:00Z'),
    });
    if (out.ok) state = out.state;
  }
  return state;
}
// A record made from the ledger lists its ledger donations. Records saved by the earlier
// version (and the examples) have none: they keep their stored status and the old expense form.
const isLedgerBacked = r => Array.isArray(r.ledgerIds);
// For such a record the status is derived from the ledger and never stored.
function withLedgerStatus(r) {
  if (!isLedgerBacked(r)) return r;
  const { stage, spentAmount, ...rest } = r;
  // Spent money includes what was used through the site budget; confirmed money is the part
  // whose result a coordinator has confirmed. The amount in dollars follows the same share.
  const t = PawsLedger.giftTrail(ledger, { donationIds: r.ledgerIds, now: Date.now() });
  const all = part => t.amount > 0 && part >= t.amount;
  return {
    ...rest,
    stage: all(t.confirmed) ? 3 : all(t.spent) ? 2 : 1,
    spentAmount: t.amount ? Math.round((100 * r.amount * t.spent) / t.amount) / 100 : 0,
  };
}
let records = copyData(seedRecords),
  careEvents = copyData(seedEvents),
  ledger = freshLedger();
function countPledges() {
  pledge = {};
  // Only ready-made items count as units of a need. Gifts of an amount and days of food
  // (which have a `purpose`) are counted on their own.
  for (const r of records)
    if (!r.sample && !r.purpose) pledge[r.need] = count(pledge, r.need) + count(r, 'units');
}
// The demo can be open in several tabs. Read what the other tabs saved before changing
// anything, so that one tab never overwrites a donation or update made in another.
function loadSaved() {
  const saved = PawsStore.read('pog-impact-v2', null);
  if (saved && Array.isArray(saved.records) && Array.isArray(saved.events)) {
    // A damaged or missing ledger is replaced by the example data.
    ledger = PawsLedger.isSound(saved.ledger) ? saved.ledger : freshLedger();
    records = saved.records.map(r => ({ ...r, donorId: r.donorId || 'demo-donor-alex' }));
    careEvents = saved.events.map(e =>
      Array.isArray(e.photos) ? { ...e, photos: e.photos.map(localPhoto) } : e,
    );
  }
  records = records.map(withLedgerStatus);
  countPledges();
  // If the basket could not be saved, the copy in this tab is the only one.
  if (cartSaved) cart = readCart();
}
loadSaved();
let impactFilter = 'all',
  dogView = 'public',
  openedDog = null;
const recordById = id => records.find(r => r.id === id);
const needById = id => needs.find(n => n.id === id);
const needLabel = id => tr(needById(id)?.name || id);
// The purpose of a gift in plain words. `x` is a record or a basket row: a ready-made item
// (no purpose), days of food, an amount for a dog, or an amount for the general fund.
function purposeLabel(x) {
  if (x.purpose === 'day')
    return x.dog === 'pooled'
      ? tr('{n} day of food for the shared food need|{n} days of food for the shared food need', {
          n: x.units,
        })
      : tr('{n} day of food for {dog}|{n} days of food for {dog}', {
          n: x.units,
          dog: dogLabel(x.dog),
        });
  if (x.purpose === 'dog') return tr('A gift for {dog}', { dog: dogLabel(x.dog) });
  if (x.purpose === 'general') return tr('A gift to the general fund');
  return needLabel(x.need);
}
// US dollars with the lari amount beside them (the lari amount is in tetri).
const usdWithGel = (usd, tetri) =>
  fmt(usd) + ' · ' + tr('{price} GEL', { price: gelAmount(tetri) });
const giftErrors = {
  empty: msg('Enter an amount in US dollars.'),
  not_a_number: msg('The amount must be a number, for example 10.'),
  not_positive: msg('The amount must be more than zero.'),
  too_large: msg('That amount is too large. The most you can give at once is $10,000.'),
  not_whole: msg('Enter a whole number of dollars, for example 10.'),
};
const MAX_DAYS = 400;
// Updates are stored in English; the parts the demo wrote are translated when shown.
// Notes typed by a caregiver are shown exactly as they were written.
const eventTitle = e => String(e.title).split(' · ').map(part => tr(part)).join(' · ');
const eventNote = e => {
  const r = e.type === 'allocation' ? recordById(e.allocation) : null;
  if (r?.purpose) return tr('Received in this demonstration: {gift}.', { gift: purposeLabel(r) });
  if (r)
    return tr('{count} × {need} funded in this demonstration.', {
      count: r.units,
      need: needLabel(r.need),
    });
  return e.sample || e.note === 'Photo update' ? tr(e.note || '') : e.note || '';
};
const dogLabel = id => tr(dogConfig[id]?.name || msg('Collective needs'));
const spentOf = r =>
  Math.max(0, Math.min(r.amount, Number(r.spentAmount ?? (r.stage >= 2 ? r.amount : 0)) || 0));
const money = n =>
  '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const stageName = r => tr(stages[Math.max(0, Math.min(3, r.stage))] || msg('Allocated'));
// Chrome has no Georgian month names, so dates would otherwise appear in English.
const georgianMonths = 'იან თებ მარ აპრ მაი ივნ ივლ აგვ სექ ოქტ ნოე დეკ'.split(' ');
const dateText = at => {
  const d = new Date(at);
  if (Number.isNaN(d.valueOf())) return '';
  if (language === 'ka')
    return d.getDate() + ' ' + georgianMonths[d.getMonth()] + '. ' + d.getFullYear();
  return d.toLocaleDateString(localeName(), { month: 'short', day: 'numeric', year: 'numeric' });
};
const idOf = () =>
  globalThis.crypto?.randomUUID?.() ||
  'demo-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
const safePhoto = p =>
  typeof p === 'string' &&
  /^(data:image\/jpeg;base64,|\/paws-of-georgia\/assets\/photos\/[a-z]+\.webp$)/.test(p);
// The status of a ledger record is derived, so it is left out of what is saved.
const storedRecord = r => {
  if (!isLedgerBacked(r)) return r;
  const { stage, spentAmount, ...rest } = r;
  return rest;
};
const savedImpact = (r, e, l = ledger) =>
  PawsStore.write('pog-impact-v2', { records: r.map(storedRecord), events: e, ledger: l });
const myRecords = () =>
  PawsAuth.has('donor') ? records.filter(r => r.donorId === PawsAuth.current().id) : [];
const canSeeSupporter = id =>
  PawsAuth.has('caregiver', 'coordinator') || myRecords().some(r => r.dog === id);
function photosHtml(photos = []) {
  return photos.filter(safePhoto).length
    ? '<div class="event-photos">' +
        photos
          .filter(safePhoto)
          .map(p => '<img loading="lazy" src="' + esc(p) + '" alt="' + esc(tr('Demo care update photo')) + '">')
          .join('') +
        '</div>'
    : '';
}
function entriesFor(id, mode = 'public') {
  return careEvents
    .filter(
      e =>
        e.dog === id &&
        ((mode === 'supporters' && canSeeSupporter(id)) || e.visibility === 'public'),
    )
    .sort((a, b) => new Date(b.at) - new Date(a.at));
}
function eventHtml(e) {
  return (
    '<article class="event"><div class="event-title"><span>' +
    esc(eventTitle(e)) +
    '</span>' +
    (e.visibility === 'supporters'
      ? '<span class="tag private">' + tr('Supporters') + '</span>'
      : '<span class="tag">' + tr('Public') + '</span>') +
    '</div><div class="event-meta">' +
    esc(dateText(e.at)) +
    ' · ' +
    (e.sample ? tr('Example') : tr('Local demo update')) +
    '</div><p>' +
    esc(eventNote(e)) +
    '</p>' +
    (e.expenseAmount
      ? '<div class="event-meta">' +
        tr('Expense: {amount}', { amount: money(e.expenseAmount) }) +
        (e.reference ? ' · ' + esc(e.reference) : '') +
        '</div>'
      : '') +
    photosHtml(e.photos) +
    '</article>'
  );
}
// Items the dog has received, as timeline entries for everyone. They show the item, the day and
// whether a coordinator confirmed the result: never a price, a code, a partner or a name.
function receivedHtml(u) {
  return (
    '<article class="event"><div class="event-title"><span>' +
    esc(tr('Received: {item}', { item: needLabel(u.item) })) +
    '</span><span class="tag">' +
    esc(u.verified ? tr('Verified') : tr('Received')) +
    '</span></div><div class="event-meta">' +
    esc(dateText(u.at)) +
    '</div><p>' +
    esc(
      u.verified
        ? tr('A coordinator confirmed the result.')
        : u.recorded
          ? tr('Paid by the coordinator')
          : tr('Waiting for a coordinator to confirm the result.'),
    ) +
    '</p>' +
    photosHtml(u.photo ? [u.photo] : []) +
    '</article>'
  );
}
// The care updates and the received items of a dog, newest first.
function timelineItems(id, view) {
  return [
    ...entriesFor(id, view).map(e => ({ at: new Date(e.at).valueOf() || 0, html: eventHtml(e) })),
    ...PawsLedger.receivedItems(ledger, id).map(u => ({ at: u.at, html: receivedHtml(u) })),
  ].sort((a, b) => b.at - a.at);
}
// The path of one gift: how much is available, reserved, spent and confirmed, and every
// coupon or expense it paid for. Only this donor's own gift is shown, never other donors.
const trailStates = {
  issued: msg('Coupon issued'),
  redeemed: msg('Used'),
  expired: msg('Expired'),
  cancelled: msg('Cancelled'),
  reserved: msg('Reserved for an expense'),
  recorded: msg('Expense recorded'),
};
function trailUseHtml(u) {
  const state = u.verified ? tr('Verified') : tr(trailStates[u.status] || u.status);
  const back = ['expired', 'cancelled'].includes(u.status);
  return (
    '<li><strong>' +
    esc(needLabel(u.item)) +
    '</strong> · <span' +
    (u.kind === 'coupon' ? ' translate="no"' : '') +
    '>' +
    esc(u.kind === 'coupon' ? partnerName(u.partnerId) : tr('Paid by the coordinator')) +
    '</span>' +
    (u.at ? ' · ' + esc(dateText(u.at)) : '') +
    ' <span class="tag">' +
    esc(state) +
    '</span><br>' +
    esc(
      u.share < u.total
        ? tr('Your share: {share} of {total}. Other gifts paid the rest.', {
            share: gelText(u.share),
            total: gelText(u.total),
          })
        : tr('Your share: {share}.', { share: gelText(u.share) }),
    ) +
    (back ? '<br><b>' + esc(tr('This money is available again. It was not lost.')) + '</b>' : '') +
    (u.result?.note ? '<br>' + esc(tr('Note from the volunteer: {note}', { note: u.result.note })) : '') +
    (u.result?.photo && safePhoto(u.result.photo)
      ? '<br><img class="receipt-photo" loading="lazy" src="' +
        esc(u.result.photo) +
        '" alt="' +
        esc(tr('Photo of the result')) +
        '">'
      : '') +
    '</li>'
  );
}
function trailHtml(r) {
  const t = PawsLedger.giftTrail(ledger, { donationIds: r.ledgerIds, now: Date.now() });
  const cell = (label, tetri) =>
    '<div><span class="trail-label">' + esc(label) + '</span><b>' + esc(gelText(tetri)) + '</b></div>';
  return (
    '<div class="trail"><div class="trail-grid">' +
    cell(tr('Available'), t.available) +
    cell(tr('Reserved'), t.reserved) +
    cell(tr('Spent'), t.spent) +
    cell(tr('Confirmed'), t.confirmed) +
    '</div>' +
    (t.uses.length
      ? '<ul class="trail-uses">' + t.uses.map(trailUseHtml).join('') + '</ul>'
      : '<p class="muted">' + esc(tr('Not used yet. The money is waiting for a request.')) + '</p>') +
    '</div>'
  );
}
// The money of the whole demo, from the ledger, for the transparency page.
function renderTransparency() {
  loadSaved();
  const t = PawsLedger.totals(ledger);
  const row = (label, tetri) =>
    '<div class="trail-total"><span class="trail-label">' +
    esc(label) +
    '</span><b>' +
    esc(gelText(tetri)) +
    '</b></div>';
  q('#transparency-totals').innerHTML =
    row(tr('Received'), t.received) +
    row(tr('Reserved'), t.reserved) +
    row(tr('Spent'), t.spent) +
    row(tr('Owed to partners'), t.owed);
}
function stageOfDog(id) {
  const d = dogConfig[id];
  if (!d) return 0;
  return Math.min(
    5,
    Math.max(
      d.baseStage,
      ...careEvents
        .filter(e => e.dog === id && e.type === 'milestone' && Number.isInteger(e.milestone))
        .map(e => e.milestone),
    ),
  );
}
function stageBar(r) {
  return (
    '<div class="stagebar" aria-label="' +
    esc(tr('Current status: {stage}', { stage: stageName(r) })) +
    '">' +
    stages
      .map(
        (s, i) =>
          '<span class="' +
          (i === r.stage ? 'current' : i < r.stage ? 'reached' : '') +
          '">' +
          (i < r.stage ? '✓ ' : '') +
          esc(tr(s)) +
          '</span>',
      )
      .join('') +
    '</div>'
  );
}
function dogFunded(dog, need) {
  return records
    .filter(r => r.dog === dog && r.need === need)
    .reduce((t, r) => t + Math.max(0, r.units || 0), 0);
}
function cartKey(dog, need) {
  return dog === 'pooled' ? need : dog + '|' + need;
}
// The basket holds three kinds of lines. Ready-made items: "need" or "dog|need" = units.
// Days of food: "day:pooled" or "day:<dog>" = days. Amounts: "gift:general" or "gift:<dog>" =
// whole US dollars. Every row has `usd` and `tetri` (what the donor sees and what the
// ledger records) and `purpose` (undefined for items).
function cartRows() {
  return Object.entries(cart)
    .map(([key]) => {
      const units = count(cart, key);
      const [kind, who] = String(key).split(':');
      if (kind === 'gift' && who !== undefined) {
        const dog = who === 'general' ? 'pooled' : who;
        const usd = Math.min(units, PawsLedger.MAX_GIFT_USD);
        return {
          key,
          kind,
          dog,
          need: null,
          n: null,
          units: usd,
          count: 1,
          purpose: dog === 'pooled' ? 'general' : 'dog',
          usd,
          tetri: PawsLedger.tetriFromUsd(usd, planningRate),
        };
      }
      if (kind === 'day' && who !== undefined) {
        const days = Math.min(units, MAX_DAYS);
        return {
          key,
          kind,
          dog: who,
          need: null,
          n: null,
          units: days,
          count: days,
          purpose: 'day',
          usd: usdFromTetri(days * PawsLedger.DAY_OF_FOOD),
          tetri: days * PawsLedger.DAY_OF_FOOD,
        };
      }
      const [a, b] = String(key).split('|');
      const dog = b ? a : 'pooled',
        need = b || a;
      const n = needById(need);
      return {
        key,
        kind: 'item',
        dog,
        need,
        n,
        units,
        count: units,
        usd: n ? units * n.usd : 0,
        tetri: n ? units * n.price : 0,
      };
    })
    .filter(
      r =>
        r.units &&
        (r.dog === 'pooled' || dogConfig[r.dog]) &&
        (r.kind !== 'item' || r.n) &&
        (r.kind !== 'gift' || r.dog === 'pooled' || r.key === 'gift:' + r.dog) &&
        (r.kind !== 'day' || r.dog === 'pooled' || r.key === 'day:' + r.dog),
    );
}
function cartSum() {
  return cartRows().reduce((t, r) => t + r.usd, 0);
}
function cartNeedCount(id) {
  return cartRows()
    .filter(r => r.need === id)
    .reduce((t, r) => t + r.units, 0);
}
// Tetri that days of food can still fill: for a dog, the rest of the bag it is on; for the
// shared need, the bags still to fund (not counting those in the basket) less what days of
// food already gave.
function dayNeeded(dog) {
  const bag = needById('food').price;
  if (dog !== 'pooled') return bag - (PawsLedger.foodFunded(ledger, dog) % bag);
  const food = needById('food');
  const bags = Math.max(0, food.target - food.done - count(pledge, 'food') - cartNeedCount('food'));
  return Math.max(0, bags * bag - PawsLedger.foodFunded(ledger, null));
}
// What a line becomes in the ledger: one or more donations. A gift of days that is larger than
// what is still needed is split; the rest stays with the dog or goes to the general fund.
function giftPieces(r) {
  if (r.kind !== 'day')
    return [
      { dog: r.dog === 'pooled' ? null : r.dog, item: null, amount: r.tetri, usd: r.usd },
    ];
  const parts = PawsLedger.splitDonation(
    { dog: r.dog === 'pooled' ? null : r.dog, item: 'food', amount: r.tetri },
    dayNeeded(r.dog),
  );
  let left = r.usd;
  return parts.map((p, i) => {
    const usd = i === parts.length - 1 ? left : Math.min(left, usdFromTetri(p.amount));
    left -= usd;
    return { ...p, usd };
  });
}
// The record that shows a piece to the donor.
function pieceRecord(p, id, now) {
  const dog = p.dog === null ? 'pooled' : p.dog;
  const purpose = p.item ? 'day' : dog === 'pooled' ? 'general' : 'dog';
  return {
    id,
    dog,
    need: p.item ? 'food-day' : 'gift',
    purpose,
    units: p.item ? p.amount / PawsLedger.DAY_OF_FOOD : 1,
    amount: p.usd,
    stage: 1,
    at: now,
    sample: false,
    ledgerIds: [id + ':1'],
  };
}
// Bags of the shared food need that days of food have paid for, in full or in part.
const bagsFromDays = () => PawsLedger.foodFunded(ledger, null) / needById('food').price;
// Units of a need that are funded, including bags that days of food have covered in full.
function fundedUnits(n) {
  const days = n.id === 'food' ? Math.floor(bagsFromDays()) : 0;
  return Math.min(n.target, n.done + count(pledge, n.id) + days);
}
function availableUnits(dog, id) {
  const n = needById(id);
  if (!n) return 0;
  let remaining = n.target - n.done - count(pledge, id) - cartNeedCount(id);
  // A bag that days of food have started is no longer free to fund as a whole.
  if (id === 'food') remaining -= Math.ceil(bagsFromDays());
  if (dog !== 'pooled') {
    const target = dogConfig[dog]?.needs[id] || 0;
    remaining = Math.min(remaining, target - dogFunded(dog, id) - count(cart, cartKey(dog, id)));
  }
  return Math.max(0, remaining);
}
function renderSummary() {
  // Everything comes from the needs catalog: funded units times price, plus this visitor's pledges.
  // Gifts of an amount and days of food given on this device are added to it.
  const total =
    needs.reduce((t, n) => t + n.done * n.usd, 0) +
    sum(pledge) +
    records.filter(r => !r.sample && r.purpose).reduce((t, r) => t + r.amount, 0);
  const funded = id => {
    const n = needById(id);
    return n ? fundedUnits(n) : 0;
  };
  q('#total-raised').textContent = fmt(total);
  q('#goal-text').textContent = tr('of {goal} example goal', { goal: fmt(campaignGoal) });
  q('#overall-bar').style.width = Math.min(100, (total / campaignGoal) * 100) + '%';
  q('#safe-count').textContent = funded('foster');
  q('#food-count').textContent = funded('food');
  const items = cartRows().reduce((t, r) => t + r.count, 0);
  q('#nav-count').textContent = items;
  q('#fab-total').textContent = fmt(cartSum());
  q('#cart-fab').classList.toggle('show', items > 0);
}
function add(id, dog = 'pooled') {
  const n = needById(id);
  if (!n) return;
  loadSaved();
  if (availableUnits(dog, id) < 1) {
    toast(tr('All available units are already funded or selected.'));
    return;
  }
  const key = cartKey(dog, id);
  cart[key] = count(cart, key) + 1;
  persist();
  renderSummary();
  toast(
    dog === 'pooled'
      ? tr('{need} added to your basket', { need: tr(n.name) })
      : tr('{need} added for {dog} to your basket', { need: tr(n.name), dog: dogLabel(dog) }),
  );
}
function sponsor(id, dog) {
  add(id, dog);
  if (openedDog === dog) renderDogDialog(dog, dogView);
}
// Progress of the days of food given for a dog (or for the shared need, dog = 'pooled'): they
// add up until they cover a bag.
function foodProgressHtml(dog) {
  const days = Math.floor(
    PawsLedger.foodFunded(ledger, dog === 'pooled' ? null : dog) / PawsLedger.DAY_OF_FOOD,
  );
  const inBag = days % PawsLedger.DAYS_PER_BAG,
    bags = Math.floor(days / PawsLedger.DAYS_PER_BAG);
  const text =
    tr('{done} of {total} days of food toward the next bag', {
      done: inBag,
      total: PawsLedger.DAYS_PER_BAG,
    }) + (bags ? ' · ' + tr('{n} bag covered|{n} bags covered', { n: bags }) : '');
  return (
    '<div class="track" aria-hidden="true" style="height:5px;margin:5px 0"><i style="width:' +
    (100 * inBag) / PawsLedger.DAYS_PER_BAG +
    '%"></i></div><small class="food-progress">' +
    esc(text) +
    '</small>'
  );
}
// "One day of food" for a dog or for the shared food need.
function dayBoxHtml(dog) {
  return (
    '<div class="gift-box"><h4>' +
    tr('One day of food') +
    '</h4><small>' +
    esc(
      tr('One day of food costs {amount}, one twentieth of a bag.', {
        amount: usdWithGel(usdFromTetri(PawsLedger.DAY_OF_FOOD), PawsLedger.DAY_OF_FOOD),
      }),
    ) +
    '</small>' +
    foodProgressHtml(dog) +
    '<button class="btn sec small" data-action="add-day" data-dog="' +
    esc(dog) +
    '">' +
    tr('Add one day of food') +
    '</button></div>'
  );
}
// An amount for a dog (who = its id) or for the general fund (who = 'pooled').
function giftFormHtml(who) {
  const tag = 'gift-' + esc(who);
  return (
    '<form class="gift-form" data-gift-form="' +
    esc(who) +
    '" novalidate><label for="' +
    tag +
    '-amount">' +
    tr('Amount in USD') +
    '</label><div class="gift-row"><input id="' +
    tag +
    '-amount" name="amount" type="text" inputmode="numeric" autocomplete="off" aria-describedby="' +
    tag +
    '-gel ' +
    tag +
    '-error"><span class="gift-gel" id="' +
    tag +
    '-gel" aria-live="polite"></span></div><div class="form-status error" id="' +
    tag +
    '-error" role="alert"></div><button class="btn small" type="submit">' +
    tr('Add to basket') +
    '</button></form>'
  );
}
// Reads the amount in a gift form. On a mistake the message appears under the field.
function readGiftForm(form) {
  const input = form.querySelector('input'),
    error = form.querySelector('.form-status');
  const out = PawsLedger.parseUsd(input.value);
  error.textContent = out.ok ? '' : tr(giftErrors[out.reason]);
  if (out.ok) input.removeAttribute('aria-invalid');
  else {
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  }
  return out;
}
// The lari amount appears beside the dollars while the donor types.
function showGiftGel(form) {
  const out = PawsLedger.parseUsd(form.querySelector('input').value);
  form.querySelector('.gift-gel').textContent = out.ok
    ? tr('{price} GEL', { price: gelAmount(PawsLedger.tetriFromUsd(out.usd, planningRate)) })
    : '';
}
function addGift(who, usd) {
  if (who !== 'pooled' && !dogConfig[who]) return;
  loadSaved();
  const key = 'gift:' + (who === 'pooled' ? 'general' : who);
  const total = count(cart, key) + usd;
  if (total > PawsLedger.MAX_GIFT_USD) return tr(giftErrors.too_large);
  cart[key] = total;
  persist();
  renderSummary();
  toast(
    who === 'pooled'
      ? tr('A gift to the general fund added to your basket')
      : tr('A gift for {dog} added to your basket', { dog: dogLabel(who) }),
  );
  return '';
}
function addDay(dog) {
  if (dog !== 'pooled' && !dogConfig[dog]) return;
  loadSaved();
  const key = 'day:' + dog;
  if (count(cart, key) >= MAX_DAYS) {
    toast(tr('The basket cannot hold more days of food.'));
    return;
  }
  cart[key] = count(cart, key) + 1;
  persist();
  renderSummary();
  toast(
    dog === 'pooled'
      ? tr('A day of food for the shared food need added to your basket')
      : tr('A day of food for {dog} added to your basket', { dog: dogLabel(dog) }),
  );
  if (openedDog === dog) {
    renderDogDialog(dog, dogView);
    q('#dog-detail-content [data-action="add-day"]')?.focus({ preventScroll: true });
  }
}
document.addEventListener('submit', e => {
  const form = e.target.closest?.('[data-gift-form]');
  if (!form) return;
  e.preventDefault();
  const out = readGiftForm(form);
  if (!out.ok) return;
  const who = form.dataset.giftForm;
  const refused = addGift(who, out.usd);
  if (refused === undefined) return;
  if (refused) {
    form.querySelector('.form-status').textContent = refused;
    form.querySelector('input').setAttribute('aria-invalid', 'true');
    form.querySelector('input').focus();
    return;
  }
  form.querySelector('input').value = '';
  showGiftGel(form);
  if (openedDog === who) {
    renderDogDialog(who, dogView);
    q('#dog-detail-content [data-gift-form] input')?.focus({ preventScroll: true });
  }
});
document.addEventListener('input', e => {
  const form = e.target.closest?.('[data-gift-form]');
  if (!form) return;
  showGiftGel(form);
  // A message about the earlier text no longer applies.
  form.querySelector('.form-status').textContent = '';
  form.querySelector('input').removeAttribute('aria-invalid');
});
function panelOpen(wide = false) {
  q('#dialog').classList.toggle('wide', wide);
  if (!q('#overlay').classList.contains('show')) showDialog();
  else q('#dialog').focus();
}
function openCart() {
  renderCart();
  panelOpen();
}
// Before the donor confirms: how a gift of days of food is divided when it is larger than
// what the food need still lacks.
function splitHtml(r) {
  if (r.kind !== 'day') return '';
  const pieces = giftPieces(r);
  const rest = pieces.find(p => !p.item);
  if (!rest) return '';
  const need = pieces.find(p => p.item);
  const where =
    r.dog === 'pooled'
      ? tr('The rest, {amount}, goes to the general fund.', {
          amount: usdWithGel(rest.usd, rest.amount),
        })
      : tr('The rest, {amount}, goes to {dog}.', {
          amount: usdWithGel(rest.usd, rest.amount),
          dog: dogLabel(r.dog),
        });
  return (
    '<div class="notice split">' +
    esc(
      need
        ? tr('{amount} goes to the food need.', { amount: usdWithGel(need.usd, need.amount) })
        : tr('This food need is already covered.'),
    ) +
    ' ' +
    esc(where) +
    '</div>'
  );
}
function cartLineHtml(r) {
  const title = r.kind === 'item' ? tr(r.n.name) : purposeLabel(r);
  const sub =
    r.kind === 'item'
      ? tr('{price} per unit', { price: fmt(r.n.usd) }) + ' · ' + dogLabel(r.dog)
      : usdWithGel(r.usd, r.tetri) +
        (r.purpose === 'general' ? ' · ' + tr('The coordinator decides how to use this gift.') : '');
  const button = (by, label, text, disabled) =>
    '<button aria-label="' +
    esc(label) +
    '" data-cart-key="' +
    esc(r.key) +
    '" data-by="' +
    by +
    '"' +
    (r.kind === 'gift' ? ' class="remove"' : '') +
    (disabled ? ' disabled' : '') +
    '>' +
    text +
    '</button>';
  const controls =
    r.kind === 'gift'
      ? button(-1, tr('Remove: {need}', { need: title }), tr('Remove'), false)
      : button(-1, tr('Remove one: {need}', { need: title }), '−', false) +
        '<b>' +
        r.units +
        '</b>' +
        button(
          1,
          tr('Add one: {need}', { need: title }),
          '+',
          r.kind === 'item' ? availableUnits(r.dog, r.need) < 1 : r.units >= MAX_DAYS,
        );
  return (
    '<div class="cartline"><div><strong>' +
    esc(title) +
    '</strong><small>' +
    esc(sub) +
    '</small></div><div class="qty">' +
    controls +
    '</div>' +
    splitHtml(r) +
    '</div>'
  );
}
function renderCart() {
  const rows = cartRows();
  q('#dialog-body').innerHTML =
    '<h2 id="dialog-title">' +
    tr('Your impact basket') +
    '</h2>' +
    (rows.length
      ? rows
          .map(cartLineHtml)
          .join('') +
        '<div class="total"><span>' +
        tr('Demo total') +
        '</span><span>' +
        fmt(cartSum()) +
        '</span></div><div class="notice">' +
        tr(
          'Your simulated gift will be allocated to the selected dog or collective need. No real money will be charged.',
        ) +
        '</div><button class="btn" data-action="confirm-pledge">' +
        tr('Simulate donation') +
        '</button>'
      : '<p>' +
        tr('Your basket is empty. Choose a need to start.') +
        '</p><button class="btn" data-navigate="/give">' +
        tr('Choose a need') +
        '</button>');
}
function change(key, by) {
  loadSaved();
  const row = cartRows().find(r => r.key === key);
  if (!row) {
    renderSummary();
    renderCart();
    return;
  }
  let next;
  if (row.kind === 'gift') next = by < 0 ? 0 : row.units; // An amount can only be removed.
  else if (row.kind === 'day')
    next = by > 0 ? Math.min(MAX_DAYS, row.units + by) : Math.max(0, row.units + by);
  else
    next =
      by > 0
        ? row.units + Math.min(by, availableUnits(row.dog, row.need))
        : Math.max(0, row.units + by);
  if (next === 0) delete cart[key];
  else cart[key] = next;
  persist();
  renderSummary();
  renderCart();
  refreshDogPage();
  // The basket was redrawn: keep the focus on the pressed button, or in the dialog if it is gone.
  const pressed = [...q('#dialog').querySelectorAll('[data-cart-key]')].find(
    b => b.dataset.cartKey === key && Number(b.dataset.by) === by && !b.disabled,
  );
  (pressed || q('#dialog')).focus();
}
function confirmPledge() {
  const shown = JSON.stringify(cart);
  loadSaved();
  if (JSON.stringify(cart) !== shown) {
    // Another tab changed the basket: show it again before donating.
    renderSummary();
    renderCart();
    return;
  }
  const selected = cartRows();
  if (!selected.length) return;
  if (!PawsAuth.has('donor')) {
    requireMember('/members/impact', { checkout: true });
    return;
  }
  const total = cartSum(),
    now = new Date().toISOString();
  const donor = PawsAuth.current().id;
  // A record for the donor to see, and the ledger donations behind it. The purpose is the dog
  // and item, the shared item, only a dog, or nothing (the general fund). The amount is in
  // tetri; the USD shown to the donor and the rate used for it are kept with the donation.
  const fresh = [],
    specs = [];
  for (const r of selected) {
    if (r.kind === 'item') {
      const id = idOf();
      const record = {
        id,
        dog: r.dog,
        need: r.need,
        units: r.units,
        amount: r.units * r.n.usd,
        stage: 1,
        at: now,
        sample: false,
        donorId: donor,
        // One ledger donation per unit, so that each funded unit is used on its own.
        ledgerIds: Array.from({ length: r.units }, (_, i) => id + ':' + (i + 1)),
      };
      fresh.push(record);
      for (const lid of record.ledgerIds)
        specs.push({
          id: lid,
          dog: r.dog === 'pooled' ? null : r.dog,
          item: r.need,
          amount: r.n.price,
          usd: r.n.usd,
        });
      continue;
    }
    for (const p of giftPieces(r)) {
      const record = { ...pieceRecord(p, idOf(), now), donorId: donor };
      fresh.push(record);
      specs.push({
        id: record.ledgerIds[0],
        dog: p.dog,
        item: p.item ?? null,
        amount: p.amount,
        usd: p.usd,
        ...(p.item ? { part: 'day' } : {}),
      });
    }
  }
  let nextLedger = ledger;
  for (const spec of specs) {
    const out = PawsLedger.addDonation(nextLedger, {
      ...spec,
      rate: planningRate,
      donor,
      actor: donor,
      now: Date.parse(now),
    });
    if (!out.ok) {
      toast(tr('Unable to save demo data on this device. Try resetting the demo.'));
      return;
    }
    nextLedger = out.state;
  }
  const updates = fresh
    .filter(r => r.dog !== 'pooled')
    .map(r => ({
      id: idOf(),
      dog: r.dog,
      type: 'allocation',
      title: msg('New support allocated'),
      // The text of a gift is made from its record when it is shown.
      note: r.purpose ? '' : r.units + ' × ' + needById(r.need).name + ' funded in this demonstration.',
      visibility: 'supporters',
      at: now,
      photos: [],
      allocation: r.id,
      sample: false,
      createdBy: PawsAuth.current().id,
    }));
  // Empty the saved basket first. If the donation then cannot be saved, put the basket
  // back, so the same basket can never be donated twice.
  if (
    !PawsStore.write('pog-cart', {}) ||
    !savedImpact([...records, ...fresh], [...careEvents, ...updates], nextLedger)
  ) {
    persist();
    toast(tr('Unable to save demo data on this device. Try resetting the demo.'));
    return;
  }
  ledger = nextLedger;
  records.push(...fresh);
  careEvents.push(...updates);
  countPledges();
  cart = {};
  cartSaved = true;
  renderNeeds();
  renderSummary();
  renderImpact();
  refreshCare();
  renderDogCards();
  refreshDogPage();
  const summary = fresh
    .map(r =>
      r.purpose
        ? purposeLabel(r) + ' (' + fmt(r.amount) + ')'
        : r.units + ' × ' + tr(needById(r.need).name) + ' (' + dogLabel(r.dog) + ')',
    )
    .join(', ');
  q('#dialog-body').innerHTML =
    '<h2 id="dialog-title">' +
    tr('Your impact starts here.') +
    '</h2><div style="font-size:40px">💚</div><p>' +
    tr('Your simulated contribution of {amount} has been allocated: {items}.', {
      amount: '<b>' + fmt(total) + '</b>',
      items: esc(summary),
    }) +
    '</p>' +
    (fresh.some(r => r.purpose === 'general')
      ? '<p>' + tr('The coordinator decides how to use this gift.') + '</p>'
      : '') +
    '<div class="notice">' +
    tr('No money was collected. Track each allocation and its evidence in My Impact.') +
    '</div><button class="btn" data-navigate="/members/impact">' +
    tr('View my impact') +
    ' →</button><button class="btn sec" style="margin-top:8px" data-navigate="/members/caregiver">' +
    tr('Try posting a caregiver update') +
    '</button>';
}
function renderDogDialog(id, view = 'public') {
  const d = dogConfig[id];
  if (!d) return;
  openedDog = id;
  dogView = view;
  const step = stageOfDog(id),
    events = timelineItems(id, view),
    locked = view === 'supporters' && !canSeeSupporter(id);
  const heads = Object.entries(d.needs)
    .map(([need, target]) => {
      const n = needById(need),
        funded = dogFunded(id, need),
        rem = availableUnits(id, need),
        inBasket = count(cart, cartKey(id, need));
      return (
        '<div class="sponsor-line"><div><strong>' +
        esc(tr(n.name)) +
        '</strong><small>' +
        tr('{done} of {target} funded', { done: funded, target }) +
        (inBasket ? ' · ' + tr('{count} in basket', { count: inBasket }) : '') +
        '</small><div class="track" style="height:5px;margin:5px 0"><i style="width:' +
        Math.min(100, (funded / target) * 100) +
        '%"></i></div></div><button class="btn" data-sponsor-dog="' +
        esc(id) +
        '" data-sponsor-need="' +
        esc(need) +
        '" ' +
        (rem < 1 ? 'disabled' : '') +
        '>' +
        (funded >= target ? tr('Funded') : rem < 1 ? tr('Selected') : fmt(n.usd) + ' +') +
        '</button></div>'
      );
    })
    .join('');
  q('#dog-detail-content').innerHTML =
    '<div class="dog-profile"><img src="' +
    esc(d.photo) +
    '" alt="' +
    esc(tr('Illustrative {dog}', { dog: dogLabel(id) })) +
    '"></img><div><h2 id="dog-page-title">' +
    esc(tr('{dog}’s journey', { dog: dogLabel(id) })) +
    '</h2><div class="muted">' +
    esc(tr(d.bio)) +
    ' · ' +
    tr('Example profile') +
    '</div></div></div><div class="stage-label"><span>' +
    tr('{count} of 5 milestones completed', { count: step }) +
    '</span><strong>' +
    esc(step === 5 ? tr('Adopted') : tr(milestoneNames[step])) +
    '</strong></div><div class="steps">' +
    milestoneNames
      .map(
        (s, i) =>
          '<span class="step ' +
          (i < step ? 'done' : i === step ? 'now' : '') +
          '" title="' +
          esc(tr(s)) +
          '"></span>',
      )
      .join('') +
    '</div><div class="dog-sponsor"><h3>' +
    esc(tr('Sponsor {dog}’s next steps', { dog: dogLabel(id) })) +
    '</h3>' +
    heads +
    fundingNeedsHtml(id) +
    '<div class="gift-box"><h4>' +
    esc(tr('Give any amount to {dog}', { dog: dogLabel(id) })) +
    '</h4>' +
    giftFormHtml(id) +
    '</div>' +
    dayBoxHtml(id) +
    '<button class="btn sec small" style="margin-top:12px" data-action="open-cart">' +
    tr('View basket') +
    ' · ' +
    fmt(cartSum()) +
    '</button></div><div class="dog-timeline-label"><h3 style="margin:0">' +
    tr('Timeline') +
    '</h3><div class="tabs" role="group" aria-label="' +
    esc(tr('Timeline view')) +
    '"><button class="tab ' +
    (view === 'public' ? 'active' : '') +
    '" aria-pressed="' +
    (view === 'public') +
    '" data-dog-view="public">' +
    tr('Public') +
    '</button><button class="tab ' +
    (view === 'supporters' ? 'active' : '') +
    '" aria-pressed="' +
    (view === 'supporters') +
    '" data-dog-view="supporters">' +
    tr('Sponsor view') +
    '</button></div></div><p class="subtle">' +
    (locked
      ? tr(
          'Supporter-only updates are locked. Sign in as a donor and sponsor this dog to unlock them.',
        )
      : view === 'supporters'
        ? tr('Signed-in supporter view · simulated access.')
        : tr('Visible to everyone. Supporter-only evidence is hidden in this view.')) +
    '</p>' +
    (locked
      ? '<div class="notice">🔒 ' +
        tr('Members-only updates.') +
        ' <a href="/paws-of-georgia/members?next=' +
        esc(encodeURIComponent('/dogs/' + id + '?view=supporters')) +
        '">' +
        tr('Sign in or switch demo account') +
        '</a>.</div>'
      : '') +
    '<div class="timeline">' +
    (events.length ? events.map(e => e.html).join('') : '<p>' + tr('No updates yet.') + '</p>') +
    '</div><div class="notice">' +
    tr('All profiles and activity are illustrative. This is not an actual adoption listing.') +
    '</div><button class="btn sec" data-care-dog="' +
    esc(id) +
    '">' +
    tr('Post a caregiver update') +
    ' →</button>';
}
function openDogMode(id, view) {
  if (dogConfig[id]) navigate('/dogs/' + id + (view === 'supporters' ? '?view=supporters' : ''));
}
function openAllocation(id) {
  const r = recordById(id);
  if (!r || !(PawsAuth.has('coordinator') || myRecords().some(x => x.id === id))) return;
  const evidence = careEvents
    .filter(e => e.allocation === r.id)
    .sort((a, b) => new Date(b.at) - new Date(a.at));
  q('#dialog-body').innerHTML =
    '<h2 id="dialog-title">' +
    esc(purposeLabel(r)) +
    '</h2><div class="detail-metrics"><span class="tag">' +
    esc(dogLabel(r.dog)) +
    '</span><span class="tag">' +
    (r.sample ? tr('Example history') : tr('Local contribution')) +
    '</span></div><div class="total"><span>' +
    (r.purpose ? tr('Your gift') : tr('{n} unit|{n} units', { n: r.units })) +
    '</span><span>' +
    fmt(r.amount) +
    '</span></div>' +
    stageBar(r) +
    '<div class="receipt-box"><b>' +
    esc(stageName(r)) +
    '</b><br>' +
    // A gift that is used in part is explained by its list below.
    (r.stage === 1 && spentOf(r) > 0 ? '' : [
      tr('Donation recorded.'),
      r.purpose === 'general'
        ? tr('Held in the general fund. The coordinator decides how to use this gift.')
        : r.purpose === 'dog'
          ? tr('Kept for this dog; not yet spent.')
          : tr('Earmarked for the selected need; not yet spent.'),
      tr('A purchase or expense has been recorded; awaiting outcome verification.'),
      tr('Outcome marked verified in this demo.'),
    ][r.stage] || '') +
    '<br>' +
    tr('Spent: {spent} · Remaining allocation: {remaining}', {
      spent: money(spentOf(r)),
      remaining: money(r.amount - spentOf(r)),
    }) +
    '</div><h3 style="margin:0 0 12px">' +
    tr('Linked updates and evidence') +
    '</h3>' +
    (isLedgerBacked(r)
      ? trailHtml(r)
      : evidence.length
      ? '<div class="timeline">' + evidence.map(eventHtml).join('') + '</div>'
      : '<p>' + tr('No expense evidence yet. The money is allocated, not yet spent.') + '</p>') +
    (dogConfig[r.dog]
      ? '<button class="btn sec" style="margin-top:15px" data-open-dog="' +
        esc(r.dog) +
        '">' +
        esc(tr('View {dog}’s full journey', { dog: dogLabel(r.dog) })) +
        '</button>'
      : '') +
    // New gifts are spent on the coordinator desk, not with the older expense form.
    (isLedgerBacked(r)
      ? ''
      : '<button class="btn sec" style="margin-top:8px" data-care-record="' +
        esc(r.id) +
        '">' +
        tr('Try recording the next step') +
        ' →</button>');
  panelOpen(true);
}
function renderImpact() {
  const mine = myRecords();
  const total = mine.reduce((t, r) => t + r.amount, 0);
  const followed = new Set(mine.filter(r => dogConfig[r.dog]).map(r => r.dog));
  q('#my-total').textContent = fmt(total);
  q('#my-dogs').textContent = followed.size;
  q('#my-verified').textContent = mine.filter(r => r.stage === 3).length;
  const shown = mine
    .filter(
      r =>
        impactFilter === 'all' ||
        (impactFilter === 'pooled' ? r.dog === 'pooled' : r.dog !== 'pooled'),
    )
    .slice()
    .sort((a, b) => Number(a.sample) - Number(b.sample) || new Date(b.at) - new Date(a.at));
  q('#my-allocations').innerHTML = shown.length
    ? shown
        .map(r => {
          return (
            '<article class="allocation"><div class="allocation-header"><div><div class="allocation-title">' +
            esc(purposeLabel(r)) +
            '</div><div class="muted">' +
            esc(dogLabel(r.dog)) +
            ' · ' +
            (r.purpose === 'general'
              ? tr('The coordinator decides how to use this gift.')
              : r.purpose === 'day'
                ? tr('One day of food') + ' × ' + r.units
                : r.purpose
                  ? tr('Any amount, no item chosen')
                  : tr('{n} unit|{n} units', { n: r.units })) +
            ' · ' +
            (r.sample ? tr('Example history') : tr('Your simulated contribution')) +
            '</div></div><span class="allocation-price">' +
            fmt(r.amount) +
            '</span></div>' +
            stageBar(r) +
            '<div class="allocation-bottom"><span class="tag">' +
            esc(stageName(r)) +
            '</span><span class="muted">' +
            tr('{spent} spent / {total}', { spent: money(spentOf(r)), total: money(r.amount) }) +
            '</span><button class="small-link" data-allocation="' +
            esc(r.id) +
            '">' +
            (r.stage >= 2 ? tr('View evidence') : tr('Track allocation')) +
            ' →</button></div>' +
            (isLedgerBacked(r) ? trailHtml(r) : '') +
            '</article>'
          );
        })
        .join('')
    : '<p class="muted">' + tr('No contributions in this category yet.') + '</p>';
  const es = careEvents
    .filter(e => followed.has(e.dog) && e.type !== 'allocation')
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, 6);
  q('#my-updates').innerHTML = es.length
    ? es
        .map(
          e =>
            '<div class="mini-event">' +
            (e.photos?.filter(safePhoto).length
              ? '<img src="' + esc(e.photos.filter(safePhoto)[0]) + '" alt="' + esc(tr('Demo update')) + '">'
              : '<span class="avatar">🐾</span>') +
            '<div><strong>' +
            esc(dogLabel(e.dog)) +
            ' · ' +
            esc(eventTitle(e)) +
            '</strong><div class="event-meta">' +
            esc(dateText(e.at)) +
            (e.visibility === 'supporters' ? ' · ' + tr('Supporters only') : '') +
            '</div><p>' +
            esc(eventNote(e).slice(0, 105)) +
            '</p><button class="small-link" data-open-dog="' +
            esc(e.dog) +
            '">' +
            tr('View timeline') +
            ' →</button></div></div>',
        )
        .join('')
    : '<p class="muted">' + tr('Sponsor a dog to start receiving updates here.') + '</p>';
}
const dogSupport = id => records.filter(r => r.dog === id).reduce((t, r) => t + r.amount, 0);
// Filters on the dogs page. They follow the same demo milestones and donations as the
// cards, and a dog can match more than one (for example, future adoption and no sponsor).
const dogFilters = {
  all: { matches: () => true },
  future: {
    label: msg('Future adoption'),
    matches: id => stageOfDog(id) >= 3 && stageOfDog(id) < 5,
  },
  foster: { label: msg('In foster care'), matches: id => stageOfDog(id) === 2 },
  adopted: { label: msg('Adopted'), matches: id => stageOfDog(id) >= 5 },
  sponsor: {
    label: msg('Needs a sponsor'),
    matches: id => stageOfDog(id) < 5 && !dogSupport(id),
  },
};
const dogsMatching = name => Object.keys(dogConfig).filter(id => dogFilters[name].matches(id));
// The chosen filter lives in the address (/dogs?status=foster), so it can be shared
// and the browser's Back button works.
function currentDogFilter() {
  const name = new URLSearchParams(location.search).get('status');
  return Object.hasOwn(dogFilters, name) ? name : 'all';
}
function renderDogFilters() {
  const active = currentDogFilter(),
    shown = dogsMatching(active);
  q('#dog-tabs')
    .querySelectorAll('[data-dog-filter]')
    .forEach(b => {
      const name = b.dataset.dogFilter;
      b.classList.toggle('active', name === active);
      b.setAttribute('aria-pressed', String(name === active));
      b.querySelector('.tab-count').textContent = dogsMatching(name).length;
    });
  q('#dog-filter-status').textContent = shown.length
    ? tr('Showing {count} of {total} dogs', {
        count: shown.length,
        total: Object.keys(dogConfig).length,
      })
    : tr('No dogs match this filter right now.');
}
q('#dog-tabs').addEventListener('click', e => {
  const name = e.target.closest('[data-dog-filter]')?.dataset.dogFilter;
  if (!name || name === currentDogFilter()) return;
  navigate('/dogs' + (name === 'all' ? '' : '?status=' + name), { scroll: false });
});
// The dog choice in the caregiver form: every dog in dogConfig, then the collective option.
function renderDogChoices() {
  const select = q('#care-dog'),
    chosen = select.value;
  select.innerHTML =
    Object.keys(dogConfig)
      .map(id => '<option value="' + esc(id) + '">' + esc(tr(dogConfig[id].name)) + '</option>')
      .join('') +
    '<option value="pooled">' +
    esc(tr('Collective needs')) +
    '</option>';
  if (chosen) select.value = chosen;
}
// One card per dog in dogConfig. Dogs outside the chosen filter are hidden.
function dogCardHtml(id, shown) {
  const d = dogConfig[id],
    stage = stageOfDog(id),
    amount = dogSupport(id);
  return (
    '<article class="dog" data-dog="' +
    esc(id) +
    '"' +
    (shown ? '' : ' hidden') +
    '><div class="dog-img"><img loading="lazy" src="' +
    esc(d.photo) +
    '" alt="' +
    esc(tr(d.alt || 'Illustrative {dog}', { dog: tr(d.name) })) +
    '"><div class="dog-pills">' +
    Object.values(dogFilters)
      .filter(f => f.label && f.matches(id))
      .map(f => '<span class="pill">' + esc(tr(f.label)) + '</span>')
      .join('') +
    '</div></div><div class="dog-body"><h3>' +
    esc(tr(d.name)) +
    '</h3><p>' +
    esc(tr(d.bio)) +
    '</p><div class="steps" aria-label="' +
    esc(tr('{count} of 5 milestones completed', { count: stage })) +
    '">' +
    milestoneNames
      .map(
        (s, i) =>
          '<span class="step ' +
          (i < stage ? 'done' : i === stage ? 'now' : '') +
          '" title="' +
          esc(tr(s)) +
          '"></span>',
      )
      .join('') +
    '</div><p class="dog-next">' +
    esc(
      stage >= 5
        ? tr('Journey complete: adopted')
        : tr('Next step: {step}', { step: tr(milestoneNames[stage]) }),
    ) +
    '</p><div class="dog-support">' +
    esc(
      amount
        ? tr('{amount} in example support tracked', { amount: fmt(amount) })
        : tr('Needs support'),
    ) +
    '</div><button class="btn sec" data-dog-link="' +
    esc(id) +
    '">' +
    esc(tr('View journey & sponsor')) +
    ' →</button></div></article>'
  );
}
function renderDogCards() {
  renderDogFilters();
  const shown = dogsMatching(currentDogFilter());
  q('#dog-list').innerHTML = Object.keys(dogConfig)
    .map(id => dogCardHtml(id, shown.includes(id)))
    .join('');
  renderDogChoices();
}
function refreshCare() {
  const id = q('#care-dog').value;
  const typeSelect = q('#care-type');
  const financial = PawsAuth.has('coordinator');
  typeSelect.querySelectorAll('option[value=spent],option[value=verified]').forEach(o => {
    o.hidden = !financial;
    o.disabled = !financial;
  });
  if (!financial && ['spent', 'verified'].includes(typeSelect.value)) typeSelect.value = 'photo';
  const type = typeSelect.value,
    isFinancial = type === 'spent' || type === 'verified';
  q('#care-milestone-row').hidden = type !== 'milestone';
  q('#care-allocation-row').hidden = !isFinancial;
  q('#care-request-row').hidden = type !== 'need';
  q('#care-expense-row').hidden = type !== 'spent';
  q('#care-expense').disabled = type !== 'spent';
  q('#care-reference').disabled = type !== 'spent';
  q('#care-milestone').disabled = type !== 'milestone';
  q('#care-allocation').disabled = !isFinancial;
  const sel = q('#care-allocation'),
    previous = sel.value;
  if (isFinancial) {
    const eligible = records.filter(
      r => r.dog === id && !isLedgerBacked(r) && (type === 'spent' ? r.stage === 1 : r.stage === 2),
    );
    sel.innerHTML = eligible.length
      ? eligible
          .map(
            r =>
              '<option value="' +
              esc(r.id) +
              '">' +
              esc(needLabel(r.need)) +
              ' · ' +
              fmt(r.amount) +
              (r.sample ? ' (' + tr('example') + ')' : '') +
              '</option>',
          )
          .join('')
      : '<option value="">' + tr('No matching allocation') + '</option>';
    if (eligible.some(r => r.id === previous)) sel.value = previous;
    if (type === 'spent') {
      const r = recordById(sel.value) || eligible[0];
      // Keep an amount already typed for the same item.
      if (sel.value !== previous || !q('#care-expense').value)
        q('#care-expense').value = r ? r.amount : '';
      q('#care-expense').max = r ? r.amount : 10000;
    }
    q('#care-allocation-hint').textContent = eligible.length
      ? type === 'spent'
        ? tr('Coordinator demo: record an allocated purchase or expense.')
        : tr('Coordinator demo: verify a recorded expense with an outcome note.')
      : type === 'spent'
        ? tr('First simulate a donation for this dog or collective need.')
        : tr('First record an expense for a funded item.');
  }
  if (type === 'milestone') {
    const step = stageOfDog(id);
    q('#care-milestone').innerHTML =
      dogConfig[id] && step < 5
        ? '<option value="' + (step + 1) + '">' + esc(tr(milestoneNames[step])) + '</option>'
        : '<option value="">' + tr('No remaining dog milestone') + '</option>';
  }
  q('#care-preview-title').textContent = tr('{dog} · recent updates', { dog: dogLabel(id) });
  const ev = entriesFor(id, 'supporters');
  q('#care-preview').innerHTML = ev.length
    ? ev.slice(0, 5).map(eventHtml).join('')
    : '<p class="muted">' + tr('No updates yet.') + '</p>';
  q('#care-view-dog').hidden = !dogConfig[id];
}
function setCareStatus(message, error = false) {
  q('#care-status').textContent = message;
  q('#care-status').classList.toggle('error', error);
}
function goCare(id, record = null) {
  let path = '/members/caregiver?dog=' + encodeURIComponent(id);
  if (record) path += '&allocation=' + encodeURIComponent(record.id);
  navigate(path);
}
function photoToJpeg(file) {
  return new Promise((resolve, reject) => {
    if (
      !/^image\/(jpeg|png|webp|gif|avif|heic|heif|bmp)$/i.test(file.type) ||
      file.size > 20 * 1024 * 1024
    ) {
      reject(new Error(tr('Choose a supported image under 20 MB.')));
      return;
    }
    const url = URL.createObjectURL(file),
      img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas'),
          scale = Math.min(1, 900 / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let quality = 0.78,
          output = canvas.toDataURL('image/jpeg', quality);
        while (output.length > 200000 && quality > 0.28) {
          quality -= 0.1;
          output = canvas.toDataURL('image/jpeg', quality);
        }
        if (output.length > 300000)
          throw new Error(tr('Image is too large after compression. Try a smaller photo.'));
        resolve(output);
      } catch (e) {
        reject(e);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(tr('This image could not be opened. Try a JPEG or PNG.')));
    };
    img.src = url;
  });
}
function eventSpec(
  id,
  type,
  note,
  visibility,
  recordId = '',
  milestone = 0,
  requested = 0,
  photos = [],
  expenseAmount = 0,
  reference = '',
) {
  const now = new Date().toISOString(),
    r = recordById(recordId);
  let title =
    type === 'photo'
      ? msg('Care update')
      : type === 'need'
        ? msg('Help requested') + (requested ? ' · ' + fmt(requested) : '')
        : type === 'milestone'
          ? milestoneNames[milestone - 1] || msg('Milestone completed')
          : type === 'spent'
            ? msg('Expense recorded') + ' · ' + (needById(r?.need)?.name || msg('Funded item'))
            : msg('Outcome verified') + ' · ' + (needById(r?.need)?.name || msg('Funded item'));
  return {
    id: idOf(),
    dog: id,
    type,
    title,
    note: note || msg('Photo update'),
    visibility,
    at: now,
    photos,
    allocation: r?.id || null,
    expenseAmount: type === 'spent' ? expenseAmount : null,
    reference: type === 'spent' ? reference : '',
    milestone: type === 'milestone' ? milestone : null,
    sample: false,
    createdBy: PawsAuth.current()?.id || null,
  };
}
function publishEvent(ev) {
  if (!PawsAuth.has('caregiver', 'coordinator'))
    throw new Error(tr('Sign in as a caregiver to post an update.'));
  if (['spent', 'verified'].includes(ev.type) && !PawsAuth.has('coordinator'))
    throw new Error(tr('Only the coordinator can record and verify expenses.'));
  loadSaved();
  let nextRecords = records;
  const r = recordById(ev.allocation);
  if (ev.type === 'spent' || ev.type === 'verified') {
    const expected = ev.type === 'spent' ? 1 : 2;
    // Money of ledger donations is spent through the ledger only, never by this form.
    if (!r || isLedgerBacked(r) || r.dog !== ev.dog || r.stage !== expected)
      throw new Error(tr('Select a funded item at the correct stage.'));
    if (
      ev.type === 'spent' &&
      (!Number.isFinite(ev.expenseAmount) || ev.expenseAmount <= 0 || ev.expenseAmount > r.amount)
    )
      throw new Error(tr('Enter a valid amount no greater than the allocated amount.'));
    nextRecords = records.map(x =>
      x.id === r.id
        ? {
            ...x,
            stage: expected + 1,
            ...(ev.type === 'spent' ? { spentAmount: ev.expenseAmount } : {}),
          }
        : x,
    );
  }
  if (
    ev.type === 'milestone' &&
    (!dogConfig[ev.dog] || ev.milestone !== stageOfDog(ev.dog) + 1 || ev.milestone > 5)
  )
    throw new Error(tr('Select the next rescue milestone.'));
  if (!savedImpact(nextRecords, [...careEvents, ev]))
    throw new Error(
      tr('Device storage is full or unavailable. Try fewer or smaller photos, or reset the demo.'),
    );
  records = nextRecords;
  careEvents.push(ev);
  renderImpact();
  refreshCare();
  renderDogCards();
}
q('#care-form').addEventListener('submit', async e => {
  e.preventDefault();
  const id = q('#care-dog').value,
    type = q('#care-type').value,
    note = q('#care-note').value.trim(),
    files = [...q('#care-photo').files],
    recordId = q('#care-allocation').value,
    milestone = Number(q('#care-milestone').value),
    expenseAmount = Number(q('#care-expense').value),
    reference = q('#care-reference').value.trim(),
    visibility = document.querySelector('input[name=visibility]:checked').value;
  setCareStatus('');
  // A request for help is made on its own page, where a coordinator can act on it.
  if (type === 'need') {
    navigate('/members/requests' + (dogConfig[id] ? '?dog=' + encodeURIComponent(id) : ''));
    return;
  }
  if (files.length > 3) {
    setCareStatus(tr('Choose at most three photos.'), true);
    return;
  }
  if (!note && !files.length) {
    setCareStatus(tr('Add a short note or a photo.'), true);
    return;
  }
  if (type !== 'photo' && !note) {
    setCareStatus(tr('Add a short note explaining this update.'), true);
    return;
  }
  const submit = q('#care-submit');
  submit.disabled = true;
  // Change the existing text in place, so switching language keeps updating it.
  submit.firstChild.nodeValue = tr('Saving…');
  try {
    const photos = await Promise.all(files.map(photoToJpeg));
    const ev = eventSpec(
      id,
      type,
      note,
      visibility,
      ['spent', 'verified'].includes(type) ? recordId : '',
      milestone,
      0,
      photos,
      expenseAmount,
      reference,
    );
    publishEvent(ev);
    q('#care-note').value = '';
    q('#care-photo').value = '';
    q('#care-file-list').textContent = '';
    q('#care-reference').value = '';
    setCareStatus(tr('Saved on this device. Your timeline and impact dashboard are updated.'));
    toast(tr('Demo update published'));
  } catch (err) {
    setCareStatus(err.message || tr('Could not save update.'), true);
  } finally {
    submit.disabled = false;
    submit.firstChild.nodeValue = tr('Publish demo update') + ' →';
  }
});
q('#care-dog').addEventListener('change', () => {
  setCareStatus('');
  refreshCare();
});
q('#care-type').addEventListener('change', () => {
  setCareStatus('');
  refreshCare();
});
q('#care-allocation').addEventListener('change', () => {
  const r = recordById(q('#care-allocation').value);
  if (r && q('#care-type').value === 'spent') {
    q('#care-expense').value = r.amount;
    q('#care-expense').max = r.amount;
  }
});
q('#care-photo').addEventListener('change', () => {
  const files = [...q('#care-photo').files];
  q('#care-file-list').innerHTML = files.map(f => '<span>' + esc(f.name) + '</span>').join('');
  if (files.length > 3) setCareStatus(tr('Select at most three photos.'), true);
  else setCareStatus('');
});
q('#care-view-dog').addEventListener('click', () => openDogMode(q('#care-dog').value, 'public'));
q('#impact-tabs').addEventListener('click', e => {
  const btn = e.target.closest('[data-impact-filter]');
  if (!btn) return;
  impactFilter = btn.dataset.impactFilter;
  markActiveTab(q('#impact-tabs'), btn);
  renderImpact();
});
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.cartKey) {
    change(d.cartKey, Number(d.by));
    return;
  }
  if (d.sponsorDog) {
    sponsor(d.sponsorNeed, d.sponsorDog);
    return;
  }
  if (d.dogView && openedDog) {
    navigate('/dogs/' + openedDog + (d.dogView === 'supporters' ? '?view=supporters' : ''), {
      scroll: false,
    });
    // The tabs were redrawn with the page; keep the focus on the chosen one.
    q('[data-dog-view="' + d.dogView + '"]')?.focus({ preventScroll: true });
    return;
  }
  if (d.allocation) {
    openAllocation(d.allocation);
    return;
  }
  if (d.openDog) {
    openDogMode(d.openDog, 'supporters');
    return;
  }
  if (d.careDog) {
    goCare(d.careDog);
    return;
  }
  if (d.careRecord) {
    const r = recordById(d.careRecord);
    if (r) goCare(r.dog, r);
    return;
  }
});
function resetDemo() {
  cart = {};
  records = copyData(seedRecords);
  careEvents = copyData(seedEvents);
  ledger = freshLedger();
  countPledges();
  persist();
  savedImpact(records, careEvents);
  renderSavedData();
  toast(tr('Local example data reset'));
}
function renderSavedData() {
  renderNeeds();
  renderSummary();
  renderImpact();
  refreshCare();
  renderDogCards();
  refreshDogPage();
  if (routeFor(location.pathname).page === 'badges') renderBadges();
}
/* The caregiver form is rebuilt from the address when the page is drawn again, so a
   language change would otherwise drop what was typed or selected. */
const careFields = [
  'care-dog',
  'care-type',
  'care-milestone',
  'care-allocation',
  'care-note',
  'care-expense',
  'care-reference',
];
function saveCareForm() {
  return Object.fromEntries(careFields.map(id => [id, q('#' + id).value]));
}
function restoreCareForm(saved) {
  for (const id of ['care-dog', 'care-type']) q('#' + id).value = saved[id];
  refreshCare();
  for (const id of careFields.slice(2)) q('#' + id).value = saved[id];
  refreshCare();
}
// Fires only when another tab saves something.
window.addEventListener('storage', e => {
  // A null key means all site data was cleared; treat it like a sign-out.
  const cleared = e.key === null || e.key === undefined;
  if (!cleared && !['pog-impact-v2', 'pog-cart', 'pog-session', 'pog-language'].includes(e.key))
    return;
  if (cleared) {
    records = copyData(seedRecords);
    careEvents = copyData(seedEvents);
    ledger = freshLedger();
    cart = readCart();
    countPledges();
  } else if (e.key === 'pog-impact-v2' || e.key === 'pog-cart') loadSaved();
  const signedOut = !PawsAuth.current();
  const form =
    !signedOut && routeFor(location.pathname).page === 'caregiver' ? saveCareForm() : null;
  if (signedOut) {
    setCareStatus('');
    q('#care-form').reset();
  }
  if (cleared || e.key === 'pog-language') setLanguage(PawsStore.read('pog-language', 'en'), false);
  else renderRoute();
  if (form && routeFor(location.pathname).page === 'caregiver') restoreCareForm(form);
  renderSavedData();
  if (q('#dialog-body').querySelector('[data-action="confirm-pledge"]')) renderCart();
});
