// Lightweight routing and domain smoke tests without browser dependencies.
const vm = require('node:vm'),
  fs = require('node:fs'),
  assert = require('node:assert/strict'),
  path = require('node:path');
const root = path.join(__dirname, '..'),
  html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const nodes = new Map(),
  memory = new Map(),
  events = {};
let focused = null;
function element() {
  return {
    value: '',
    hidden: false,
    innerHTML: '',
    textContent: '',
    style: {},
    dataset: {},
    classList: {
      add() {},
      remove() {},
      toggle() {},
      contains() {
        return false;
      },
    },
    addEventListener(type, fn) {
      this[type] = fn;
    },
    querySelectorAll() {
      return [];
    },
    querySelector() {
      return null;
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    removeAttribute() {},
    attributes: {},
    focus() {
      focused = this;
    },
    reset() {},
    // Layout is measured in a real browser (tests/browser); here every size is zero.
    append() {},
    insertBefore() {},
    contains() {
      return false;
    },
    closest() {
      return null;
    },
    getBoundingClientRect() {
      return { width: 0 };
    },
    clientWidth: 0,
    getAttribute(name) {
      return this.attributes[name] ?? null;
    },
  };
}
for (const m of html.matchAll(/\bid="([^"]+)"/g)) nodes.set('#' + m[1], element());
nodes.set('.navlinks', element());
const sections = [...html.matchAll(/data-pages="([^"]+)"/g)].map(m => ({
  ...element(),
  dataset: { pages: m[1] },
}));
nodes.get('#care-dog').value = 'luna';
nodes.get('#care-type').value = 'photo';
const pageHeading = element();
const document = {
  querySelector: s =>
    s === 'main [data-pages]:not([hidden]) :is(h1, h2)' ? pageHeading : nodes.get(s) || null,
  querySelectorAll: s => (s === '[data-pages]' ? sections : []),
  addEventListener: (t, f) => {
    events[t] ??= [];
    events[t].push(f);
  },
  body: { style: {}, contains: () => true },
  activeElement: null,
  createElement: () => element(),
  documentElement: {},
  createTreeWalker: () => ({ nextNode: () => null }),
};
let current = new URL('https://test.example/');
const location = {
  get href() {
    return current.href;
  },
  get pathname() {
    return current.pathname;
  },
  get search() {
    return current.search;
  },
  get origin() {
    return current.origin;
  },
};
const ctx = vm.createContext({
  document,
  location,
  history: {
    replaceState(a, b, u) {
      current = new URL(u, current.origin);
    },
    pushState(a, b, u) {
      current = new URL(u, current.origin);
    },
  },
  window: {
    scrollTo() {},
    addEventListener(t, f) {
      events['window:' + t] ??= [];
      events['window:' + t].push(f);
    },
  },
  localStorage: {
    getItem: k => memory.get(k) ?? null,
    setItem: (k, v) => memory.set(k, v),
    removeItem: k => memory.delete(k),
  },
  URL,
  URLSearchParams,
  crypto: require('node:crypto').webcrypto,
  console,
  setTimeout: () => 0,
  clearTimeout: () => {},
  NodeFilter: { SHOW_TEXT: 4 },
  ResizeObserver: class {
    observe() {}
  },
  getComputedStyle: () => ({ columnGap: '0px' }),
});
for (const name of [
  'demo-store',
  'lang-ka',
  'lang-ru',
  'i18n',
  'demo-data',
  'ledger',
  'catalog',
  'impact',
  'badges',
  'partners',
  'coupons',
  'vendor/qrcode',
  'my-coupons',
  'partner-desk',
  'partner-scan',
  'settlements',
  'router',
])
  vm.runInContext(fs.readFileSync(path.join(root, 'assets', name + '.js'), 'utf8'), ctx, {
    filename: name + '.js',
  });
const run = s => vm.runInContext(s, ctx);
assert.equal(run('PawsAuth.current()'), null);
run("navigate('/members/badges')");
assert.equal(location.pathname, '/members');
assert.equal(new URL(location.href).searchParams.get('next'), '/members/badges');
assert.equal(run('currentBadges().length'), 0);
run("navigate('/members/impact')");
assert.equal(location.pathname, '/members');
assert.equal(new URL(location.href).searchParams.get('next'), '/members/impact');
assert.equal(run("entriesFor('luna','supporters').some(e=>e.visibility==='supporters')"), false);
run("navigate('/dogs/luna?view=supporters')");
assert.match(nodes.get('#dog-detail-content').innerHTML, /Members-only updates/);
run("PawsAuth.signIn('donor');navigate('/members/impact')");
assert.equal(location.pathname, '/members/impact');
assert.equal(run('myRecords().length'), 3);
run("navigate('/members/badges')");
assert.equal(location.pathname, '/members/badges');
assert.match(nodes.get('#badge-list').innerHTML, /20 kg of dog food/);
assert.match(nodes.get('#badge-list').innerHTML, /2 safe nights for Luna/);
assert.match(nodes.get('#badge-list').innerHTML, /DEMO/);
assert.equal(run("badgePublicUrl(badgeById('foster-luna'))"), 'https://test.example/dogs/luna');
assert.equal(run("achievementsFor({id:'other',role:'donor'},records,careEvents).length"), 0);
assert.equal(
  run(
    "achievementsFor({id:'other',role:'donor'},[{donorId:'other',stage:0,amount:26,units:1,need:'food',dog:'pooled'}],[]).length",
  ),
  0,
);
assert.equal(run("canSeeSupporter('luna')"), true);
assert.equal(run("canSeeSupporter('milo')"), false);
assert.equal(
  run("localPhoto('https://images.pexels.com/photos/9513912/pexels-photo-9513912.jpeg?w=720')"),
  '/assets/photos/luna.webp',
);
assert.equal(run("localPhoto('/assets/photos/milo.jpg')"), '/assets/photos/milo.webp');
assert.equal(
  run("localPhoto('data:image/jpeg;base64,AAAA')"),
  'data:image/jpeg;base64,AAAA',
  'Uploaded photos stay as they are',
);
assert.equal(run("safePhoto('/assets/photos/luna.webp')"), true);
assert.equal(run("safePhoto('https://example.com/photo.jpg')"), false);
run("navigate('/dogs/milo?view=supporters')");
assert.match(nodes.get('#dog-detail-content').innerHTML, /Members-only updates/);
run("add('foster','milo');confirmPledge()");
assert.equal(run('myRecords().length'), 4);
assert.equal(run("canSeeSupporter('milo')"), true);
// A badge counts only money that was really used for the thing it names: a gift that is only
// received does not earn the foster badge yet; once a coupon paid from it is redeemed, it does.
assert.equal(run("currentBadges().some(b=>b.id==='foster-milo')"), false);
assert.ok(run("currentBadges().some(b=>b.id==='supporter')"));
run(`{
  const now = Date.now(), donation = ledger.donations.find(x => x.dog === 'milo' && x.item === 'foster');
  const check = out => { if (!out.ok) throw new Error(out.reason); return out; };
  let out = check(PawsLedger.createRequest(ledger, { id: 'badge-request', dog: 'milo', item: 'foster', requester: 'demo-caregiver-nino', partnerId: 'bramblepaw', price: donation.amount, now }));
  out = check(PawsLedger.approveRequest(out.state, { requestId: 'badge-request', actor: 'demo-coordinator-mariam', now }));
  out = check(PawsLedger.issueCoupon(out.state, { couponId: 'badge-coupon', code: 'BADGETESTCODE2345678', requestId: 'badge-request', partnerId: 'bramblepaw', price: donation.amount, actor: 'demo-coordinator-mariam', now }));
  savedImpact(records, careEvents, out.state);
  loadSaved();
}`);
assert.equal(run("currentBadges().some(b=>b.id==='foster-milo')"), false, 'Reserved is not used');
run(`{
  const out = PawsLedger.redeemCoupon(ledger, { code: 'BADGETESTCODE2345678', partnerId: 'bramblepaw', location: 'bramblepaw-tbilisi', actor: 'partner-test', now: Date.now() });
  if (!out.ok) throw new Error(out.reason);
  savedImpact(records, careEvents, out.state);
  loadSaved();
}`);
assert.ok(run("currentBadges().some(b=>b.id==='foster-milo')"));
run("navigate('/members/caregiver')");
assert.equal(location.pathname, '/members');
run("PawsAuth.signIn('caregiver');navigate('/members/caregiver?dog=milo')");
assert.equal(location.pathname, '/members/caregiver');
assert.equal(nodes.get('#care-dog').value, 'milo');
const before = run('currentBadges().length');
run("publishEvent(eventSpec('milo','photo','Settled in','supporters'))");
assert.equal(run('currentBadges().length'), before);
assert.equal(
  run(
    "achievementsFor({id:'c',role:'caregiver'},[],[{createdBy:'c',dog:'luna',type:'photo',visibility:'supporters',note:'PRIVATE'}]).length",
  ),
  0,
);
assert.equal(
  run(
    "achievementsFor({id:'c',role:'caregiver'},[],[{createdBy:'c',dog:'luna',type:'photo',visibility:'public',note:'SECRET NOTE'}])[0].headline",
  ),
  'I shared care updates for 1 dog',
);
assert.throws(
  () =>
    run(
      "publishEvent(eventSpec('luna','spent','Invoice','supporters','demo-luna-bed',0,0,[],20,'ABC'))",
    ),
  /Only the coordinator/,
);
run(
  "PawsAuth.signIn('coordinator');navigate('/members/caregiver?dog=luna&allocation=demo-luna-bed')",
);
assert.equal(nodes.get('#care-type').value, 'spent');
run(
  "publishEvent(eventSpec('luna','spent','Invoice','supporters','demo-luna-bed',0,0,[],20,'ABC'))",
);
assert.equal(run("recordById('demo-luna-bed').stage"), 2);
run(
  "publishEvent(eventSpec('luna','verified','Placement confirmed','supporters','demo-luna-bed'))",
);
assert.equal(run("recordById('demo-luna-bed').stage"), 3);
assert.ok(run("currentBadges().some(b=>b.id==='coordinator')"));
run("navigate('/members/badges')");
assert.doesNotMatch(nodes.get('#badge-list').innerHTML, /ABC|Placement confirmed/);
assert.equal(run("spentOf(recordById('demo-luna-bed'))"), 20);
run("PawsAuth.signIn('donor');navigate('/members/impact')");
assert.match(nodes.get('#my-updates').innerHTML, /Settled in/);
run("openAllocation('demo-luna-bed')");
assert.match(nodes.get('#dialog-body').innerHTML, /ABC/);
run("PawsAuth.signOut();navigate('/dogs/milo?view=supporters')");
assert.doesNotMatch(nodes.get('#dog-detail-content').innerHTML, /Settled in/);
assert.equal(sections.filter(s => !s.hidden).length, 1);
assert.equal(nodes.get('#badge-list').innerHTML, '');
// Languages: English by default, remembered when changed, with caregiver notes untouched.
assert.equal(document.documentElement.lang, 'en');
run("setLanguage('ru');PawsAuth.signIn('donor');navigate('/members/badges')");
assert.equal(document.documentElement.lang, 'ru');
assert.equal(memory.get('pog-language'), '"ru"');
assert.match(document.title, /^Мои значки/);
assert.match(nodes.get('#badge-list').innerHTML, /2 безопасные ночи \(Луна\)/);
assert.deepEqual(
  [1, 3, 5, 11, 21].map(n => run(`tr('{n} unit|{n} units', { n: ${n} })`)),
  ['1 единица', '3 единицы', '5 единиц', '11 единиц', '21 единица'],
);
run("navigate('/members/impact')");
assert.match(nodes.get('#my-updates').innerHTML, /Settled in</);
run("openAllocation('demo-luna-bed')");
assert.match(nodes.get('#dialog-body').innerHTML, /Расход записан · Одна безопасная ночь/);
run("setLanguage('ka');navigate('/dogs/luna')");
assert.match(nodes.get('#dog-detail-content').innerHTML, /ლუნა: გზა სახლისკენ/);
assert.match(nodes.get('#dog-detail-content').innerHTML, /19 დეკ\. 2026/);
run("setLanguage('unknown')");
assert.equal(document.documentElement.lang, 'en');
assert.match(nodes.get('#dog-detail-content').innerHTML, /Luna’s journey/);
assert.equal(run("tr('{n} unit|{n} units', { n: 1 })"), '1 unit');
run('PawsAuth.signOut()');
// Dog filters follow the demo milestones and donations, and the address keeps the choice.
run("resetDemo();navigate('/dogs')");
const matching = name => run("dogsMatching('" + name + "').join()");
assert.equal(matching('all'), 'luna,milo,sunny');
assert.equal(matching('sponsor'), 'milo,sunny');
assert.equal(matching('foster'), 'luna');
assert.equal(matching('future'), 'sunny');
assert.equal(matching('adopted'), '');
assert.equal(run('currentDogFilter()'), 'all');
run("navigate('/dogs?status=foster')");
assert.equal(run('currentDogFilter()'), 'foster');
assert.equal(nodes.get('#dog-filter-status').textContent, 'Showing 1 of 3 dogs');
run("navigate('/dogs?status=adopted')");
assert.equal(nodes.get('#dog-filter-status').textContent, 'No dogs match this filter right now.');
run("navigate('/dogs?status=constructor')");
assert.equal(run('currentDogFilter()'), 'all');
run("PawsAuth.signIn('donor');add('foster','milo');confirmPledge()");
assert.equal(matching('sponsor'), 'sunny');
run("PawsAuth.signIn('caregiver');publishEvent(eventSpec('milo','milestone','Moved in','public','',2))");
assert.equal(matching('foster'), 'luna,milo');
run('PawsAuth.signOut()');
// A name built into JavaScript is not a dog.
assert.equal(run("routeFor('/dogs/constructor').page"), 'notfound');
// A donation or basket change saved by another tab is kept, not overwritten.
run("resetDemo();PawsAuth.signIn('donor')");
const stored = JSON.parse(memory.get('pog-impact-v2'));
stored.records.push({ ...stored.records[0], id: 'other-tab', sample: false, units: 2, amount: 52 });
memory.set('pog-impact-v2', JSON.stringify(stored));
run("add('exam');confirmPledge()");
const savedIds = JSON.parse(memory.get('pog-impact-v2')).records.map(r => r.id);
assert.ok(savedIds.includes('other-tab'), 'Donation from another tab was lost');
assert.equal(savedIds.length, 5);
assert.equal(run('pledge.food + pledge.exam'), 3);
run("add('exam')");
memory.set('pog-cart', '{"food":1}');
run('confirmPledge()');
assert.equal(run('records.length'), 5, 'A basket changed in another tab must be shown first');
run('confirmPledge()');
assert.equal(run('records.length'), 6);
// When storage is full, either the donation is saved and the basket emptied, or neither.
run("add('exam')");
const setItem = ctx.localStorage.setItem;
ctx.localStorage.setItem = (key, value) => {
  if (key === 'pog-impact-v2') throw new Error('Storage is full');
  setItem(key, value);
};
run('confirmPledge()');
ctx.localStorage.setItem = setItem;
assert.equal(run('records.length'), 6);
assert.equal(memory.get('pog-cart'), '{"exam":1}');
run('confirmPledge()');
assert.equal(run('records.length'), 7);
assert.equal(memory.get('pog-cart'), '{}');
run('resetDemo();PawsAuth.signOut()');
// When storage refuses the write, sign-in shows a message and does not pretend to succeed.
{
  const okSet = ctx.localStorage.setItem;
  ctx.localStorage.setItem = () => {
    throw new Error('Storage is blocked');
  };
  const box = nodes.get('#signin-error');
  box.hidden = true;
  const click = {
    target: { closest: s => (s === '[data-signin]' ? { dataset: { signin: 'donor' } } : null) },
  };
  for (const fn of events.click) fn(click);
  ctx.localStorage.setItem = okSet;
  assert.equal(box.hidden, false);
  assert.match(box.textContent, /does not allow saving data/);
  assert.equal(run('PawsAuth.current()'), null);
  for (const lang of ['ka', 'ru'])
    assert.ok(
      fs
        .readFileSync(path.join(root, 'assets', 'lang-' + lang + '.js'), 'utf8')
        .includes('does not allow saving data'),
    );
}
// Dog cards, dog choices and campaign totals are built from dogConfig and the needs catalog.
run("resetDemo();navigate('/dogs')");
assert.equal(run('Object.keys(dogConfig).join()'), 'luna,milo,sunny');
const cards = () => [...nodes.get('#dog-list').innerHTML.matchAll(/data-dog="([^"]+)"/g)].map(m => m[1]);
assert.deepEqual(cards(), ['luna', 'milo', 'sunny']);
assert.match(nodes.get('#dog-list').innerHTML, /alt="Illustrative mixed-breed dog"/);
assert.match(nodes.get('#dog-list').innerHTML, /2 years · gentle · medium size/);
assert.match(nodes.get('#dog-list').innerHTML, /Next step: Medical readiness/);
assert.match(nodes.get('#care-dog').innerHTML, /<option value="luna">Luna<\/option>/);
// An option written in index.html would stay chosen, instead of the first dog.
assert.match(html, /<select id="care-dog"><\/select>/);
run(
  "dogConfig.rex={name:'Rex <b>',photo:'/assets/photos/milo.webp',alt:'Illustrative tan dog',bio:'1 year · calm · small size',needs:{exam:1},baseStage:1};navigate('/dogs')",
);
assert.deepEqual(cards(), ['luna', 'milo', 'sunny', 'rex']);
assert.match(nodes.get('#dog-list').innerHTML, /<h3>Rex &lt;b&gt;<\/h3>/);
assert.doesNotMatch(nodes.get('#dog-list').innerHTML, /Rex <b>/);
assert.match(nodes.get('#care-dog').innerHTML, /<option value="rex">Rex &lt;b&gt;<\/option>/);
assert.equal(nodes.get('#dog-filter-status').textContent, 'Showing 4 of 4 dogs');
run("setLanguage('ru')");
assert.match(nodes.get('#dog-list').innerHTML, /Пройдено этапов: 2 из 5/);
run("setLanguage('en')");
run('delete dogConfig.rex');
run("navigate('/')");
// Totals: funded units times price in the catalog, plus pledges. The goal is one named value.
const catalogTotal = run('needs.reduce((t, n) => t + n.done * n.usd, 0)');
assert.equal(catalogTotal, 1988);
assert.equal(run('campaignGoal'), 8000);
assert.equal(nodes.get('#total-raised').textContent, '$1,988');
assert.equal(nodes.get('#goal-text').textContent, 'of $8,000 example goal');
assert.equal(nodes.get('#overall-bar').style.width, (1988 / 8000) * 100 + '%');
assert.equal(Number(nodes.get('#safe-count').textContent), 91);
assert.equal(Number(nodes.get('#food-count').textContent), 7);
run("PawsAuth.signIn('donor');add('foster');add('food');confirmPledge()");
assert.equal(nodes.get('#total-raised').textContent, '$' + (1988 + 11 + 26).toLocaleString('en-US'));
assert.equal(nodes.get('#overall-bar').style.width, ((1988 + 37) / 8000) * 100 + '%');
assert.equal(Number(nodes.get('#safe-count').textContent), 92);
assert.equal(Number(nodes.get('#food-count').textContent), 8);
run("setLanguage('ka')");
assert.equal(nodes.get('#goal-text').textContent, 'სანიმუშო მიზანი: $8,000');
run("setLanguage('en');resetDemo();PawsAuth.signOut()");
assert.equal(nodes.get('#total-raised').textContent, '$1,988');
// Keyboard and screen reader support: focus after navigation, skip link and tab state.
{
  const fire = (type, event) => events[type].forEach(fn => fn(event));
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(index, /<body>\s*<a class="skip-link" href="#top">Skip to content<\/a>/);
  // Navigating to another page moves focus to its heading.
  run("resetDemo();navigate('/dogs')");
  focused = null;
  run("navigate('/give')");
  assert.equal(focused, pageHeading);
  assert.equal(pageHeading.attributes.tabindex, '-1');
  // Re-rendering the same page does not move focus.
  focused = null;
  run("setLanguage('ru')");
  run("setLanguage('en')");
  run("navigate('/dogs')");
  focused = null;
  run("navigate('/dogs?status=foster',{scroll:false})");
  assert.equal(focused, null);
  // The skip link moves focus to the content and leaves the address alone.
  const before = location.href;
  let prevented = false;
  fire('click', {
    target: { closest: s => (s === '.skip-link' ? {} : null) },
    preventDefault() {
      prevented = true;
    },
  });
  assert.ok(prevented);
  assert.equal(focused, nodes.get('#top'));
  assert.equal(location.href, before);
  // Each tab group says which item is active, after each change.
  for (const [id, attr, key, other] of [
    ['#need-tabs', 'filter', 'medical', 'all'],
    ['#fame-tabs', 'fame', 'donors', 'volunteers'],
    ['#impact-tabs', 'impactFilter', 'pooled', 'all'],
  ]) {
    const group = nodes.get(id);
    const buttons = [other, key].map(v => ({ ...element(), dataset: { [attr]: v } }));
    group.querySelectorAll = () => buttons;
    const click = { target: { closest: () => buttons[1] } };
    group.click(click);
    assert.deepEqual(
      buttons.map(b => b.attributes['aria-pressed']),
      ['false', 'true'],
      id + ' must expose the active tab',
    );
  }
  assert.match(index, /id="need-tabs" role="group"/);
  assert.match(index, /id="impact-tabs" role="group" aria-label="Filter contributions"/);
  assert.match(index, /id="fame-tabs" role="group" aria-label="Filter Hall of Fame"/);
  for (const id of ['need-tabs', 'impact-tabs', 'fame-tabs']) {
    const group = index.match(new RegExp('id="' + id + '".*?</div>'))[0];
    const states = [...group.matchAll(/class="tab( active)?"[^>]*aria-pressed="(\w+)"/g)];
    assert.ok(states.length >= 3);
    for (const [, active, pressed] of states) assert.equal(pressed, active ? 'true' : 'false');
  }
  run("navigate('/dogs/luna')");
  assert.match(nodes.get('#dog-detail-content').innerHTML, /data-dog-view="public"[^>]*>/);
  assert.match(
    nodes.get('#dog-detail-content').innerHTML,
    /aria-pressed="true" data-dog-view="public"/,
  );
  assert.match(
    nodes.get('#dog-detail-content').innerHTML,
    /aria-pressed="false" data-dog-view="supporters"/,
  );
  // Switching the timeline view redraws the tabs, so the focus returns to the chosen one.
  const viewTab = element();
  nodes.set('[data-dog-view="supporters"]', viewTab);
  const chosen = { dataset: { dogView: 'supporters' } };
  fire('click', { target: { closest: s => (s === 'button' ? chosen : null) } });
  assert.equal(new URL(location.href).search, '?view=supporters');
  assert.equal(focused, viewTab);
  for (const lang of ['ka', 'ru']) {
    const text = fs.readFileSync(path.join(root, 'assets', 'lang-' + lang + '.js'), 'utf8');
    for (const key of ['Skip to content', 'Filter contributions', 'Filter Hall of Fame', 'Timeline view'])
      assert.ok(text.includes("'" + key + "':"), lang + ' lacks ' + key);
  }
}
// Role, language and caregiver form text follow changes made in another tab.
{
  const fire = key => events['window:storage'].forEach(f => f({ key }));
  const here = () => location.pathname;
  run("resetDemo();PawsAuth.signIn('caregiver');navigate('/members/caregiver')");
  nodes.get('#care-note').value = 'Ate well today';
  nodes.get('#care-type').value = 'need';
  nodes.get('#care-reference').value = 'Invoice 40';
  // Language changed in another tab.
  memory.set('pog-language', '"ka"');
  fire('pog-language');
  assert.equal(run('language'), 'ka');
  assert.equal(here(), '/members/caregiver');
  assert.equal(nodes.get('#care-note').value, 'Ate well today');
  assert.equal(nodes.get('#care-type').value, 'need');
  assert.equal(nodes.get('#care-reference').value, 'Invoice 40');
  // Language changed in this tab.
  run("setLanguage('ru')");
  assert.equal(run('language'), 'ru');
  assert.equal(nodes.get('#care-note').value, 'Ate well today');
  assert.equal(nodes.get('#care-type').value, 'need');
  // Role change to one that may not open the page.
  memory.set('pog-session', '"donor"');
  fire('pog-session');
  assert.equal(here(), '/members');
  assert.equal(new URL(location.href).searchParams.get('next'), '/members/caregiver');
  // Role change that keeps the page.
  run("PawsAuth.signIn('caregiver');navigate('/members/caregiver')");
  memory.set('pog-session', '"coordinator"');
  fire('pog-session');
  assert.equal(here(), '/members/caregiver');
  // Sign-out in another tab.
  memory.delete('pog-session');
  fire('pog-session');
  assert.equal(here(), '/members');
  // Clearing all site data is handled like a sign-out.
  run("PawsAuth.signIn('caregiver');navigate('/members/caregiver')");
  memory.clear();
  fire(null);
  assert.equal(here(), '/members');
  assert.equal(run('language'), 'en');
  run('resetDemo();PawsAuth.signOut()');
}
// Values rendered into the page are escaped, so injected markup stays inert text.
const payload = '<img src=x onerror=alert(1)>';
run(
  'fame.volunteers.rows.push([' +
    JSON.stringify(payload) +
    ",'x','y']);fameTab='volunteers';renderFame()",
);
assert.doesNotMatch(nodes.get('#fame-list').innerHTML, /<img/);
assert.match(nodes.get('#fame-list').innerHTML, /&lt;img src=x/);
run('needs[0].name=' + JSON.stringify(payload) + ";filter='all';renderNeeds()");
assert.doesNotMatch(nodes.get('#need-list').innerHTML, /<img/);
run('dogConfig.luna.bio=' + JSON.stringify(payload) + ";navigate('/dogs/luna')");
assert.doesNotMatch(nodes.get('#dog-detail-content').innerHTML, /<img src=x/);
// The "More" navigation button is translated; the five public links stay in index.html.
run("setLanguage('ka')");
assert.equal(nodes.get('.navlinks').querySelector('button'), null);
assert.equal(run("tr('More')"), 'მეტი');
run("setLanguage('ru')");
assert.equal(run("tr('More')"), 'Ещё');
run("setLanguage('en')");
assert.equal(run("tr('More')"), 'More');
assert.equal((html.match(/<nav class="navlinks"[^>]*>(.*?)<\/nav>/)[1].match(/<a /g) || []).length, 6);
assert.match(html, /<nav class="navlinks"[^>]*>.*<a href="\/partners">Partners<\/a>/);
// Catalog prices are tetri; the GEL text and (for new items) USD are made from them.
assert.equal(run('planningRate'), 2.7);
assert.equal(
  run("needs.every(n => Number.isInteger(n.price) && n.price > 0 && n.gel === gelLabel(n.price, n.per))"),
  true,
);
assert.equal(
  run("needs.map(n => n.id + ':' + n.price + ':' + n.usd + ':' + n.gel).slice(0, 6).join()"),
  'food:7000:26:70 GEL / bag,foster:3000:11:30 GEL / night,exam:4000:15:40 GEL / visit,chip:4500:17:45 GEL / chip,passport:1500:6:15 GEL / passport,neuter:20000:75:200 GEL / procedure',
);
for (const id of ['leash', 'deworm', 'flea', 'toy', 'trainer']) {
  assert.equal(run(`needById('${id}').usd`), Math.round(run(`needById('${id}').price`) / 100 / 2.7), id);
  assert.equal(run(`needById('${id}').done`), 0, id);
}
assert.equal(run("needs.map(n => n.id + ':' + n.kind).join()").includes('trainer:service'), true);
assert.equal(run("needs.every(n => n.kind === 'product' || n.kind === 'service')"), true);
// Providers: who provides what, at which agreed price.
assert.equal(run("partners.map(p => p.id + ':' + p.locations.length).join()"), 'bramblepaw:3,fernhollow:1,quillon:1');
assert.equal(
  run("needs.filter(n => n.providers.length).map(n => n.id + '@' + n.providers.map(p => p.partner + '=' + p.price)).join()"),
  'food@bramblepaw=7000,exam@fernhollow=4000,leash@bramblepaw=2500,deworm@bramblepaw=1800,flea@bramblepaw=3500,toy@bramblepaw=1200,trainer@quillon=6000',
);
assert.equal(run("needs.every(n => n.providers.every(p => partners.some(x => x.id === p.partner) && Number.isInteger(p.price)))"), true);
assert.equal(run("needById('foster').providers.length"), 0);
// New items are on /give with a filter, and dogs need some of them.
run("navigate('/give');filter='supplies';renderNeeds()");
assert.match(nodes.get('#need-list').innerHTML, /A leash/);
assert.match(nodes.get('#need-list').innerHTML, /A trainer visit/);
assert.doesNotMatch(nodes.get('#need-list').innerHTML, /A vet check/);
assert.match(html, /data-filter="supplies"/);
run("filter='all';renderNeeds()");
assert.match(nodes.get('#need-list').innerHTML, /Flea and tick treatment/);
assert.ok(run("Object.values(dogConfig).some(d => d.needs.leash || d.needs.trainer)"));
// The partners page lists partners, places and items, and explains the coupon in three steps.
run("navigate('/partners')");
assert.equal(location.pathname, '/partners');
const partnerHtml = nodes.get('#partner-list').innerHTML;
for (const text of ['Bramblepaw Pet Shops', 'Fernhollow Vet Clinic', 'Quillon Dog Training', 'Kutaisi', 'Batumi', 'A leash', 'Product', 'Service', '70 GEL'])
  assert.ok(partnerHtml.includes(text), text);
assert.equal((html.match(/<li>/g) || []).length >= 3, true);
assert.match(html, /id="partners" data-pages="partners"/);
run("setLanguage('ru')");
assert.match(nodes.get('#partner-list').innerHTML, /Тбилиси/);
assert.match(nodes.get('#partner-list').innerHTML, /70 лари/);
run("setLanguage('ka')");
assert.match(nodes.get('#partner-list').innerHTML, /თბილისი/);
run("setLanguage('en');navigate('/')");
// The ledger is the source for new donations; the old records keep their own status.
{
  const saved = () => JSON.parse(memory.get('pog-impact-v2'));
  const examples = () => run('ledger.donations.map(d => d.id + ":" + d.example).join()');
  run("resetDemo();PawsAuth.signIn('donor')");
  // Example donations are in the ledger from the start, marked, and saved with the data.
  assert.equal(run('ledger.donations.length'), 3);
  assert.equal(run('ledger.donations.every(d => d.example === true)'), true);
  assert.equal(run('PawsLedger.isSound(ledger)'), true);
  assert.equal(saved().ledger.donations.length, 3);
  const totalBefore = nodes.get('#total-raised').textContent;
  run("add('chip','luna');add('foster','luna');add('foster','luna');add('food');confirmPledge()");
  // One ledger donation per unit, with the item's price in tetri, the rate and the purpose.
  const mine = JSON.parse(run('JSON.stringify(ledger.donations.filter(d => !d.example))'));
  assert.deepEqual(
    mine.map(d => [d.dog, d.item, d.amount, d.usd, d.rate, d.donor, d.example, d.spent]),
    [
      ['luna', 'chip', 4500, 17, 2.7, 'demo-donor-alex', false, 0],
      ['luna', 'foster', 3000, 11, 2.7, 'demo-donor-alex', false, 0],
      ['luna', 'foster', 3000, 11, 2.7, 'demo-donor-alex', false, 0],
      [null, 'food', 7000, 26, 2.7, 'demo-donor-alex', false, 0],
    ],
  );
  assert.equal(run('PawsLedger.isSound(ledger)'), true);
  assert.equal(saved().ledger.donations.length, 7);
  assert.equal(saved().ledger.history.length, 7);
  // What the donor sees is the same as before: dollars, units and the Allocated status.
  const added = run('records.filter(r => !r.sample).map(r => r.need + ":" + r.dog + ":" + r.units + ":" + r.amount + ":" + r.stage).join()');
  assert.equal(added, 'chip:luna:1:17:1,foster:luna:2:22:1,food:pooled:1:26:1');
  assert.equal(nodes.get('#total-raised').textContent, '$' + (1988 + 17 + 22 + 26).toLocaleString('en-US'));
  assert.notEqual(totalBefore, nodes.get('#total-raised').textContent);
  assert.equal(run('pledge.foster + pledge.chip + pledge.food'), 4);
  assert.equal(run("dogFunded('luna', 'foster')"), 2 + 2);
  // The derived status is not stored; the link to the ledger donations is.
  const stored = saved().records.filter(r => !r.sample);
  assert.equal(stored.every(r => !('stage' in r) && !('spentAmount' in r) && r.ledgerIds.length === r.units), true);
  assert.ok(saved().records.filter(r => r.sample).every(r => 'stage' in r && !('ledgerIds' in r)));
  // Status follows the ledger: one unit of two spent is still Allocated, both spent is Spent.
  const foster = run("records.find(r => r.need === 'foster' && !r.sample)");
  const spend = (id, by) => {
    const s = saved();
    s.ledger.donations.find(d => d.id === id).spent = by;
    memory.set('pog-impact-v2', JSON.stringify(s));
    run('loadSaved()');
  };
  spend(foster.ledgerIds[0], 3000);
  assert.equal(run(`[recordById('${foster.id}').stage, recordById('${foster.id}').spentAmount].join()`), '1,11');
  spend(foster.ledgerIds[1], 3000);
  assert.equal(run(`[recordById('${foster.id}').stage, recordById('${foster.id}').spentAmount].join()`), '2,22');
  assert.equal(run('myRecords().length'), 6);
  assert.ok(!('stage' in saved().records.find(r => r.id === foster.id)));
  // A donation whose ledger entries are missing still shows as Allocated.
  spend(foster.ledgerIds[0], 0);
  const s2 = saved();
  s2.ledger.donations = s2.ledger.donations.filter(d => !foster.ledgerIds.includes(d.id));
  memory.set('pog-impact-v2', JSON.stringify(s2));
  run('loadSaved()');
  assert.equal(run(`recordById('${foster.id}').stage`), 1);
  // Money of ledger donations cannot also be spent by the old expense form.
  run("resetDemo();add('foster','milo');confirmPledge()");
  const fresh = run("records.at(-1).id");
  run("PawsAuth.signIn('coordinator')");
  nodes.get('#care-dog').value = 'milo';
  nodes.get('#care-type').value = 'spent';
  run('refreshCare()');
  assert.doesNotMatch(nodes.get('#care-allocation').innerHTML, new RegExp(fresh));
  nodes.get('#care-dog').value = 'luna';
  run('refreshCare()');
  assert.match(nodes.get('#care-allocation').innerHTML, /demo-luna-bed/, 'Examples keep the old form');
  assert.throws(
    () => run(`publishEvent(eventSpec('milo','spent','Invoice','supporters','${fresh}',0,0,[],20,'X'))`),
    /correct stage/,
  );
  assert.equal(run(`recordById('${fresh}').stage`), 1);
  nodes.get('#care-dog').value = 'luna';
  nodes.get('#care-type').value = 'photo';
  run('refreshCare()');
  // Donations saved by the earlier version (no ledger at all) stay visible and use the old form.
  const old = saved();
  delete old.ledger;
  old.records = old.records.filter(r => r.sample);
  old.records.push({ id: 'old-luna', dog: 'luna', need: 'foster', units: 1, amount: 11, stage: 1, sample: false, donorId: 'demo-donor-alex', at: '2026-12-20T09:00:00Z' });
  memory.set('pog-impact-v2', JSON.stringify(old));
  run('loadSaved()');
  assert.equal(run("recordById('old-luna').stage"), 1);
  assert.equal(run('ledger.donations.length'), 3, 'No ledger saved: examples only');
  run("PawsAuth.signIn('donor')");
  assert.equal(run('myRecords().some(r => r.id === "old-luna")'), true);
  run("PawsAuth.signIn('coordinator')");
  nodes.get('#care-dog').value = 'luna';
  nodes.get('#care-type').value = 'spent';
  run('refreshCare()');
  assert.match(nodes.get('#care-allocation').innerHTML, /old-luna/);
  run("publishEvent(eventSpec('luna','spent','Invoice','supporters','old-luna',0,0,[],10,'OLD'))");
  assert.equal(run("recordById('old-luna').stage"), 2);
  assert.equal(saved().ledger.donations.length, 3);
  nodes.get('#care-type').value = 'photo';
  run('refreshCare()');
  // A damaged saved ledger is replaced by the example data; the site does not fail.
  run("resetDemo();PawsAuth.signIn('donor');add('chip','luna');confirmPledge()");
  const keep = run("records.at(-1).id");
  for (const damaged of ['text', 7, [], { donations: 'x' }, { donations: [], requests: [], coupons: [], expenses: [], settlements: [] }, { donations: [{ id: 'z', dog: null, item: null, amount: 100, moved: 0, reserved: 0, spent: 200, bReserved: 0, bSpent: 0 }], requests: [], coupons: [], expenses: [], settlements: [], history: [] }]) {
    const s = saved();
    s.ledger = damaged;
    memory.set('pog-impact-v2', JSON.stringify(s));
    run('loadSaved();renderSavedData()');
    assert.equal(examples(), 'example-ledger-food:true,example-ledger-milo-trainer:true,example-ledger-general:true', JSON.stringify(damaged));
    assert.equal(run(`recordById('${keep}').stage`), 1);
    assert.equal(run('myRecords().length'), 4);
  }
  // Donating still works after that, and the ledger is saved again.
  run("add('exam','milo');confirmPledge()");
  assert.equal(saved().ledger.donations.length, 4);
  assert.equal(run('PawsLedger.isSound(PawsStore.read("pog-impact-v2").ledger)'), true);
  // A ledger donation made in another tab is kept, not overwritten.
  run('resetDemo()');
  const theirs = saved();
  theirs.ledger.donations.push({ ...theirs.ledger.donations[0], id: 'other-tab' });
  memory.set('pog-impact-v2', JSON.stringify(theirs));
  run("add('exam');confirmPledge()");
  assert.ok(saved().ledger.donations.some(d => d.id === 'other-tab'), 'Ledger donation from another tab was lost');
  assert.equal(saved().ledger.donations.length, 5);
  // The same basket is never donated twice, and when storage is full nothing changes.
  const count = () => saved().ledger.donations.length;
  const n = count();
  run("add('exam')");
  const setItem = ctx.localStorage.setItem;
  ctx.localStorage.setItem = (key, value) => {
    if (key === 'pog-impact-v2') throw new Error('Storage is full');
    setItem(key, value);
  };
  run('confirmPledge()');
  ctx.localStorage.setItem = setItem;
  assert.equal(count(), n, 'A donation that could not be saved must not reach the ledger');
  assert.equal(run('ledger.donations.length'), n, 'Nor the ledger in this tab');
  assert.equal(memory.get('pog-cart'), '{"exam":1}');
  run('confirmPledge()');
  assert.equal(count(), n + 1);
  run('confirmPledge()');
  assert.equal(count(), n + 1, 'The same basket is not donated twice');
  // Reset demo clears the ledger back to the examples, here and in the saved data.
  run('resetDemo()');
  assert.equal(examples(), 'example-ledger-food:true,example-ledger-milo-trainer:true,example-ledger-general:true');
  assert.equal(saved().ledger.donations.length, 3);
  assert.equal(saved().ledger.history.length, 3);
  // Clearing all site data does the same in another tab.
  run("PawsAuth.signIn('donor');add('exam');confirmPledge()");
  assert.equal(run('ledger.donations.length'), 4);
  memory.clear();
  events['window:storage'].forEach(f => f({ key: null }));
  assert.equal(run('ledger.donations.length'), 3);
  run('resetDemo();PawsAuth.signOut()');
}
// Giving to a dog, any amount, or days of food.
{
  const saved = () => JSON.parse(memory.get('pog-impact-v2'));
  const mineRecords = () =>
    JSON.parse(run('JSON.stringify(records.filter(r => !r.sample))')).map(r => [r.dog, r.purpose, r.units, r.amount].join(':'));
  const mineDonations = () =>
    JSON.parse(run('JSON.stringify(ledger.donations.filter(d => !d.example))')).map(d =>
      [d.dog, d.item, d.part ?? '-', d.amount, d.usd, d.rate].map(String).join(':'),
    );
  const basket = () => {
    run('renderCart()');
    return nodes.get('#dialog-body').innerHTML;
  };
  // A form with an amount field, as the page has it.
  const field = { value: '', attributes: {}, setAttribute(n, v) { this.attributes[n] = v; }, removeAttribute(n) { delete this.attributes[n]; }, focus() {} };
  const message = { textContent: '' };
  const gel = { textContent: '' };
  const form = (who) => ({
    dataset: { giftForm: who },
    querySelector: s => (s === 'input' ? field : s === '.form-status' ? message : gel),
  });
  const send = (type, who, value) => {
    field.value = value;
    const f = form(who);
    events[type].forEach(fn => fn({ target: { closest: () => f }, preventDefault() {} }));
  };
  run("resetDemo();PawsAuth.signIn('donor')");

  // Amounts: zero, negative, text, decimals and very large amounts are refused with a message.
  const refused = {
    '': 'Enter an amount in US dollars.',
    '   ': 'Enter an amount in US dollars.',
    abc: 'The amount must be a number, for example 10.',
    '1e3': 'The amount must be a number, for example 10.',
    '12abc': 'The amount must be a number, for example 10.',
    0: 'The amount must be more than zero.',
    '0.00': 'The amount must be more than zero.',
    '-5': 'The amount must be more than zero.',
    '12.5': 'Enter a whole number of dollars, for example 10.',
    10001: 'That amount is too large. The most you can give at once is $10,000.',
    '99999999999999999999999': 'That amount is too large. The most you can give at once is $10,000.',
  };
  for (const [value, text] of Object.entries(refused)) {
    message.textContent = '';
    send('submit', 'luna', value);
    assert.equal(message.textContent, text, JSON.stringify(value));
    assert.equal(field.attributes['aria-invalid'], 'true');
    assert.equal(run('Object.keys(cart).length'), 0, 'Nothing is added for ' + JSON.stringify(value));
  }
  assert.equal(run("[' 10 ', '10.00', '10000'].map(t => PawsLedger.parseUsd(t).usd).join()"), '10,10,10000');
  // The lari amount appears beside the dollars.
  send('input', 'luna', '10');
  assert.equal(gel.textContent, '27 GEL');
  send('input', 'luna', 'x');
  assert.equal(gel.textContent, '');
  // A valid amount goes to the basket; the basket never holds more than the largest gift.
  send('submit', 'luna', '40');
  assert.equal(message.textContent, '');
  assert.equal(field.value, '');
  assert.equal(run("cart['gift:luna']"), 40);
  run("cart['gift:luna'] = 9995; persist()");
  send('submit', 'luna', '10');
  assert.match(message.textContent, /too large/);
  assert.equal(run("cart['gift:luna']"), 9995);
  assert.equal(run("addGift('nobody', 5)"), undefined);
  assert.equal(run("'gift:nobody' in cart"), false);
  run("cart = {}; persist()");

  // Any amount for a dog and for the general fund.
  const supportBefore = run("dogSupport('luna')");
  assert.equal(run("addGift('luna', 25)"), '');
  assert.equal(run("addGift('pooled', 10)"), '');
  assert.equal(run('cartSum()'), 35);
  assert.equal(run('cartRows().map(r => r.tetri).join()'), '6750,2700');
  const html1 = basket();
  for (const text of ['A gift for Luna', '$25 · 67.50 GEL', 'A gift to the general fund', '$10 · 27 GEL', 'The coordinator decides how to use this gift.'])
    assert.ok(html1.includes(text), text);
  run('confirmPledge()');
  assert.deepEqual(mineRecords(), ['luna:dog:1:25', 'pooled:general:1:10']);
  assert.deepEqual(mineDonations(), ['luna:null:-:6750:25:2.7', 'null:null:-:2700:10:2.7']);
  assert.equal(run('PawsLedger.isSound(ledger)'), true);
  assert.equal(saved().ledger.donations.length, 5);
  assert.equal(run('Object.keys(pledge).length'), 0, 'Gifts of an amount are not units of a need');
  assert.equal(run("dogSupport('luna')"), supportBefore + 25);
  const done = nodes.get('#dialog-body').innerHTML;
  for (const text of ['A gift for Luna ($25)', 'A gift to the general fund ($10)', 'The coordinator decides how to use this gift.'])
    assert.ok(done.includes(text), text);
  run("impactFilter = 'all';navigate('/members/impact')");
  const impactHtml = nodes.get('#my-allocations').innerHTML;
  for (const text of ['A gift for Luna', 'A gift to the general fund', 'Any amount, no item chosen'])
    assert.ok(impactHtml.includes(text), text);
  assert.equal(nodes.get('#my-dogs').textContent, 1);
  run("openAllocation(records.at(-1).id)");
  assert.match(nodes.get('#dialog-body').innerHTML, /Held in the general fund/);
  run("setLanguage('ru');navigate('/members/impact')");
  assert.match(nodes.get('#my-allocations').innerHTML, /Пожертвование в общий фонд/);
  run("setLanguage('ka');navigate('/members/impact')");
  assert.match(nodes.get('#my-allocations').innerHTML, /შემოწირულობა ზოგად ფონდს/);
  run("setLanguage('en')");
  // The dog's timeline records the gift for that dog only.
  assert.ok(run("careEvents.some(e => e.type === 'allocation' && e.dog === 'luna' && recordById(e.allocation)?.purpose === 'dog')"));
  assert.match(run("eventNote(careEvents.find(e => e.type === 'allocation' && recordById(e.allocation)?.purpose === 'dog'))"), /A gift for Luna/);

  // Days of food for the shared need take bags away from what is left to fund, and a bag they
  // cover in full counts as funded.
  run('resetDemo()');
  const bagsLeft = run("availableUnits('pooled', 'food')");
  const bagsFunded = run("fundedUnits(needById('food'))");
  run("cart['day:pooled'] = 1;persist();confirmPledge()");
  assert.equal(run("availableUnits('pooled', 'food')"), bagsLeft - 1, 'A started bag is not sold twice');
  assert.equal(run("fundedUnits(needById('food'))"), bagsFunded);
  run("cart['day:pooled'] = 19;persist();confirmPledge()");
  assert.equal(run("availableUnits('pooled', 'food')"), bagsLeft - 1);
  assert.equal(run("fundedUnits(needById('food'))"), bagsFunded + 1);
  assert.equal(nodes.get('#food-count').textContent, bagsFunded + 1);

  // One day of food: 3.50 GEL each, for a dog or for the shared need.
  run('resetDemo()');
  assert.equal(run('PawsLedger.DAY_OF_FOOD * PawsLedger.DAYS_PER_BAG'), 7000);
  run("addDay('luna');addDay('luna');addDay('luna');addDay('pooled')");
  assert.equal(run('cartRows().map(r => r.purpose + ":" + r.units + ":" + r.tetri).join()'), 'day:3:1050,day:1:350');
  const html2 = basket();
  assert.ok(html2.includes('3 days of food for Luna'));
  assert.ok(html2.includes('1 day of food for the shared food need'));
  assert.doesNotMatch(html2, /The rest/, 'Nothing is left over');
  run('confirmPledge()');
  assert.deepEqual(mineDonations(), ['luna:food:day:1050:4:2.7', 'null:food:day:350:1:2.7']);
  assert.equal(run("PawsLedger.foodFunded(ledger, 'luna')"), 1050);
  assert.equal(run('PawsLedger.foodFunded(ledger, null)'), 350);
  assert.equal(run('Object.keys(pledge).length'), 0, 'Days of food are not whole bags');
  run("navigate('/dogs/luna')");
  const dogHtml = nodes.get('#dog-detail-content').innerHTML;
  assert.ok(dogHtml.includes('3 of 20 days of food toward the next bag'));
  assert.ok(dogHtml.includes('data-gift-form="luna"'));
  assert.ok(dogHtml.includes('data-action="add-day" data-dog="luna"'));
  assert.ok(dogHtml.includes('Give any amount to Luna'));
  run('renderNeeds()');
  assert.ok(nodes.get('#need-list').innerHTML.includes('1 of 20 days of food toward the next bag'));
  assert.ok(nodes.get('#need-list').innerHTML.includes('data-action="add-day" data-dog="pooled"'));
  assert.equal(saved().ledger.donations.filter(d => d.part === 'day').length, 2);
  assert.equal(run('PawsLedger.isSound(ledger)'), true);

  // A gift larger than what is still needed is split before confirmation. For a dog, the rest
  // stays with the dog.
  run("cart['day:luna'] = 25; persist()");
  assert.equal(run("dayNeeded('luna')"), 5950);
  assert.deepEqual(
    JSON.parse(run("JSON.stringify(giftPieces(cartRows()[0]))")),
    [
      { dog: 'luna', item: 'food', amount: 5950, usd: 22 },
      { dog: 'luna', item: null, amount: 2800, usd: 10 },
    ],
  );
  const html3 = basket();
  assert.ok(html3.includes('$22 · 59.50 GEL goes to the food need.'));
  assert.ok(html3.includes('The rest, $10 · 28 GEL, goes to Luna.'));
  run('confirmPledge()');
  assert.deepEqual(mineRecords().slice(-2), ['luna:day:17:22', 'luna:dog:1:10']);
  assert.deepEqual(mineDonations().slice(-2), ['luna:food:day:5950:22:2.7', 'luna:null:-:2800:10:2.7']);
  assert.equal(run("PawsLedger.foodFunded(ledger, 'luna')"), 7000);
  run("navigate('/dogs/luna')");
  assert.ok(nodes.get('#dog-detail-content').innerHTML.includes('0 of 20 days of food toward the next bag · 1 bag covered'));
  // For the shared need, the rest goes to the general fund.
  assert.equal(run("dayNeeded('pooled')"), (11 - 7) * 7000 - 350);
  run("cart['day:pooled'] = 100; persist()");
  assert.deepEqual(
    JSON.parse(run("JSON.stringify(giftPieces(cartRows()[0]))")),
    [
      { dog: null, item: 'food', amount: 27650, usd: 102 },
      { dog: null, item: null, amount: 7350, usd: 28 },
    ],
  );
  const html4 = basket();
  assert.ok(html4.includes('$102 · 276.50 GEL goes to the food need.'));
  assert.ok(html4.includes('The rest, $28 · 73.50 GEL, goes to the general fund.'));
  run('confirmPledge()');
  assert.deepEqual(mineRecords().slice(-2), ['pooled:day:79:102', 'pooled:general:1:28']);
  assert.equal(run('PawsLedger.foodFunded(ledger, null)'), 28000);
  // Once the need is covered, the whole gift goes to the general fund.
  assert.equal(run("dayNeeded('pooled')"), 0);
  run("cart['day:pooled'] = 5; persist()");
  const html5 = basket();
  assert.ok(html5.includes('This food need is already covered.'));
  assert.ok(html5.includes('The rest, $6 · 17.50 GEL, goes to the general fund.'));
  run('confirmPledge()');
  assert.deepEqual(mineRecords().slice(-1), ['pooled:general:1:6']);
  assert.equal(run('PawsLedger.foodFunded(ledger, null)'), 28000);
  assert.equal(run('PawsLedger.isSound(ledger)'), true);
  // The days in the basket can be changed and removed; an amount can only be removed.
  run("addDay('milo');addDay('milo');addGift('milo', 5)");
  run("change('day:milo', -1)");
  assert.equal(run("cart['day:milo']"), 1);
  run("change('day:milo', 1);change('gift:milo', 1)");
  assert.equal(run("cart['day:milo']"), 2);
  assert.equal(run("'gift:milo' in cart"), true, 'An amount cannot be counted up');
  run("change('gift:milo', -1);change('day:milo', -1);change('day:milo', -1)");
  assert.equal(run('Object.keys(cart).length'), 0);
  // A damaged basket line is ignored.
  run("cart = { 'gift:nobody': 5, 'day:nobody': 2, 'gift:luna': 'x' }; persist()");
  assert.equal(run('cartRows().length'), 0);
  run("cart = {}; persist()");

  // Badges count the new kinds.
  const headlines = records =>
    run(`achievementsFor({id:'x',role:'donor'},${JSON.stringify(records)},[]).map(b => b.headline + ' | ' + b.detail).join('\\n')`);
  const base = { donorId: 'x', stage: 1, amount: 4, units: 1, dog: 'luna' };
  assert.equal(headlines([{ ...base, need: 'gift', purpose: 'dog' }]), 'I support Georgia’s street dogs | Every contribution helps make rescue possible.');
  assert.match(headlines([{ ...base, dog: 'pooled', need: 'gift', purpose: 'general' }]), /^I support Georgia/);
  assert.match(headlines([{ ...base, need: 'food-day', purpose: 'day', units: 40 }]), /I sponsored 40 kg of dog food \| 40 days of food funded in the demo\./);
  assert.match(
    headlines([{ ...base, dog: 'pooled', need: 'food', units: 1 }, { ...base, need: 'food-day', purpose: 'day', units: 10 }]),
    /I sponsored 30 kg of dog food \| 1 bag of food funded in the demo\. 10 days of food funded in the demo\./,
  );
  assert.doesNotMatch(headlines([{ ...base, need: 'gift', purpose: 'dog' }]), /safe night|veterinary|journey/);
  run('resetDemo();PawsAuth.signOut()');
}
// The page for giving any amount.
assert.match(html, /id="give-any" data-pages="give"/);
assert.match(html, /data-gift-form="pooled"/);
assert.match(html, /The coordinator decides how to use this gift\./);
// Requests for help, coupons, the coordinator desk, and two tabs that share the same data.
{
  const saved = () => JSON.parse(memory.get('pog-impact-v2')).ledger;
  const mine = () => run('JSON.stringify(ledger)');
  const asCaregiver = () => run("PawsAuth.signIn('caregiver')");
  const asCoordinator = () => run("PawsAuth.signIn('coordinator')");
  const submit = (id, extra = {}) => nodes.get(id).submit({ preventDefault() {}, ...extra });
  const request = (dog, offer, reason) =>
    run(`createHelpRequest(${JSON.stringify({ dog, offer, reason })})`);
  const reserved = () => saved().donations.reduce((t, d) => t + d.reserved + d.bReserved, 0);
  // An earlier check put markup into the first item's name; the real name is needed here.
  run("needs[0].name = 'A bag of food'");
  run('resetDemo()');

  // Who may open the pages. The caregiver studio now sends a request for help to its own page.
  asCaregiver();
  run("navigate('/members/coordinator')");
  assert.equal(location.pathname, '/members', 'A caregiver cannot open the coordinator desk');
  assert.equal(new URL(location.href).searchParams.get('next'), '/members/coordinator');
  run("navigate('/members/requests?dog=milo')");
  assert.equal(location.pathname, '/members/requests');
  assert.equal(nodes.get('#request-dog').value, 'milo');
  assert.match(nodes.get('#request-dog').innerHTML, /value="luna"/);
  assert.match(
    nodes.get('#request-item').innerHTML,
    /value="trainer\|quillon"[^>]*>A trainer visit · Quillon Dog Training · 60 GEL</,
  );
  nodes.get('#request-item').value = 'trainer|quillon';
  nodes.get('#request-item').change();
  assert.equal(nodes.get('#request-price').textContent, 'Price: 60 GEL at Quillon Dog Training');
  nodes.get('#care-photo').files = [];
  nodes.set('input[name=visibility]:checked', { value: 'public' });
  nodes.get('#care-dog').value = 'luna';
  nodes.get('#care-type').value = 'need';
  nodes.get('#care-form').submit({ preventDefault() {} });
  assert.equal(location.pathname, '/members/requests');
  assert.equal(new URL(location.href).searchParams.get('dog'), 'luna');
  assert.equal(run('careEvents.some(e => e.type === "need")'), false, 'No timeline entry any more');
  nodes.get('#care-type').value = 'photo';

  // A request needs a dog, an item from a partner and a reason.
  nodes.get('#request-dog').value = 'luna';
  nodes.get('#request-item').value = 'food|bramblepaw';
  nodes.get('#request-reason').value = '   ';
  submit('#request-form');
  assert.equal(nodes.get('#request-status').textContent, 'Write why this is needed.');
  assert.equal(saved().requests.length, 0);
  nodes.get('#request-item').value = 'nothing|nobody';
  nodes.get('#request-reason').value = 'Luna has no food';
  submit('#request-form');
  assert.equal(nodes.get('#request-status').textContent, 'Choose a product or service.');
  assert.equal(request('nobody', 'food|bramblepaw', 'x').reason, 'no_dog');
  assert.equal(request('luna', 'food|quillon', 'x').reason, 'no_item', 'Only what the partner provides');
  nodes.get('#request-item').value = 'food|bramblepaw';
  nodes.get('#request-reason').value = '  Luna has no food  ';
  submit('#request-form');
  assert.equal(nodes.get('#request-status').textContent, 'Request sent. A coordinator will decide on it.');
  assert.equal(nodes.get('#request-reason').value, '');
  let [food] = saved().requests;
  assert.deepEqual(
    [food.dog, food.item, food.partnerId, food.price, food.reason, food.status, food.requester],
    ['luna', 'food', 'bramblepaw', 7000, 'Luna has no food', 'pending', 'demo-caregiver-nino'],
  );
  assert.match(nodes.get('#request-list').innerHTML, /Luna · A bag of food[\s\S]*Pending/);
  // A donor, who may not request help, cannot create one.
  run("PawsAuth.signIn('donor')");
  assert.equal(request('luna', 'food|bramblepaw', 'x').reason, 'not_allowed');
  assert.equal(saved().requests.length, 1);

  // The desk shows the dog, item, partner, price and the money with its purposes.
  asCaregiver();
  request('luna', 'trainer|quillon', 'Luna pulls on the lead <img src=x onerror=alert(1)>');
  asCoordinator();
  run("navigate('/members/coordinator')");
  assert.equal(location.pathname, '/members/coordinator');
  const pending = nodes.get('#desk-pending').innerHTML;
  assert.match(pending, /Luna · A bag of food/);
  assert.match(pending, /Bramblepaw Pet Shops · 70 GEL/);
  assert.match(pending, /Requested by Nino/);
  assert.match(pending, /Money available for this: 70 GEL/);
  assert.match(pending, /Given for this item, for any dog: 70 GEL/);
  assert.match(pending, /Enough money: the coupon can be issued now\./);
  assert.match(pending, /Luna · A trainer visit/);
  assert.match(pending, /Not enough money\. Missing: 60 GEL\./);
  assert.doesNotMatch(pending, /<img src=x/, 'A reason is shown as text');
  assert.match(pending, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(nodes.get('#desk-funds').innerHTML, /General fund, free: 50 GEL/);
  assert.match(nodes.get('#desk-funds').innerHTML, /Site budget, free: 0 GEL/);
  assert.match(nodes.get('#desk-coupons').innerHTML, /No coupons are issued\./);

  // Refusal needs a reason, and the requester sees it.
  const [, trainer] = saved().requests;
  assert.equal(run(`deskRefuse(${JSON.stringify(trainer.id)}, '  ')`).reason, 'invalid_reason');
  assert.equal(saved().requests[1].status, 'pending');
  run(`runDeskAction('refuse', ${JSON.stringify(trainer.id)}, 'Not this month')`);
  assert.equal(nodes.get('#desk-status').textContent, 'Request refused.');
  assert.equal(saved().requests[1].status, 'rejected');
  asCaregiver();
  run("navigate('/members/requests')");
  assert.match(nodes.get('#request-list').innerHTML, /Refused[\s\S]*Reason for refusal: Not this month/);
  asCoordinator();
  // A refused request cannot be approved afterwards.
  assert.equal(run(`deskApprove(${JSON.stringify(trainer.id)})`).reason, 'wrong_status');

  // Their own request cannot be approved by the coordinator, and the page says why.
  run("createHelpRequest({ dog: 'milo', offer: 'toy|bramblepaw', reason: 'A toy for Milo' })");
  const own = saved().requests[2];
  assert.equal(own.requester, 'demo-coordinator-mariam');
  run("navigate('/members/coordinator')");
  const ownCard = nodes.get('#desk-pending').innerHTML.split('<article').find(c => /A toy for Milo/.test(c));
  assert.match(ownCard, /You cannot approve your own request\. Another coordinator must decide on it\./);
  assert.match(ownCard, /data-desk="approve"[^>]*disabled/);
  assert.equal(run(`deskApprove(${JSON.stringify(own.id)})`).reason, 'own_request');
  run(`runDeskAction('approve', ${JSON.stringify(own.id)}, '')`);
  assert.match(nodes.get('#desk-status').textContent, /cannot approve your own request/);
  assert.equal(saved().requests[2].status, 'pending');
  assert.equal(reserved(), 0);

  // Enough money: approval reserves it and issues the coupon, with a random code.
  run(`runDeskAction('approve', ${JSON.stringify(food.id)}, '')`);
  assert.equal(nodes.get('#desk-status').textContent, 'Approved. The coupon is issued.');
  let s = saved();
  assert.equal(s.requests[0].status, 'issued');
  assert.equal(s.requests[0].approver, 'demo-coordinator-mariam');
  const [coupon] = s.coupons;
  assert.equal(reserved(), 7000);
  assert.equal(coupon.price, 7000);
  assert.equal(coupon.partnerId, 'bramblepaw');
  assert.match(coupon.code, /^[ABCDEFGHJKMNPQRSTVWXYZ2-9]{20}$/);
  assert.doesNotMatch(coupon.code, /luna|food|7000|bramble/i, 'The code holds no names or amounts');
  assert.match(nodes.get('#desk-coupons').innerHTML, /Short code: [A-Z2-9]{4}-[A-Z2-9]{4} · valid until/);
  assert.ok(!nodes.get('#desk-coupons').innerHTML.includes(coupon.code), 'The full code is not shown');
  asCaregiver();
  run("navigate('/members/requests')");
  assert.match(nodes.get('#request-list').innerHTML, /Coupon issued[\s\S]*Short code: [A-Z2-9]{4}-[A-Z2-9]{4}/);
  assert.ok(coupon.code.startsWith(run(`PawsLedger.normalizeCode(${JSON.stringify(nodes.get('#request-list').innerHTML.match(/Short code: ([A-Z2-9-]{9})/)[1])})`)));
  // Two coupons never get the same code.
  const codes = new Set(Array.from({ length: 300 }, () => run('newCouponCode()')));
  assert.equal(codes.size, 300);
  asCoordinator();

  // Too little money: the request stays approved, the page says how much is missing, donors
  // can fund it on the dog's page (which shows no names or reasons), and then it is issued.
  asCaregiver();
  run("createHelpRequest({ dog: 'luna', offer: 'trainer|quillon', reason: 'Lead training' })");
  asCoordinator();
  const lead = saved().requests[3];
  run(`runDeskAction('approve', ${JSON.stringify(lead.id)}, '')`);
  assert.equal(
    nodes.get('#desk-status').textContent,
    'Approved. Not enough money yet: 60 GEL is missing.',
  );
  assert.equal(saved().requests[3].status, 'approved');
  assert.equal(saved().coupons.length, 1);
  assert.equal(reserved(), 7000, 'Nothing more is reserved');
  const waiting = nodes.get('#desk-waiting').innerHTML;
  assert.match(waiting, /Luna · A trainer visit/);
  assert.match(waiting, /Not enough money\. Missing: 60 GEL\./);
  assert.match(waiting, /Donors can fund the missing amount on the dog’s page\./);
  assert.match(waiting, /data-desk="issue"[^>]*disabled/);
  assert.equal(run(`deskIssue(${JSON.stringify(lead.id)})`).reason, 'insufficient_funds');
  run("navigate('/dogs/luna')");
  const dogPage = nodes.get('#dog-detail-content').innerHTML;
  assert.match(dogPage, /Requests waiting for money/);
  assert.match(dogPage, /A trainer visit from Quillon Dog Training: 60 GEL is still needed\./);
  assert.match(dogPage, /Fund \$23/);
  assert.doesNotMatch(dogPage, /Lead training|Requested by/, 'The public page shows no reasons or names');
  run('cart = {}; persist()');
  const fund = { dataset: { fundRequest: lead.id } };
  events.click.forEach(f => f({ target: { closest: sel => (sel === '[data-fund-request]' ? fund : null) } }));
  assert.equal(run("cart['gift:luna']"), 23);
  run("PawsAuth.signIn('donor');confirmPledge()");
  assert.equal(run('PawsLedger.fundsFor(ledger, "luna", "trainer").total'), 6210);
  // The coordinator now issues it.
  asCoordinator();
  run("navigate('/members/coordinator')");
  assert.doesNotMatch(
    nodes.get('#desk-waiting').innerHTML.split('<article').find(c => /A trainer visit/.test(c)),
    /data-desk="issue"[^>]*disabled/,
  );
  run(`runDeskAction('issue', ${JSON.stringify(lead.id)}, '')`);
  assert.equal(nodes.get('#desk-status').textContent, 'The coupon is issued.');
  s = saved();
  assert.equal(s.requests[3].status, 'issued');
  assert.equal(s.coupons.length, 2);
  assert.equal(reserved(), 7000 + 6000);
  assert.equal(run('PawsLedger.checkInvariants(ledger).length'), 0);

  // The fund and the site budget: only what is free can be moved.
  run("navigate('/members/coordinator')");
  assert.match(nodes.get('#desk-funds').innerHTML, /General fund, free: 50 GEL/);
  for (const [text, message] of [
    ['', 'Enter an amount in lari.'],
    ['abc', 'The amount must be a number, for example 25.50.'],
    ['0', 'The amount must be more than zero.'],
    ['1.234', 'Use at most two decimals.'],
    ['50.01', 'There is not enough free money for this.'],
  ]) {
    nodes.get('#desk-move-amount').value = text;
    submit('#desk-move-form');
    assert.equal(nodes.get('#desk-move-status').textContent, message, text);
  }
  assert.equal(saved().donations.reduce((t, d) => t + d.moved, 0), 0);
  nodes.get('#desk-move-amount').value = '20.50';
  submit('#desk-move-form');
  assert.equal(nodes.get('#desk-move-status').textContent, '');
  assert.equal(nodes.get('#desk-status').textContent, 'Moved 20.50 GEL to the site budget.');
  assert.equal(nodes.get('#desk-move-amount').value, '');
  assert.match(nodes.get('#desk-funds').innerHTML, /General fund, free: 29.50 GEL/);
  assert.match(nodes.get('#desk-funds').innerHTML, /Site budget, free: 20.50 GEL/);
  nodes.get('#desk-move-amount').value = '29.51';
  submit('#desk-move-form');
  assert.equal(nodes.get('#desk-move-status').textContent, 'There is not enough free money for this.');
  nodes.get('#desk-move-amount').value = '29.50';
  submit('#desk-move-form');
  assert.match(nodes.get('#desk-funds').innerHTML, /General fund, free: 0 GEL/);
  assert.match(nodes.get('#desk-funds').innerHTML, /Site budget, free: 50 GEL/);
  // Only a coordinator can move money.
  asCaregiver();
  assert.equal(run("deskMove('1')").reason, 'not_allowed');
  asCoordinator();

  // Cancelling an issued coupon needs a reason; the money goes back to where it came from.
  const lcoupon = saved().coupons[1];
  // The gift for the dog (62.10 GEL) pays first; the site budget is not touched.
  assert.deepEqual(lcoupon.allocations.map(a => [a.pool, a.amount]), [['direct', 6000]]);
  assert.equal(run(`deskCancel(${JSON.stringify(lcoupon.id)}, '')`).reason, 'invalid_reason');
  assert.equal(saved().coupons[1].status, 'issued');
  run("navigate('/members/coordinator')");
  const before = saved().donations.map(d => d.reserved);
  run(`runDeskAction('cancel', ${JSON.stringify(lcoupon.id)}, 'Dog was adopted')`);
  assert.equal(nodes.get('#desk-status').textContent, 'Coupon cancelled. The money is back where it came from.');
  s = saved();
  assert.equal(s.coupons[1].status, 'cancelled');
  assert.equal(s.coupons[1].cancelReason, 'Dog was adopted');
  assert.equal(reserved(), 7000);
  assert.equal(run('PawsLedger.fundsFor(ledger, "luna", "trainer").total'), 6210 + 5000);
  assert.notDeepEqual(before, s.donations.map(d => d.reserved));
  assert.equal(s.requests[3].status, 'approved', 'The request can be paid again or refused');
  asCaregiver();
  run("navigate('/members/requests')");
  assert.match(nodes.get('#request-list').innerHTML, /The coupon was cancelled\. Reason: Dog was adopted/);
  // A cancelled coupon cannot be cancelled twice.
  asCoordinator();
  assert.equal(run(`deskCancel(${JSON.stringify(lcoupon.id)}, 'Again')`).reason, 'wrong_status');

  // Two tabs: money that one tab reserved cannot be reserved again in the other.
  run('resetDemo()');
  asCaregiver();
  run("createHelpRequest({ dog: 'luna', offer: 'food|bramblepaw', reason: 'First' })");
  run("createHelpRequest({ dog: 'luna', offer: 'food|bramblepaw', reason: 'Second' })");
  asCoordinator();
  const [first, second] = saved().requests;
  const staleTab = mine();
  assert.equal(JSON.parse(staleTab).coupons.length, 0);
  assert.equal(run(`deskApprove(${JSON.stringify(first.id)})`).issued, true);
  assert.equal(reserved(), 7000);
  // The other tab still has the old picture, in memory and on its page.
  run(`ledger = ${staleTab}`);
  assert.equal(run('ledger.coupons.length'), 0);
  const late = run(`deskApprove(${JSON.stringify(second.id)})`);
  assert.equal(late.ok, true);
  assert.equal(late.issued, false, 'The 70 GEL food money was already reserved in the other tab');
  assert.equal(late.missing, 7000);
  assert.equal(saved().coupons.length, 1);
  assert.equal(reserved(), 7000);
  assert.equal(saved().requests[0].status, 'issued');
  assert.equal(saved().requests[1].status, 'approved');
  // The same request in the other tab cannot be issued or approved again either.
  run(`ledger = ${staleTab}`);
  assert.equal(run(`deskIssue(${JSON.stringify(first.id)})`).reason, 'request_in_use');
  run(`ledger = ${staleTab}`);
  assert.equal(run(`deskApprove(${JSON.stringify(first.id)})`).reason, 'wrong_status');
  run(`ledger = ${staleTab}`);
  assert.equal(run(`deskCancel('nothing', 'x')`).reason, 'not_found');
  assert.equal(saved().coupons.length, 1);
  assert.equal(reserved(), 7000);
  assert.equal(run('PawsLedger.checkInvariants(ledger).length'), 0);
  // The pages are drawn again when another tab saves.
  run("navigate('/members/coordinator')");
  const otherTab = saved();
  otherTab.requests[1].status = 'rejected';
  otherTab.requests[1].refusal = 'Seen in another tab';
  memory.set('pog-impact-v2', JSON.stringify({ ...JSON.parse(memory.get('pog-impact-v2')), ledger: otherTab }));
  events['window:storage'].forEach(f => f({ key: 'pog-impact-v2' }));
  assert.doesNotMatch(nodes.get('#desk-waiting').innerHTML, /Luna · A bag of food/);

  // Languages and a damaged ledger.
  run("setLanguage('ka')");
  assert.match(nodes.get('#desk-funds').innerHTML, /ზოგადი ფონდი, თავისუფალი/);
  run("setLanguage('ru')");
  assert.match(nodes.get('#desk-funds').innerHTML, /Общий фонд, свободно/);
  assert.match(nodes.get('#desk-coupons').innerHTML, /Короткий код/);
  run("setLanguage('en')");
  const damaged = JSON.parse(memory.get('pog-impact-v2'));
  damaged.ledger.requests[0].status = 'unknown';
  memory.set('pog-impact-v2', JSON.stringify(damaged));
  run('loadSaved()');
  assert.equal(run('ledger.requests.length'), 0, 'A damaged ledger is replaced by the example data');
  run('resetDemo();PawsAuth.signOut()');
}
// My coupons: the list, the states, expiry, and the code that the QR library receives.
{
  const store = () => JSON.parse(memory.get('pog-impact-v2'));
  const saved = () => store().ledger;
  const write = ledger => memory.set('pog-impact-v2', JSON.stringify({ ...store(), ledger }));
  const as = role => run(`PawsAuth.signIn('${role}')`);
  const page = () => nodes.get('#my-coupon-list').innerHTML;
  const reserved = () => saved().donations.reduce((t, d) => t + d.reserved + d.bReserved, 0);
  const cardOf = (html, text) => html.split('<article').find(c => c.includes(text)) || '';
  run('resetDemo()');
  as('caregiver');
  run("navigate('/members/coupons')");
  assert.equal(location.pathname, '/members/coupons');
  assert.match(page(), /You have no coupons yet\./);
  run("createHelpRequest({ dog: 'luna', offer: 'food|bramblepaw', reason: 'Food for Luna' })");
  as('coordinator');
  assert.equal(run(`deskApprove(${JSON.stringify(saved().requests[0].id)})`).issued, true);
  // A coordinator's own list does not hold the caregiver's coupon.
  run("navigate('/members/coupons')");
  assert.match(page(), /You have no coupons yet\./, "Another volunteer's coupons are not shown");
  assert.equal(run('myCoupons().length'), 0);
  assert.equal(run(`openCoupon(${JSON.stringify(saved().coupons[0].id)})`), false);
  // A donor cannot open the page.
  as('donor');
  run("navigate('/members/coupons')");
  assert.equal(location.pathname, '/members');

  // The owner sees the coupon: item, dog, partner, locations, expiry date, state.
  as('caregiver');
  run("navigate('/members/coupons')");
  const coupon = saved().coupons[0];
  let card = page();
  assert.match(card, /Luna · A bag of food/);
  assert.match(card, /Bramblepaw Pet Shops/);
  assert.match(card, /Locations: Tbilisi, Kutaisi, Batumi/);
  assert.match(card, /Valid until /);
  assert.match(card, /Ready to use/);
  assert.match(card, /data-coupon-open=/);
  assert.ok(!card.includes(coupon.code), 'The list does not show the code');

  // The QR library gets the coupon code and nothing else.
  run(`var seen = [];
    var realQr = qrcode;
    qrcode = function (type, level) {
      const qr = realQr(type, level), add = qr.addData;
      qr.addData = (...args) => { seen.push(args[0]); return add.apply(qr, args); };
      return qr;
    };`);
  assert.equal(run(`openCoupon(${JSON.stringify(coupon.id)})`), true);
  assert.deepEqual(JSON.parse(run('JSON.stringify(seen)')), [coupon.code]);
  const dialog = nodes.get('#dialog-body').innerHTML;
  assert.match(dialog, /<svg class="coupon-qr"[^>]*viewBox="0 0 (\d+) \1"/);
  const modules = Number(dialog.match(/viewBox="0 0 (\d+)/)[1]) - 8;
  assert.ok(modules >= 21 && (modules - 17) % 4 === 0, 'A real QR size: ' + modules);
  assert.match(dialog, /<rect[^>]*fill="#fff"\/><path d="M4 4h1v1h-1z[^"]*" fill="#000"\/>/);
  assert.match(dialog, new RegExp('class="coupon-short"[^>]*>.*' + run(`PawsLedger.formatShort(${JSON.stringify(coupon.code)})`)));
  assert.ok(!dialog.includes(coupon.code), 'The full code is only in the QR image');
  assert.doesNotMatch(dialog, /Nino|Mariam|demo-/, 'No personal data');
  assert.doesNotMatch(dialog, /<img|https?:/, 'Nothing is loaded from anywhere');
  run('qrcode = realQr');

  // Redeemed: where and when, and no QR code.
  const redeemed = JSON.parse(
    run(`JSON.stringify(PawsLedger.redeemCoupon(ledger, { code: ${JSON.stringify(coupon.code)},
      partnerId: 'bramblepaw', location: 'bramblepaw-kutaisi', actor: 'partner-test', now: Date.now() }).state)`),
  );
  write(redeemed);
  run("navigate('/members/coupons')");
  card = page();
  assert.match(card, /Used/);
  assert.match(card, /Used at Bramblepaw Pet Shops, Kutaisi on /);
  run(`openCoupon(${JSON.stringify(coupon.id)})`);
  assert.doesNotMatch(nodes.get('#dialog-body').innerHTML, /<svg|coupon-short/);
  assert.match(nodes.get('#dialog-body').innerHTML, /Used at Bramblepaw Pet Shops, Kutaisi on [\s\S]*It has no QR code\./);

  // Cancelled and expired ones say so; usable ones come first.
  run('resetDemo()');
  as('caregiver');
  run("createHelpRequest({ dog: 'luna', offer: 'food|bramblepaw', reason: 'First' })");
  as('coordinator');
  run(`deskApprove(${JSON.stringify(saved().requests[0].id)})`);
  run(`deskCancel(${JSON.stringify(saved().coupons[0].id)}, 'Dog was adopted')`);
  as('caregiver');
  run("createHelpRequest({ dog: 'milo', offer: 'food|bramblepaw', reason: 'Second' })");
  as('coordinator');
  run(`deskApprove(${JSON.stringify(saved().requests[1].id)})`);
  assert.equal(saved().coupons.length, 2);
  const [first, second] = saved().coupons;
  as('caregiver');
  run("navigate('/members/coupons')");
  assert.deepEqual(
    JSON.parse(run('JSON.stringify(myCoupons().map(c => c.id))')),
    [second.id, first.id],
    'Coupons that can be used come first',
  );
  assert.match(cardOf(page(), 'Luna'), /Cancelled[\s\S]*The coupon was cancelled\. Reason: Dog was adopted/);
  assert.doesNotMatch(cardOf(page(), 'Luna'), /Show QR code/);
  assert.match(cardOf(page(), 'Milo'), /Show QR code/);

  // Coupons past their date expire when the site is opened; the money goes back.
  const before = reserved();
  assert.ok(before > 0);
  const old = saved();
  old.coupons.find(c => c.id === second.id).expiresAt = Date.now() - 1000;
  write(old);
  assert.equal(run('expireDueCoupons()'), true);
  const after = saved();
  assert.equal(after.coupons.find(c => c.id === second.id).status, 'expired');
  assert.equal(reserved(), 0, 'The money returned to where it came from');
  assert.equal(after.requests[1].status, 'approved');
  assert.equal(after.history.at(-1).action, 'coupons_expired');
  assert.equal(run('PawsLedger.checkInvariants(ledger).length'), 0);
  assert.equal(run('expireDueCoupons()'), false, 'Nothing more to expire');
  run("navigate('/members/coupons')");
  assert.match(cardOf(page(), 'Milo'), /Expired[\s\S]*This coupon expired on /);
  run(`openCoupon(${JSON.stringify(second.id)})`);
  assert.doesNotMatch(nodes.get('#dialog-body').innerHTML, /<svg/);
  assert.match(nodes.get('#dialog-body').innerHTML, /This coupon expired on [\s\S]*It has no QR code\./);

  // Other languages.
  run("setLanguage('ka')");
  assert.match(page(), /ვადაგასულია/);
  run("setLanguage('ru')");
  assert.match(page(), /Срок истёк/);
  assert.match(page(), /Адреса: Тбилиси/);
  run("setLanguage('en')");
  run('resetDemo();PawsAuth.signOut()');
}
// Recorded expenses on the coordinator desk: choose expense instead of coupon, reserve a
// maximum, record the real amount, the returned rest, release, no double payment, privacy.
{
  const store = () => JSON.parse(memory.get('pog-impact-v2'));
  const saved = () => store().ledger;
  const as = role => run(`PawsAuth.signIn('${role}')`);
  const J = JSON.stringify;
  const dayText = ms => {
    const d = new Date(ms);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  run('resetDemo()');
  // 200 GEL given for Luna's trainer visits.
  run(`ledger = PawsLedger.addDonation(ledger, { id: 'test-gift', dog: 'luna', item: 'trainer', amount: 20000, actor: 'test', now: Date.now() }).state;
    savedImpact(records, careEvents, ledger)`);
  const free = () => run('PawsLedger.fundsFor(ledger, "luna", "trainer").total');
  const freeBefore = free();
  as('caregiver');
  run("createHelpRequest({ dog: 'luna', offer: 'trainer|quillon', reason: 'Lead training' })");
  const id = saved().requests.at(-1).id;
  as('coordinator');
  // The coordinator can approve without issuing a coupon, and then picks the way to pay.
  run("navigate('/members/coordinator')");
  assert.match(nodes.get('#desk-pending').innerHTML, /data-desk="approve-only"[\s\S]*Approve without a coupon/);
  run(`runDeskAction('approve-only', ${J(id)}, '')`);
  assert.equal(saved().requests.at(-1).status, 'approved');
  assert.equal(saved().coupons.length, 0, 'No coupon was issued');
  const waiting = nodes.get('#desk-waiting').innerHTML;
  assert.match(waiting, /data-desk="issue"/);
  assert.match(waiting, /data-desk="reserve-expense"[\s\S]*Reserve for a recorded expense/);
  assert.match(waiting, /Maximum for a recorded expense \(GEL\)/);

  // The maximum must be a valid amount, and is reserved only if that much is free.
  assert.equal(run(`deskReserveExpense(${J(id)}, 'abc')`).reason, 'not_a_number');
  assert.equal(run(`deskReserveExpense(${J(id)}, '0')`).reason, 'not_positive');
  const tooMuch = run(`deskReserveExpense(${J(id)}, '${(freeBefore / 100 + 0.01).toFixed(2)}')`);
  assert.equal(tooMuch.reason, 'insufficient_funds');
  run(`runDeskAction('reserve-expense', ${J(id)}, '${(freeBefore / 100 + 1).toFixed(2)}')`);
  assert.equal(nodes.get('#desk-status').textContent, 'There is not enough free money for this.');
  assert.equal(saved().expenses.length, 0);
  as('caregiver');
  assert.equal(run(`deskReserveExpense(${J(id)}, '10')`).reason, 'not_allowed');
  as('coordinator');
  run(`runDeskAction('reserve-expense', ${J(id)}, '100')`);
  assert.equal(nodes.get('#desk-status').textContent, 'Money is reserved for a recorded expense.');
  const [expense] = saved().expenses;
  assert.equal(expense.max, 10000);
  assert.equal(free(), freeBefore - 10000);
  assert.equal(saved().requests.at(-1).payment, 'expense');
  assert.match(nodes.get('#desk-expenses').innerHTML, /Reserved up to 100 GEL/);
  assert.match(nodes.get('#desk-expenses').innerHTML, /data-expense="record"[\s\S]*data-expense="release"/);
  assert.doesNotMatch(nodes.get('#desk-waiting').innerHTML, /Lead training|reserve-expense/, 'No longer waiting');

  // One request is paid one way only: no second reserve and no coupon.
  assert.equal(run(`deskReserveExpense(${J(id)}, '5')`).reason, 'request_in_use');
  assert.equal(run(`deskIssue(${J(id)})`).reason, 'request_in_use');
  assert.equal(saved().coupons.length, 0);

  // The real amount, the date and a receipt reference are checked; above the maximum is
  // refused with an explanation, and nothing changes.
  const record = fields => run(`deskRecordExpense(${J(expense.id)}, ${J(fields)})`);
  const today = dayText(Date.now());
  const good = { actual: '80.50', date: today, receipt: 'Receipt 018' };
  const before = JSON.stringify(saved());
  assert.equal(record({ ...good, actual: '' }).reason, 'empty');
  assert.equal(record({ ...good, actual: '100.01' }).reason, 'exceeds_reserve');
  assert.equal(record({ ...good, date: '' }).reason, 'no_date');
  assert.equal(record({ ...good, date: dayText(Date.now() + 3 * 86400000) }).reason, 'invalid_time');
  assert.equal(record({ ...good, receipt: '  ' }).reason, 'invalid_reference');
  assert.equal(record({ ...good, photo: 'https://example.com/receipt.jpg' }).reason, 'invalid_photo');
  assert.equal(JSON.stringify(saved()), before, 'Refusals change nothing');
  assert.match(
    run(`deskError({ reason: 'exceeds_reserve', max: 10000 })`),
    /more than the reserved maximum of 100 GEL\. A higher amount needs a new approval/,
  );
  run("setLanguage('ru')");
  assert.match(run(`deskError({ reason: 'exceeds_reserve', max: 10000 })`), /100 GEL|100 лари|100/);
  assert.doesNotMatch(run(`deskError({ reason: 'exceeds_reserve', max: 10000 })`), /\{max\}/);
  run("setLanguage('en')");

  // Recording: the unspent part returns to where it came from.
  const out = record({ ...good, photo: 'data:image/jpeg;base64,AAAA' });
  assert.equal(out.ok, true);
  const [done] = saved().expenses;
  assert.deepEqual(
    [done.status, done.actual, done.receipt, done.photo, dayText(done.paidOn)],
    ['recorded', 8050, 'Receipt 018', 'data:image/jpeg;base64,AAAA', today],
  );
  assert.equal(free(), freeBefore - 8050, 'The rest of 19.50 GEL is available again');
  assert.equal(run('PawsLedger.checkInvariants(ledger).length'), 0);
  assert.equal(record(good).reason, 'wrong_status', 'Recorded once');
  assert.equal(run(`deskReleaseExpense(${J(expense.id)})`).reason, 'wrong_status', 'No release after recording');
  assert.equal(run(`deskReserveExpense(${J(id)}, '5')`).reason, 'request_in_use');
  assert.equal(run(`deskIssue(${J(id)})`).reason, 'request_in_use');
  run("navigate('/members/coordinator')");
  const recorded = nodes.get('#desk-recorded').innerHTML;
  assert.match(recorded, /Paid 80\.50 GEL of the 100 GEL reserved\. Returned: 19\.50 GEL\./);
  assert.match(recorded, /Receipt: Receipt 018/);
  assert.match(recorded, /<img class="receipt-photo" src="data:image\/jpeg;base64,AAAA"/);
  assert.match(nodes.get('#desk-expenses').innerHTML, /No expenses are waiting to be recorded\./);
  // The volunteer reads that no coupon will come, without the amount or the receipt.
  as('caregiver');
  run("navigate('/members/requests')");
  const mineHtml = nodes.get('#request-list').innerHTML;
  assert.match(mineHtml, /Paid by the coordinator[\s\S]*so there is no coupon/);
  assert.doesNotMatch(mineHtml, /80\.50|Receipt 018|will be issued/);

  // Receipts are private: no public page shows them.
  for (const path of ['/', '/dogs', '/dogs/luna', '/about']) {
    as('donor');
    run(`navigate(${J(path)})`);
    // Only the coordinator desk (a page the donor cannot open) holds receipts.
    for (const [key, node] of nodes)
      if (!key.startsWith('#desk-'))
        assert.doesNotMatch(`${node.innerHTML ?? ''} ${node.textContent ?? ''}`, /Receipt 018|base64,AAAA/, path + ' ' + key);
  }
  as('caregiver');

  // A reserve that is no longer needed is released; the request can be paid again, once.
  run("createHelpRequest({ dog: 'luna', offer: 'trainer|quillon', reason: 'Second visit' })");
  const second = saved().requests.at(-1).id;
  as('coordinator');
  run(`deskApproveOnly(${J(second)})`);
  const mid = free();
  run(`runDeskAction('reserve-expense', ${J(second)}, '60')`);
  assert.equal(free(), mid - 6000);
  const [, held] = saved().expenses;
  run(`runExpenseAction('release', ${J(held.id)}, null)`);
  assert.equal(nodes.get('#desk-status').textContent, 'Reserve released. The money is back where it came from.');
  assert.equal(free(), mid);
  assert.equal(saved().expenses[1].status, 'cancelled');
  assert.equal(saved().requests.at(-1).payment, null);
  assert.equal(run(`deskReleaseExpense(${J(held.id)})`).reason, 'wrong_status');
  assert.equal(run(`deskIssue(${J(second)})`).ok, true, 'After the release a coupon can be issued');
  assert.equal(run(`deskReserveExpense(${J(second)}, '5')`).reason, 'request_in_use');
  assert.equal(run('PawsLedger.checkInvariants(ledger).length'), 0);

  // The old form in the caregiver studio says what it is for.
  assert.match(html, /This older form works only for donations saved by earlier versions of the demo and for the examples/);
  as('donor');
  assert.equal(run(`deskRecordExpense(${J(expense.id)}, ${J(good)})`).reason, 'not_allowed');
  run('resetDemo();PawsAuth.signOut()');
}
// The partner desk: sign-in, checking and redeeming a coupon, every refusal, the list of
// redeemed coupons, undoing a redemption, and who may open which page.
{
  const store = () => JSON.parse(memory.get('pog-impact-v2'));
  const saved = () => store().ledger;
  const write = ledger => memory.set('pog-impact-v2', JSON.stringify({ ...store(), ledger }));
  const raw = () => memory.get('pog-impact-v2');
  const as = role => run(`PawsAuth.signIn('${role}')`);
  const submit = id => nodes.get(id).submit({ preventDefault() {} });
  const result = () => nodes.get('#partner-result').innerHTML;
  const listed = () => nodes.get('#partner-redeemed').innerHTML;
  const spentTotal = () => saved().donations.reduce((t, d) => t + d.spent + d.bSpent, 0);
  const reservedTotal = () => saved().donations.reduce((t, d) => t + d.reserved + d.bReserved, 0);
  const redemptions = () => saved().history.filter(h => h.action === 'coupon_redeemed').length;
  // A coupon for `offer` and `dog`, requested by the caregiver and issued by the coordinator.
  const makeCoupon = (dog, offer) => {
    as('caregiver');
    run(`createHelpRequest(${JSON.stringify({ dog, offer, reason: 'Needed' })})`);
    as('coordinator');
    const request = saved().requests.at(-1);
    assert.equal(run(`deskApprove(${JSON.stringify(request.id)})`).issued, true);
    return saved().coupons.at(-1);
  };
  const signInPartner = (partner, location) => {
    run(`partnerSignIn(${JSON.stringify(partner)}, ${JSON.stringify(location)})`);
    assert.equal(location_(), '/members/partner');
  };
  const location_ = () => location.pathname;
  const check = text => {
    nodes.get('#partner-code').value = text;
    submit('#partner-check-form');
  };
  run('resetDemo()');

  // Choosing "Partner" on /members: the partner, and for the chain one of its three locations.
  run("navigate('/members')");
  assert.match(html, /id="partner-pick"/);
  assert.match(nodes.get('#partner-pick').innerHTML, /value="bramblepaw"[^>]*>Bramblepaw Pet Shops[\s\S]*value="fernhollow"[\s\S]*value="quillon"/);
  assert.equal(nodes.get('#partner-location-row').hidden, false, 'The chain asks for a location');
  assert.match(
    nodes.get('#partner-location').innerHTML,
    /value="bramblepaw-tbilisi">Tbilisi[\s\S]*value="bramblepaw-kutaisi">Kutaisi[\s\S]*value="bramblepaw-batumi">Batumi/,
  );
  nodes.get('#partner-pick').value = 'fernhollow';
  nodes.get('#partner-pick').change();
  assert.equal(nodes.get('#partner-location-row').hidden, true, 'One location needs no choice');
  assert.doesNotMatch(nodes.get('#partner-location').innerHTML, /bramblepaw/);
  nodes.get('#partner-pick').value = 'bramblepaw';
  nodes.get('#partner-pick').change();
  assert.equal(nodes.get('#partner-location-row').hidden, false);
  // A place of another partner, or none, does not sign in.
  assert.equal(run("PawsAuth.signIn('partner', { partner: 'bramblepaw', location: 'fernhollow-tbilisi' })"), null);
  assert.equal(run("PawsAuth.signIn('partner')"), null);
  assert.equal(run('PawsAuth.current()'), null);
  nodes.get('#partner-pick').value = 'bramblepaw';
  nodes.get('#partner-location').value = 'bramblepaw-kutaisi';
  submit('#partner-signin-form');
  assert.equal(location.pathname, '/members/partner');
  assert.equal(run('PawsAuth.current().role'), 'partner');
  assert.deepEqual(JSON.parse(run('JSON.stringify(PawsAuth.partnerChoice())')), {
    partner: 'bramblepaw',
    location: 'bramblepaw-kutaisi',
  });
  assert.equal(nodes.get('#member-name').textContent, 'Bramblepaw Pet Shops · Kutaisi');
  assert.equal(nodes.get('#member-partner-link').hidden, false);
  assert.equal(nodes.get('#member-badges-link').hidden, true);
  assert.equal(nodes.get('#member-care-link').hidden, true);
  assert.match(listed(), /You have not redeemed any coupons yet\./);

  // A partner cannot open donor, caregiver or coordinator pages; the others cannot open theirs.
  for (const route of [
    '/members/impact',
    '/members/caregiver',
    '/members/requests',
    '/members/coupons',
    '/members/coordinator',
    '/members/badges',
  ]) {
    run(`navigate(${JSON.stringify(route)})`);
    assert.equal(location.pathname, '/members', 'A partner cannot open ' + route);
    assert.equal(new URL(location.href).searchParams.get('next'), route);
    signInPartner('bramblepaw', 'bramblepaw-kutaisi');
  }
  for (const role of ['donor', 'caregiver', 'coordinator']) {
    as(role);
    run("navigate('/members/partner')");
    assert.equal(location.pathname, '/members', role + ' cannot open the partner page');
    assert.equal(new URL(location.href).searchParams.get('next'), '/members/partner');
    assert.match(nodes.get('#member-intro-text').textContent, /requires a partner account/);
  }
  run('PawsAuth.signOut()');
  run("navigate('/members/partner')");
  assert.equal(location.pathname, '/members');
  // A partner session whose choice is lost is not signed in.
  run("PawsStore.write('pog-session', 'partner')");
  assert.equal(run('PawsAuth.current()'), null);
  run("PawsStore.write('pog-partner', { partner: 'bramblepaw', location: 'nowhere' })");
  assert.equal(run('PawsAuth.current()'), null);
  run('PawsAuth.signOut()');
  // The role actions of the page refuse everyone else.
  as('caregiver');
  assert.equal(run("partnerCheck('ABCDEFGH')").reason, 'not_allowed');
  assert.equal(run("partnerRedeem('ABCDEFGH')").reason, 'not_allowed');
  assert.deepEqual(JSON.parse(run('JSON.stringify(partnerRedeemedList())')), []);

  // From a donation to a redemption. A donor gives for a vet check for Milo ...
  run('resetDemo()');
  as('donor');
  run("add('exam', 'milo'); confirmPledge()");
  const gift = saved().donations.find(d => d.dog === 'milo' && d.item === 'exam' && !d.example);
  assert.equal(gift.amount, 4000);
  // ... the caregiver asks for it, the coordinator approves and a coupon is issued ...
  const vet = makeCoupon('milo', 'exam|fernhollow');
  assert.equal(vet.partnerId, 'fernhollow');
  assert.equal(vet.price, 4000);
  assert.equal(reservedTotal(), 4000);
  assert.equal(spentTotal(), 0);
  // ... and the partner checks it. The short code is typed in lower case, with spaces and dashes.
  signInPartner('fernhollow', 'fernhollow-tbilisi');
  assert.equal(nodes.get('#partner-place').textContent, 'Fernhollow Vet Clinic');
  assert.equal(run('PawsAuth.current().id'), 'demo-partner-fernhollow-tbilisi');
  const short = run(`PawsLedger.formatShort(${JSON.stringify(vet.code)})`);
  const before = raw();
  for (const typed of [short.toLowerCase().replace('-', ' - '), vet.code, vet.code.toLowerCase(), ' ' + short + ' ']) {
    check(typed);
    assert.match(result(), /A vet check/, typed);
    assert.match(result(), /Service · 40 GEL/);
    assert.match(result(), /Valid until /);
    assert.match(result(), /<button class="btn" type="button" data-partner="redeem">Redeem coupon<\/button>/);
    assert.equal(raw(), before, 'Checking changes nothing');
  }
  assert.doesNotMatch(result(), /Milo|Nino|Alex|Mariam|demo-/, 'No names');
  check('A product: ' + vet.code.slice(0, 4));
  assert.match(result(), /No coupon was found for this code\./);
  assert.equal(nodes.get('#partner-code').attributes['aria-invalid'], 'true');
  // Confirming redeems it: place and time are stored and the money moves from reserved to spent.
  check(short);
  const t0 = Date.now();
  assert.equal(run('runPartnerRedeem().ok'), true);
  let after = saved();
  const redeemed = after.coupons.find(c => c.id === vet.id);
  assert.equal(redeemed.status, 'redeemed');
  assert.equal(redeemed.redeemedLocation, 'fernhollow-tbilisi');
  assert.ok(redeemed.redeemedAt >= t0 && redeemed.redeemedAt <= Date.now());
  assert.equal(reservedTotal(), 0);
  assert.equal(spentTotal(), 4000);
  assert.equal(after.history.at(-1).action, 'coupon_redeemed');
  assert.equal(run('PawsLedger.checkInvariants(ledger).length'), 0);
  assert.match(result(), /Coupon redeemed[\s\S]*A vet check[\s\S]*The coupon cannot be used again\./);
  assert.doesNotMatch(result(), /data-partner="redeem"/);
  assert.equal(nodes.get('#partner-code').value, '');
  // The partner's list: item, price, location and date. No donors, volunteer or balances.
  const mine = listed();
  assert.match(mine, /A vet check/);
  assert.match(mine, /Service/);
  assert.match(mine, /40 GEL · Fernhollow Vet Clinic, Tbilisi/);
  assert.match(mine, /\d{4}/);
  assert.doesNotMatch(mine, /Alex|Nino|Mariam|Milo|demo-|fund|balance|budget|donor|volunteer/i);
  assert.deepEqual(Object.keys(JSON.parse(run('JSON.stringify(partnerRedeemedList()[0])'))).sort(), ['at', 'id', 'item', 'location', 'price']);
  // Pressing the button twice redeems once; checking again says where and when.
  assert.equal(run('runPartnerRedeem()'), null);
  assert.equal(redemptions(), 1);
  const used = raw();
  check(short);
  assert.match(result(), /This coupon was already used at Fernhollow Vet Clinic, Tbilisi on .*\d{4}, /);
  assert.equal(raw(), used, 'Nothing changed');
  assert.equal(redemptions(), 1);

  // Two tabs: the coupon is redeemed in another tab after this tab checked it. Once only.
  const food = makeCoupon('luna', 'food|bramblepaw');
  signInPartner('bramblepaw', 'bramblepaw-kutaisi');
  check(food.code);
  assert.match(result(), /data-partner="redeem"/);
  const other = JSON.parse(
    run(`JSON.stringify(PawsLedger.redeemCoupon(ledger, { code: ${JSON.stringify(food.code)}, partnerId: 'bramblepaw',
      location: 'bramblepaw-batumi', actor: 'other-tab', now: Date.now() }).state)`),
  );
  write(other);
  const out = run('runPartnerRedeem()');
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'already_redeemed');
  assert.match(result(), /already used at Bramblepaw Pet Shops, Batumi on /);
  assert.equal(saved().coupons.find(c => c.id === food.id).redeemedLocation, 'bramblepaw-batumi');
  assert.equal(redemptions(), 2);
  assert.equal(run('PawsLedger.checkInvariants(ledger).length'), 0);

  // Every refusal, in plain words, and each changes nothing.
  run('resetDemo()');
  // Enough free money for four coupons: a general gift of 500 GEL.
  write(
    JSON.parse(
      run(`JSON.stringify(PawsLedger.addDonation(ledger, { id: 'general-gift', amount: 50000,
        actor: 'demo-donor-alex', now: Date.now() }).state)`),
    ),
  );
  as('coordinator');
  assert.equal(run("deskMove('500')").ok, true, 'The coordinator moves it to the site budget');
  const bag = makeCoupon('luna', 'food|bramblepaw');
  const leash = makeCoupon('milo', 'leash|bramblepaw');
  const expiring = makeCoupon('sunny', 'toy|bramblepaw');
  const visit = makeCoupon('milo', 'exam|fernhollow');
  signInPartner('bramblepaw', 'bramblepaw-tbilisi');
  const refusal = text => {
    const was = raw();
    check(text);
    assert.equal(raw(), was, 'A refusal changes nothing: ' + text);
    return result();
  };
  assert.match(refusal('  - '), /Enter the coupon code\./);
  assert.match(refusal('ZZZZ-ZZZZ'), /No coupon was found for this code\./);
  assert.match(refusal('AB'), /No coupon was found for this code\./);
  // Another partner's coupon.
  assert.match(refusal(visit.code), /This coupon is for another partner, so you cannot redeem it\./);
  assert.equal(run(`partnerRedeem(${JSON.stringify(visit.code)})`).reason, 'another_partner');
  assert.equal(saved().coupons.find(c => c.id === visit.id).status, 'issued');
  // Cancelled.
  as('coordinator');
  run(`deskCancel(${JSON.stringify(leash.id)}, 'Dog was adopted')`);
  signInPartner('bramblepaw', 'bramblepaw-tbilisi');
  assert.match(refusal(leash.code), /This coupon was cancelled and cannot be used\./);
  assert.equal(run(`partnerRedeem(${JSON.stringify(leash.code)})`).reason, 'cancelled');
  // Expired, by its date (and after it was marked expired).
  const old = saved();
  old.coupons.find(c => c.id === expiring.id).expiresAt = Date.now() - 1000;
  write(old);
  assert.match(refusal(expiring.code), /This coupon expired on [A-Z][a-z]{2} \d+, \d{4}\./);
  assert.equal(run(`partnerRedeem(${JSON.stringify(expiring.code)})`).reason, 'expired');
  assert.equal(run('expireDueCoupons()'), true);
  assert.match(refusal(expiring.code), /This coupon expired on /);
  // Already used, with where and when.
  check(bag.code);
  assert.equal(run('runPartnerRedeem().ok'), true);
  assert.match(refusal(bag.code), /already used at Bramblepaw Pet Shops, Tbilisi on /);
  // A location that is not the partner's is refused by the rules.
  assert.equal(
    run(`PawsLedger.redeemCoupon(ledger, { code: ${JSON.stringify(visit.code)}, partnerId: 'fernhollow',
      location: 'bramblepaw-tbilisi', locations: ['fernhollow-tbilisi'], actor: 'x', now: Date.now() }).reason`),
    'invalid_location',
  );
  assert.equal(run('PawsLedger.checkInvariants(ledger).length'), 0);

  // The coordinator undoes a mistaken redemption, with a reason, until a settlement.
  as('coordinator');
  run("navigate('/members/coordinator')");
  const desk = nodes.get('#desk-redeemed').innerHTML;
  assert.match(desk, /Luna · A bag of food/);
  assert.match(desk, /Bramblepaw Pet Shops, Tbilisi · 70 GEL/);
  assert.match(desk, /data-desk="undo"/);
  assert.match(desk, /Reason \(needed to undo\)/);
  const spentBefore = spentTotal();
  assert.equal(run(`deskUndo(${JSON.stringify(bag.id)}, '  ')`).reason, 'invalid_reason');
  run(`runDeskAction('undo', ${JSON.stringify(bag.id)}, '')`);
  assert.equal(nodes.get('#desk-status').textContent, 'Write a reason first.');
  assert.equal(saved().coupons.find(c => c.id === bag.id).status, 'redeemed');
  as('caregiver');
  assert.equal(run(`deskUndo(${JSON.stringify(bag.id)}, 'Mistake')`).reason, 'not_allowed');
  as('coordinator');
  run(`runDeskAction('undo', ${JSON.stringify(bag.id)}, 'Wrong shop')`);
  assert.equal(nodes.get('#desk-status').textContent, 'Redemption undone. The money is reserved for the coupon again.');
  const undone = saved().coupons.find(c => c.id === bag.id);
  assert.equal(undone.status, 'issued');
  assert.equal(undone.redeemedAt, null);
  assert.equal(spentTotal(), spentBefore - 7000);
  assert.deepEqual(saved().history.at(-1).detail, { reason: 'Wrong shop' });
  assert.doesNotMatch(nodes.get('#desk-redeemed').innerHTML, /Luna · A bag of food/);
  assert.match(nodes.get('#desk-redeemed').innerHTML, /No redeemed coupons can be undone\./);
  // It can be redeemed again, once.
  signInPartner('bramblepaw', 'bramblepaw-batumi');
  check(bag.code);
  assert.equal(run('runPartnerRedeem().ok'), true);
  assert.equal(saved().coupons.find(c => c.id === bag.id).redeemedLocation, 'bramblepaw-batumi');
  // In a settlement it cannot be undone any more.
  write(
    JSON.parse(
      run(`JSON.stringify(PawsLedger.createSettlement(ledger, { id: 's1', partnerId: 'bramblepaw',
        from: 0, to: Date.now() + 1000, actor: 'x', now: Date.now() }).state)`),
    ),
  );
  as('coordinator');
  run("loadSaved(); navigate('/members/coordinator')");
  assert.doesNotMatch(nodes.get('#desk-redeemed').innerHTML, /data-desk="undo"/);
  assert.equal(run(`deskUndo(${JSON.stringify(bag.id)}, 'Late')`).reason, 'in_settlement');
  run(`runDeskAction('undo', ${JSON.stringify(bag.id)}, 'Late')`);
  assert.match(nodes.get('#desk-status').textContent, /already in a settlement/);
  assert.equal(saved().coupons.find(c => c.id === bag.id).status, 'redeemed');
  assert.equal(run('PawsLedger.checkInvariants(ledger).length'), 0);

  // Other languages.
  signInPartner('bramblepaw', 'bramblepaw-batumi');
  check('ZZZZ-ZZZZ');
  run("setLanguage('ka')");
  assert.match(result(), /ვერ მოიძებნა/);
  run("setLanguage('ru')");
  assert.match(result(), /не найден/);
  assert.match(listed(), /Батуми/);
  run("setLanguage('en')");
  run('resetDemo();PawsAuth.signOut()');
}
// Settlements with partners: coordinator page, partner view, two tabs, translations.
{
  const store = () => JSON.parse(memory.get('pog-impact-v2'));
  const saved = () => store().ledger;
  const write = ledger => memory.set('pog-impact-v2', JSON.stringify({ ...store(), ledger }));
  const as = role => run(`PawsAuth.signIn('${role}')`);
  const submit = id => nodes.get(id).submit({ preventDefault() {} });
  const status = () => nodes.get('#settle-status').textContent;
  const makeCoupon = (dog, offer) => {
    as('caregiver');
    run(`createHelpRequest(${JSON.stringify({ dog, offer, reason: 'Needed' })})`);
    as('coordinator');
    assert.equal(run(`deskApprove(${JSON.stringify(saved().requests.at(-1).id)})`).issued, true);
    return saved().coupons.at(-1);
  };
  const redeemAt = (coupon, partner, place) => {
    run(`partnerSignIn(${JSON.stringify(partner)}, ${JSON.stringify(place)})`);
    assert.equal(run(`partnerRedeem(${JSON.stringify(coupon.code)}).ok`), true);
  };
  const form = (partner, place, from, to) => {
    nodes.get('#settle-partner').value = partner;
    nodes.get('#settle-location').value = place;
    nodes.get('#settle-from').value = from;
    nodes.get('#settle-to').value = to;
  };
  // A day as the date fields write it, `offset` days from today (this device's time zone).
  const day = (offset = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  };
  run('resetDemo()');
  write(
    JSON.parse(
      run(`JSON.stringify(PawsLedger.addDonation(ledger, { id: 'general-gift', amount: 80000,
        actor: 'demo-donor-alex', now: Date.now() }).state)`),
    ),
  );
  as('coordinator');
  assert.equal(run("deskMove('800')").ok, true);
  const bag = makeCoupon('luna', 'food|bramblepaw');
  const leash = makeCoupon('milo', 'leash|bramblepaw');
  const toy = makeCoupon('sunny', 'toy|bramblepaw');
  const visit = makeCoupon('milo', 'exam|fernhollow');
  redeemAt(bag, 'bramblepaw', 'bramblepaw-tbilisi');
  redeemAt(leash, 'bramblepaw', 'bramblepaw-batumi');
  redeemAt(visit, 'fernhollow', 'fernhollow-tbilisi');
  // `toy` stays issued. Let the three redemptions happen at known times: noon yesterday,
  // the first and the last moment of today.
  const startOfToday = run('(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); })()');
  const nextMidnight = run(`nextDayStart(${startOfToday})`);
  {
    const l = saved();
    l.coupons.find(c => c.id === bag.id).redeemedAt = startOfToday - 12 * 3600 * 1000;
    l.coupons.find(c => c.id === leash.id).redeemedAt = startOfToday;
    l.coupons.find(c => c.id === visit.id).redeemedAt = nextMidnight - 1;
    write(l);
  }

  // Access: only the coordinator opens the page; the link is shown to the coordinator only.
  for (const role of ['donor', 'caregiver']) {
    as(role);
    run("navigate('/members/settlements')");
    assert.equal(location.pathname, '/members', role + ' cannot open the settlements page');
  }
  run("PawsAuth.signIn('partner', { partner: 'bramblepaw', location: 'bramblepaw-tbilisi' })");
  run("navigate('/members/settlements')");
  assert.equal(location.pathname, '/members', 'A partner cannot open the settlements page');
  assert.equal(nodes.get('#member-settlements-link').hidden, true);
  assert.equal(run('createSettlementNow({ partner: partnerById("bramblepaw"), location: null, period: settlementPeriod("2000-01-01", "2100-01-01") }).reason'), 'not_allowed');
  assert.equal(run('paySettlementNow("x", "2020-01-01", "").reason'), 'not_allowed');
  as('coordinator');
  run("navigate('/members/settlements')");
  assert.equal(location.pathname, '/members/settlements');
  assert.equal(nodes.get('#member-settlements-link').hidden, false);
  assert.match(html, /No real payment is made here/);
  assert.match(nodes.get('#settle-list').innerHTML, /No settlements yet\./);
  // The chain asks for a place; a single-place partner does not.
  form('bramblepaw', '', '', '');
  nodes.get('#settle-partner').change();
  assert.equal(nodes.get('#settle-location-row').hidden, false);
  assert.match(nodes.get('#settle-location').innerHTML, /All locations[\s\S]*Tbilisi[\s\S]*Kutaisi[\s\S]*Batumi/);
  form('fernhollow', '', '', '');
  nodes.get('#settle-partner').change();
  assert.equal(nodes.get('#settle-location-row').hidden, true);

  // The period: both days are included, and a bad period gives a message.
  assert.equal(run(`settlementPeriod(${JSON.stringify(day())}, ${JSON.stringify(day())}).from`), startOfToday);
  assert.equal(run(`settlementPeriod(${JSON.stringify(day())}, ${JSON.stringify(day())}).to`), nextMidnight);
  assert.equal(run('settlementPeriod("", "2026-01-01").reason'), 'no_period');
  assert.equal(run('settlementPeriod("2026-02-30", "2026-03-01").reason'), 'no_period');
  assert.equal(run('settlementPeriod("2026-03-02", "2026-03-01").reason'), 'period_order');
  form('bramblepaw', '', day(), '');
  submit('#settle-form');
  assert.equal(status(), 'Choose the first and the last day of the period.');
  form('bramblepaw', '', day(), day(-1));
  submit('#settle-form');
  assert.equal(status(), 'The last day cannot be before the first day.');
  assert.equal(saved().settlements.length, 0);

  // Preview: today only, every place. The coupon redeemed yesterday is not in it.
  form('bramblepaw', '', day(), day());
  submit('#settle-form');
  let preview = nodes.get('#settle-preview').innerHTML;
  assert.match(preview, /1 coupon, total 25 GEL/);
  assert.match(preview, /A leash/);
  assert.doesNotMatch(preview, /A bag of food/);
  assert.match(preview, /data-settle="create"/);
  // Yesterday and today: both coupons of the partner, the other partner's coupon never.
  form('bramblepaw', '', day(-1), day());
  submit('#settle-form');
  preview = nodes.get('#settle-preview').innerHTML;
  assert.match(preview, /2 coupons, total 95 GEL/);
  assert.doesNotMatch(preview, /vet check/i);
  // One place of the chain.
  form('bramblepaw', 'bramblepaw-tbilisi', day(-1), day());
  submit('#settle-form');
  preview = nodes.get('#settle-preview').innerHTML;
  assert.match(preview, /1 coupon, total 70 GEL/);
  assert.doesNotMatch(preview, /A leash/);
  // An empty period: a clear message, no button, nothing created.
  form('bramblepaw', '', day(-30), day(-20));
  submit('#settle-form');
  preview = nodes.get('#settle-preview').innerHTML;
  assert.match(preview, /No redeemed coupons are waiting for a settlement in this period\. Nothing can be created\./);
  assert.doesNotMatch(preview, /data-settle="create"/);
  const before = JSON.stringify(saved());
  assert.equal(run("runSettleAction('create').reason"), 'nothing_to_settle');
  assert.match(status(), /Nothing to settle/);
  assert.equal(JSON.stringify(saved()), before, 'An empty period creates nothing');

  // Create for one place; the coupons and the total are fixed.
  form('bramblepaw', 'bramblepaw-tbilisi', day(-1), day());
  submit('#settle-form');
  // Two tabs: the other tab creates the same settlement first. This tab then creates nothing.
  const otherTab = JSON.parse(
    run(`JSON.stringify(PawsLedger.createSettlement(ledger, { id: 'other-tab', partnerId: 'bramblepaw',
      location: 'bramblepaw-tbilisi', from: ${startOfToday - 86400000}, to: ${nextMidnight}, actor: 'other', now: Date.now() }).state)`),
  );
  write(otherTab);
  assert.equal(run("runSettleAction('create').reason"), 'nothing_to_settle');
  assert.equal(saved().settlements.length, 1, 'A coupon is in one settlement only');
  assert.equal(saved().settlements[0].id, 'other-tab');
  // Back to the state before the other tab, to go on with this tab's own settlement.
  write(JSON.parse(before));
  // The list on the page is now out of date: it is shown again before anything is created.
  assert.equal(run("runSettleAction('create').reason"), 'list_changed');
  assert.equal(saved().settlements.length, 0);
  assert.equal(run("runSettleAction('create').ok"), true);
  assert.equal(status(), 'Settlement created: 1 coupon, total 70 GEL.');
  assert.equal(saved().settlements.length, 1);
  const st = saved().settlements[0];
  assert.deepEqual(st.couponIds, [bag.id]);
  assert.equal(st.total, 7000);
  assert.equal(st.location, 'bramblepaw-tbilisi');
  assert.equal(st.status, 'open');
  // Pressing the button again finds nothing left.
  assert.equal(run("runSettleAction('create').reason"), 'nothing_to_settle');
  assert.equal(saved().settlements.length, 1);
  assert.match(nodes.get('#settle-list').innerHTML, /Bramblepaw Pet Shops/);
  assert.match(nodes.get('#settle-list').innerHTML, /Tbilisi · /);
  assert.match(nodes.get('#settle-list').innerHTML, /1 coupon, total 70 GEL/);
  assert.match(nodes.get('#settle-list').innerHTML, /Not paid yet/);
  assert.match(nodes.get('#settle-list').innerHTML, /data-settle="pay"/);
  assert.equal(run('PawsLedger.checkInvariants(ledger).length'), 0);
  // The coordinator desk can no longer undo a coupon that is in a settlement.
  run("navigate('/members/coordinator')");
  assert.doesNotMatch(nodes.get('#desk-redeemed').innerHTML, /A bag of food/);

  // Owed, spent and paid per partner.
  run("navigate('/members/settlements')");
  let sums = nodes.get('#settle-partners').innerHTML;
  assert.match(sums, /Bramblepaw Pet Shops[\s\S]*Spent on redeemed coupons: 95 GEL[\s\S]*Owed, not paid yet: 95 GEL[\s\S]*Not in a settlement yet: 25 GEL[\s\S]*In settlements not paid yet: 70 GEL[\s\S]*Paid: 0 GEL/);
  assert.match(sums, /Fernhollow[\s\S]*Spent on redeemed coupons: 40 GEL[\s\S]*Owed, not paid yet: 40 GEL/);

  // The partner sees the settlement with the same coupons and total, and what is still owed.
  run("partnerSignIn('bramblepaw', 'bramblepaw-kutaisi')");
  let owned = nodes.get('#partner-owed').innerHTML,
    theirs = nodes.get('#partner-settlements').innerHTML;
  assert.match(owned, /Still owed to you: 95 GEL/);
  assert.match(owned, /Paid to you: 0 GEL/);
  assert.match(theirs, /1 coupon, total 70 GEL/);
  assert.match(theirs, /A bag of food/);
  assert.match(theirs, /Tbilisi/);
  assert.match(theirs, /Not paid yet/);
  assert.doesNotMatch(theirs, /A leash|Alex|Nino|Luna/);
  // Another partner sees none of it.
  run("partnerSignIn('fernhollow', 'fernhollow-tbilisi')");
  assert.match(nodes.get('#partner-settlements').innerHTML, /You have no settlements yet\./);
  assert.match(nodes.get('#partner-owed').innerHTML, /Still owed to you: 40 GEL/);
  assert.equal(run('partnerSettlementData().settlements.length'), 0);

  // Pay: a day and an optional reference; once only; no donation balance changes.
  as('coordinator');
  run("navigate('/members/settlements')");
  const donations = JSON.stringify(saved().donations);
  // The fields of a settlement are drawn when the page is, so the fake page needs them here.
  assert.match(nodes.get('#settle-list').innerHTML, new RegExp(`id="paid-on-${st.id}" type="date"[^>]*max="`));
  assert.match(nodes.get('#settle-list').innerHTML, new RegExp(`id="paid-ref-${st.id}" type="text"[^>]*maxlength="100"`));
  nodes.set(`#paid-on-${st.id}`, element());
  nodes.set(`#paid-ref-${st.id}`, element());
  nodes.get(`#paid-on-${st.id}`).value = '';
  assert.equal(run(`runSettleAction('pay', ${JSON.stringify(st.id)}).reason`), 'no_paid_day');
  assert.equal(status(), 'Choose the day the payment was made.');
  assert.equal(saved().settlements[0].status, 'open');
  nodes.get(`#paid-on-${st.id}`).value = day(1);
  assert.equal(run(`runSettleAction('pay', ${JSON.stringify(st.id)}).reason`), 'invalid_time');
  assert.equal(status(), 'The payment day cannot be in the future.');
  assert.equal(saved().settlements[0].status, 'open');
  nodes.get(`#paid-on-${st.id}`).value = day(-1);
  nodes.get(`#paid-ref-${st.id}`).value = 'Transfer 42';
  assert.equal(run(`runSettleAction('pay', ${JSON.stringify(st.id)}).ok`), true);
  assert.match(status(), /Marked as paid\. No real payment was made by this page\./);
  const done = saved().settlements[0];
  assert.equal(done.status, 'paid');
  assert.equal(done.paidAt, run(`dayStart(${JSON.stringify(day(-1))})`), 'The paid day is the one chosen');
  assert.equal(done.reference, 'Transfer 42');
  assert.equal(saved().coupons.find(c => c.id === bag.id).status, 'paid');
  assert.equal(JSON.stringify(saved().donations), donations, 'Paying moves no donation money');
  assert.match(nodes.get('#settle-list').innerHTML, /Payment reference: Transfer 42/);
  assert.doesNotMatch(nodes.get('#settle-list').innerHTML, /data-settle="pay"/);
  // Paying twice, also from an old page, is refused and keeps the first date and reference.
  nodes.get(`#paid-on-${st.id}`).value = day(0);
  assert.equal(run(`runSettleAction('pay', ${JSON.stringify(st.id)}).reason`), 'already_paid');
  assert.equal(status(), 'This settlement is already marked as paid.');
  assert.equal(JSON.stringify(saved().settlements[0]), JSON.stringify(done));
  assert.equal(saved().history.filter(h => h.action === 'settlement_paid').length, 1);
  sums = nodes.get('#settle-partners').innerHTML;
  assert.match(sums, /Bramblepaw Pet Shops[\s\S]*Spent on redeemed coupons: 95 GEL[\s\S]*Owed, not paid yet: 25 GEL[\s\S]*Paid: 70 GEL/);

  // The partner sees the payment.
  run("partnerSignIn('bramblepaw', 'bramblepaw-batumi')");
  assert.match(nodes.get('#partner-owed').innerHTML, /Still owed to you: 25 GEL/);
  assert.match(nodes.get('#partner-owed').innerHTML, /Paid to you: 70 GEL/);
  assert.match(nodes.get('#partner-settlements').innerHTML, /Payment reference: Transfer 42/);
  assert.match(nodes.get('#partner-settlements').innerHTML, /Paid on /);

  // Edges of a period at midnight: yesterday's last moment is not in "today"; today's first is.
  as('coordinator');
  {
    const l = saved();
    l.coupons.find(c => c.id === leash.id).redeemedAt = startOfToday - 1;
    write(l);
  }
  run("navigate('/members/settlements')");
  form('bramblepaw', '', day(), day());
  submit('#settle-form');
  assert.match(nodes.get('#settle-preview').innerHTML, /No redeemed coupons are waiting/);
  {
    const l = saved();
    l.coupons.find(c => c.id === leash.id).redeemedAt = startOfToday;
    write(l);
  }
  submit('#settle-form');
  assert.match(nodes.get('#settle-preview').innerHTML, /1 coupon, total 25 GEL/);
  {
    const l = saved();
    l.coupons.find(c => c.id === leash.id).redeemedAt = nextMidnight;
    write(l);
  }
  submit('#settle-form');
  assert.match(nodes.get('#settle-preview').innerHTML, /No redeemed coupons are waiting/);
  assert.equal(run('PawsLedger.checkInvariants(ledger).length'), 0);

  // Other languages.
  run("setLanguage('ka')");
  assert.match(nodes.get('#settle-partners').innerHTML, /გადახდილია: /);
  run("setLanguage('ru')");
  assert.match(nodes.get('#settle-partners').innerHTML, /Оплачено: /);
  assert.match(nodes.get('#settle-list').innerHTML, /Номер платежа: Transfer 42/);
  run("setLanguage('en')");
  run('resetDemo();PawsAuth.signOut()');
}
// Where the money went: the donor's path from gift to result, the dog's public page, the
// transparency totals, and money that comes back.
{
  const L = require('../assets/ledger.js');
  const saved = () => JSON.parse(run('JSON.stringify(ledger)'));
  const write = state => run(`savedImpact(records, careEvents, ${JSON.stringify(state)}); loadSaved()`);
  const ok = out => {
    assert.equal(out.ok, true, 'Expected success, got ' + JSON.stringify(out.reason));
    return out.state;
  };
  const as = role => run(`PawsAuth.signIn('${role}')`);
  const impact = () => nodes.get('#my-allocations').innerHTML;
  const dogPage = () => nodes.get('#dog-detail-content').innerHTML;
  const gel = tetri => run(`gelText(${tetri})`);
  const PHOTO = 'data:image/jpeg;base64,AAAA';
  const NINO = 'demo-caregiver-nino';
  const MARIAM = 'demo-coordinator-mariam';
  run('resetDemo()');
  run('PawsAuth.signOut()');
  // Another donor already gave 10 GEL for Luna's leash, so a 25 GEL leash is paid by two donors.
  write(
    ok(L.addDonation(saved(), { id: 'other-gift', dog: 'luna', item: 'leash', amount: 1000, donor: 'other-donor', actor: 'other-donor', now: Date.now() })),
  );
  as('donor');
  run("add('leash','luna');confirmPledge()");
  assert.equal(run('myRecords().length'), 4, 'The donor gave a leash for Luna');
  as('caregiver');
  assert.equal(run("createHelpRequest({ dog: 'luna', offer: 'leash|bramblepaw', reason: 'A leash for Luna' }).ok"), true);
  as('coordinator');
  assert.equal(run(`deskApprove(${JSON.stringify(saved().requests[0].id)}).issued`), true);
  const coupon = saved().coupons[0];
  assert.deepEqual(coupon.allocations.map(a => a.amount), [1000, 1500]);

  // The donor sees the purpose, the four amounts, the coupon, the partner and the own share.
  as('donor');
  run("navigate('/members/impact')");
  let card = impact().split('<article').find(c => c.includes('Your share')) || '';
  assert.match(card, /Available<\/span><b>10 GEL<\/b>[\s\S]*Reserved<\/span><b>15 GEL<\/b>[\s\S]*Spent<\/span><b>0 GEL<\/b>[\s\S]*Confirmed<\/span><b>0 GEL<\/b>/);
  assert.match(card, /allocation-title">[^<]*<\/div><div class="muted">Luna/);
  assert.match(card, /<strong>[^<]*<\/strong> · <span translate="no">Bramblepaw Pet Shops<\/span> · [^<]*<span class="tag">Coupon issued<\/span>/);
  assert.match(card, /Your share: 15 GEL of 25 GEL\. Other gifts paid the rest\./);
  assert.doesNotMatch(card, /other-donor|other-gift|10 GEL<\/b><\/div><\/div><ul/, 'No other donor');
  assert.ok(!impact().includes(coupon.code), 'No coupon code');

  // Redeemed: spent, not yet confirmed. The volunteer adds the result; nothing is shown early.
  write(ok(L.redeemCoupon(saved(), { code: coupon.code, partnerId: 'bramblepaw', location: 'bramblepaw-tbilisi', actor: 'clerk', now: Date.now() })));
  run("navigate('/members/impact')");
  card = impact().split('<article').find(c => c.includes('Your share')) || '';
  assert.match(card, /Spent<\/span><b>15 GEL<\/b>[\s\S]*Confirmed<\/span><b>0 GEL<\/b>/);
  assert.match(card, /<span class="tag">Used<\/span>/);
  assert.doesNotMatch(card, /<span class="tag">Verified<\/span>/);
  as('caregiver');
  run("navigate('/members/coupons')");
  assert.equal(run(`openCoupon(${JSON.stringify(coupon.id)})`), true);
  assert.match(nodes.get('#dialog-body').innerHTML, /id="result-photo" type="file" accept="image\/\*"[\s\S]*id="result-note"[\s\S]*data-result-save=/);
  assert.match(nodes.get('#dialog-body').innerHTML, /<label for="result-photo">/);
  nodes.set('#result-note', { ...element(), value: '' });
  nodes.set('#result-photo', { ...element(), files: [] });
  nodes.set('#result-status', element());
  run(`saveResult(${JSON.stringify(coupon.id)})`);
  assert.equal(nodes.get('#result-status').textContent, 'Add a photo or write a note first.');
  assert.equal(saved().coupons[0].result, undefined);
  nodes.get('#result-note').value = 'Luna loves it';
  run(`saveResult(${JSON.stringify(coupon.id)})`);
  assert.equal(saved().coupons[0].result.note, 'Luna loves it');
  assert.equal(saved().coupons[0].result.by, NINO);
  assert.match(nodes.get('#dialog-body').innerHTML, /Waiting for a coordinator to confirm the result\./);
  write(ok(L.addResult(saved(), { couponId: coupon.id, photo: PHOTO, actor: NINO, now: Date.now() })));
  // A donor cannot add a result, and only the requester sees the coupon.
  as('donor');
  assert.equal(run(`saveResult(${JSON.stringify(coupon.id)}), openCoupon(${JSON.stringify(coupon.id)})`), false);
  as('coordinator');
  assert.equal(run(`openCoupon(${JSON.stringify(coupon.id)})`), false, 'Not the coordinator\u2019s own coupon');

  // The dog's page, signed out: the item and the day, but no price, code, names or note.
  run('PawsAuth.signOut()');
  run("navigate('/dogs/luna')");
  let page = dogPage();
  assert.match(page, /Received: [^<]*<\/span><span class="tag">Received<\/span>/);
  assert.match(page, /Waiting for a coordinator to confirm the result\./);
  assert.doesNotMatch(page, /data:image\/jpeg/, 'The photo waits for the confirmation');
  const secrets = [coupon.code, coupon.code.slice(0, 8), 'Nino', 'Mariam', 'Alex', 'other-donor', 'Bramblepaw', 'Luna loves it', 'demo-', 'clerk'];
  for (const secret of secrets) assert.ok(!page.includes(secret), 'The public page shows ' + secret);
  assert.ok(!page.includes(gel(2500)), 'No price');

  // A coordinator other than the requester confirms; the requester cannot.
  as('coordinator');
  run("navigate('/members/coordinator')");
  const waiting = nodes.get('#desk-results').innerHTML;
  assert.match(waiting, /Luna loves it/);
  assert.match(waiting, /data-desk="confirm"/);
  assert.match(waiting, /alt="Photo of the result"/);
  assert.doesNotMatch(waiting, / disabled/);
  // The coordinator's own request: its button is off, and the ledger refuses anyway.
  let s = saved();
  s = ok(L.addDonation(s, { id: 'own-gift', dog: 'luna', item: 'deworm', amount: 1800, donor: 'other-donor', actor: 'other-donor', now: Date.now() }));
  s = ok(L.createRequest(s, { id: 'own-request', dog: 'luna', item: 'deworm', requester: MARIAM, partnerId: 'bramblepaw', price: 1800, now: Date.now() }));
  s = ok(L.approveRequest(s, { requestId: 'own-request', actor: NINO, now: Date.now() }));
  s = ok(L.issueCoupon(s, { couponId: 'own-coupon', code: 'OWNCODE2345678ABCDE', requestId: 'own-request', partnerId: 'bramblepaw', price: 1800, actor: NINO, now: Date.now() }));
  s = ok(L.redeemCoupon(s, { code: 'OWNCODE2345678ABCDE', partnerId: 'bramblepaw', location: 'bramblepaw-tbilisi', actor: 'clerk', now: Date.now() }));
  s = ok(L.addResult(s, { couponId: 'own-coupon', note: 'Mine', actor: MARIAM, now: Date.now() }));
  write(s);
  run("navigate('/members/coordinator')");
  const own = nodes.get('#desk-results').innerHTML.split('<article').find(c => c.includes('own-coupon')) || '';
  assert.match(own, /data-desk="confirm" data-id="own-coupon"[^>]* disabled/);
  assert.match(own, /You cannot confirm the result of your own request\./);
  assert.equal(run("runDeskAction('confirm', 'own-coupon', '').reason"), 'own_result');
  assert.equal(saved().coupons.find(c => c.id === 'own-coupon').verifiedAt, undefined);
  assert.match(nodes.get('#desk-status').textContent, /You cannot confirm the result of your own request\./);
  assert.equal(run(`runDeskAction('confirm', ${JSON.stringify(coupon.id)}, '').ok`), true);
  assert.equal(saved().coupons[0].verifiedBy, MARIAM);
  assert.match(nodes.get('#desk-status').textContent, /Result confirmed\./);
  assert.doesNotMatch(nodes.get('#desk-results').innerHTML, /Luna loves it/);
  assert.equal(run(`runDeskAction('confirm', ${JSON.stringify(coupon.id)}, '').reason`), 'already_verified');

  // The donor now sees Verified, the confirmed amount, the volunteer's note and photo.
  as('donor');
  run("navigate('/members/impact')");
  card = impact().split('<article').find(c => c.includes('Your share')) || '';
  assert.match(card, /<span class="tag">Verified<\/span>/);
  assert.match(card, /Confirmed<\/span><b>15 GEL<\/b>/);
  assert.match(card, /Note from the volunteer: Luna loves it/);
  // The short status agrees with the amounts, and only new gifts lose the older expense form.
  // This gift used 15 of its 25 GEL, so it is spent in part.
  const leash = run("JSON.stringify(myRecords().find(r => r.need === 'leash'))");
  assert.equal(JSON.parse(leash).stage, 1);
  assert.equal(JSON.parse(leash).spentAmount, Math.round((100 * JSON.parse(leash).amount * 15) / 25) / 100);
  run("openAllocation(myRecords().find(r => r.need === 'leash').id)");
  assert.match(nodes.get('#dialog-body').innerHTML, /class="trail"/);
  assert.doesNotMatch(nodes.get('#dialog-body').innerHTML, /data-care-record|not yet spent/);
  assert.match(card, /<img class="receipt-photo"[^>]*src="data:image\/jpeg;base64,AAAA"[^>]*alt="Photo of the result"/);
  // The public page now shows Verified and the photo, still without private data.
  run('PawsAuth.signOut()');
  run("navigate('/dogs/luna')");
  page = dogPage();
  assert.match(page, /<span class="tag">Verified<\/span>/);
  assert.match(page, /A coordinator confirmed the result\./);
  assert.match(page, /src="data:image\/jpeg;base64,AAAA"/);
  for (const secret of secrets) assert.ok(!page.includes(secret), 'The public page shows ' + secret);
  // Nobody else's dog is touched.
  run("navigate('/dogs/milo')");
  assert.doesNotMatch(dogPage(), /Received: /);

  // Badges count only money that was used: a unit that was paid in part is not counted yet, a
  // day of food counts per whole day spent, and the examples keep their stored status.
  const used = (record, donations) => run(`usedUnits(${JSON.stringify(record)}, { donations: ${JSON.stringify(donations)} })`);
  const part = (id, amount, spent) => ({ id, amount, spent, bSpent: 0 });
  as('donor');
  assert.equal(run('usedUnits(myRecords().at(-1), ledger)'), 0, 'Only 15 of 25 GEL were used');
  assert.equal(used({ ledgerIds: ['a', 'b'], units: 2 }, [part('a', 100, 100), part('b', 100, 50)]), 1);
  assert.equal(used({ ledgerIds: ['a'], units: 5, purpose: 'day' }, [part('a', 1750, 700)]), 2);
  assert.equal(used({ ledgerIds: ['a'], units: 1, purpose: 'day' }, [part('a', 350, 350)]), 1);
  assert.equal(used({ ledgerIds: ['a'], units: 2 }, []), 0, 'A missing donation counts for nothing');
  assert.equal(used({ units: 3 }, []), 3, 'Examples and older gifts keep their status');

  // The totals of the transparency page are those of the ledger.
  run('PawsAuth.signOut()');
  run("navigate('/transparency')");
  const totals = L.totals(saved());
  const totalsHtml = nodes.get('#transparency-totals').innerHTML;
  for (const [label, value] of [
    ['Received', totals.received],
    ['Reserved', totals.reserved],
    ['Spent', totals.spent],
    ['Owed to partners', totals.owed],
  ])
    assert.ok(totalsHtml.includes('<span class="trail-label">' + label + '</span><b>' + gel(value) + '</b>'), label + ' ' + gel(value));
  assert.equal(totals.owed, 2500 + 1800, 'Both redeemed coupons are owed');
  assert.equal(totals.received, totals.available + totals.reserved + totals.spent);
  assert.doesNotMatch(totalsHtml, /Alex|Nino|other-donor|demo-/, 'Only totals');

  // Expired or cancelled: the money is available again, and the donor is told it was not lost.
  as('donor');
  assert.ok(!run("addGift('luna', 20)"), 'No error');
  run('confirmPledge()');
  as('caregiver');
  run("createHelpRequest({ dog: 'luna', offer: 'toy|bramblepaw', reason: 'A toy' })");
  as('coordinator');
  const second = saved().requests.find(r => r.reason === 'A toy');
  assert.equal(run(`deskApprove(${JSON.stringify(second.id)}).issued`), true);
  const secondCoupon = saved().coupons.find(c => c.requestId === second.id);
  s = saved();
  s.coupons.find(c => c.id === secondCoupon.id).expiresAt = 1;
  write(s);
  as('donor');
  run("navigate('/members/impact')");
  assert.match(impact(), /<span class="tag">Expired<\/span>/);
  assert.match(impact(), /This money is available again\. It was not lost\./);
  assert.equal(saved().coupons.find(c => c.id === secondCoupon.id).status, 'issued', 'The page does not change data');
  as('coordinator');
  assert.equal(run(`deskCancel(${JSON.stringify(secondCoupon.id)}, 'No longer needed').ok`), true);
  as('donor');
  run("navigate('/members/impact')");
  assert.match(impact(), /<span class="tag">Cancelled<\/span>/);
  assert.match(impact(), /This money is available again\. It was not lost\./);
  assert.equal(saved().donations.filter(d => d.donor === 'demo-donor-alex').reduce((t, d) => t + d.reserved, 0), 0);
  // The languages.
  run("setLanguage('ru')");
  assert.match(impact(), /Доступно[\s\S]*Зарезервировано[\s\S]*Потрачено[\s\S]*Подтверждено/);
  assert.match(impact(), /Эти деньги снова доступны\. Они не потеряны\./);
  run("setLanguage('ka')");
  assert.match(impact(), /ეს თანხა ისევ ხელმისაწვდომია\. ის არ დაკარგულა\./);
  run('PawsAuth.signOut()');
  run("navigate('/transparency')");
  assert.match(nodes.get('#transparency-totals').innerHTML, /ვალი/);
  run("setLanguage('ru')");
  assert.match(nodes.get('#transparency-totals').innerHTML, /Долг перед партнёрами/);
  run("setLanguage('en')");
  run('resetDemo();PawsAuth.signOut()');
}
// Scanning a coupon QR code on the partner desk, with a fake camera and a fake reader. The
// camera is asked for only after the button, a good code is checked once and never redeemed,
// anything else is refused in plain words, and the camera is released in every case.
async function scanTests() {
  const store = () => JSON.parse(memory.get('pog-impact-v2'));
  const saved = () => store().ledger;
  const raw = () => memory.get('pog-impact-v2');
  const as = role => run(`PawsAuth.signIn('${role}')`);
  const flush = () => new Promise(resolve => setImmediate(resolve));
  // The page that has focus: the dialog remembers it to give focus back when it closes.
  Object.defineProperty(document, 'activeElement', { configurable: true, get: () => focused });
  const originals = {
    setTimeout: ctx.setTimeout,
    clearTimeout: ctx.clearTimeout,
    createElement: document.createElement,
  };

  // Frames are run by hand: the fake timer keeps what was scheduled.
  const timers = new Map();
  let timerId = 1;
  ctx.setTimeout = (fn, ms) => {
    // Only the frame reader and the banner timer of the scan are kept; other timers (a toast)
    // are not part of this test.
    if (!String(fn).includes('scanTick') && !String(fn).includes('scanBannerOff')) return 0;
    timers.set(timerId, { fn, ms });
    return timerId++;
  };
  ctx.clearTimeout = id => timers.delete(id);
  const pending = name => [...timers].filter(([, t]) => String(t.fn).includes(name));
  const runTimer = (name, what) => {
    const entry = pending(name)[0];
    assert.ok(entry, what);
    timers.delete(entry[0]);
    entry[1].fn();
  };
  const tick = () => runTimer('scanTick', 'A frame is scheduled');
  const expireBanner = () => runTimer('scanBannerOff', 'The banner has a timer');

  // The fake camera: every request waits until the test answers it.
  const requests = [];
  const tracks = [];
  const makeStream = () => {
    const track = { stopped: false, stop() { this.stopped = true; } };
    tracks.push(track);
    return { getTracks: () => [track], track };
  };
  // The fake vibration motor: what the page asked for.
  const vibrations = [];
  const useCamera = () => {
    ctx.navigator = {
      vibrate: pattern => {
        vibrations.push(JSON.parse(JSON.stringify(pattern))); // a copy made in this realm
        return true;
      },
      mediaDevices: {
        getUserMedia: constraints => new Promise((resolve, reject) => requests.push({ constraints, resolve, reject })),
      },
    };
  };
  const live = () => tracks.filter(t => !t.stopped).length;
  // The fake reader returns what the test sets and remembers how it was called.
  let reading = null;
  const reads = [];
  const useReader = () => {
    ctx.jsQR = (data, width, height, options) => {
      reads.push({ width, height, options });
      return reading;
    };
  };
  // The page: a video that is ready, a canvas that draws nothing, and a place for scripts.
  const video = nodes.get('#partner-scan-video');
  Object.assign(video, { readyState: 4, videoWidth: 1280, videoHeight: 720, play: async () => {}, pause() {}, srcObject: null });
  const scripts = [];
  document.head = { append: node => scripts.push(node) };
  const draws = [];
  document.createElement = tag =>
    tag === 'canvas'
      ? {
          width: 0,
          height: 0,
          getContext: () => ({
            drawImage: (v, x, y, w, h) => draws.push([w, h]),
            getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(4), width: w, height: h }),
          }),
        }
      : element();
  const statusNode = nodes.get('#partner-scan-status');
  let statusText = '';
  let statusWrites = 0;
  Object.defineProperty(statusNode, 'textContent', {
    configurable: true,
    get: () => statusText,
    set: value => {
      statusWrites++;
      statusText = value;
    },
  });
  const status = () => statusText;
  const panel = nodes.get('#partner-scan');
  const startButton = nodes.get('#partner-scan-start');
  const stopButton = nodes.get('#partner-scan-stop');
  const code = () => nodes.get('#partner-code');
  const result = () => nodes.get('#partner-result').innerHTML;
  // The banner over the picture: how often its words were written (a screen reader hears each
  // write once), and the picture frame that is scrolled into view.
  const banner = nodes.get('#partner-scan-banner');
  const bannerNode = nodes.get('#partner-scan-banner-text');
  let bannerWrites = 0;
  let bannerWords = '';
  Object.defineProperty(bannerNode, 'textContent', {
    configurable: true,
    get: () => bannerWords,
    set: value => {
      if (value) bannerWrites++;
      bannerWords = value;
    },
  });
  const NOT_COUPON = 'This is not a coupon. Point the camera at the QR code of a coupon.';
  const scrolls = [];
  nodes.get('#partner-scan-frame').scrollIntoView = options => scrolls.push(options);
  // The result window and its buttons.
  const dialogText = () => nodes.get('#dialog-body').innerHTML;
  const windowOpen = () => run('scanDialog') !== null;
  const pressScan = action => {
    const target = {
      closest: selector => (selector.includes('data-scan-action') ? { dataset: { scanAction: action } } : null),
    };
    events.click.forEach(f => f({ target }));
  };
  const scanCoupon = async text => {
    fresh();
    await scanning();
    reading = { data: text };
    tick();
  };
  const press = async button => {
    button.click();
    await flush();
  };
  const answer = async (index, value) => {
    requests[index].resolve(value);
    await flush();
  };
  const fail = async (index, name) => {
    requests[index].reject({ name });
    await flush();
  };
  const fresh = () => {
    requests.length = 0;
    tracks.length = 0;
    reads.length = 0;
    draws.length = 0;
    scripts.length = 0;
    vibrations.length = 0;
    scrolls.length = 0;
    timers.clear();
    reading = null;
  };
  const released = () => {
    assert.equal(live(), 0, 'The camera is released');
    assert.equal(panel.hidden, true, 'The picture is hidden');
    assert.equal(video.srcObject, null);
    assert.equal(timers.size, 0, 'No frame is read any more');
    assert.equal(run('partnerScan'), null);
    assert.equal(startButton.disabled, false);
  };
  const scanning = async () => {
    await press(startButton);
    await answer(requests.length - 1, makeStream());
  };
  const makeCoupon = (dog, offer) => {
    as('caregiver');
    run(`createHelpRequest(${JSON.stringify({ dog, offer, reason: 'Needed' })})`);
    as('coordinator');
    const request = saved().requests.at(-1);
    assert.equal(run(`deskApprove(${JSON.stringify(request.id)})`).issued, true);
    return saved().coupons.at(-1);
  };
  const signInPartner = (partner, place) => {
    run(`partnerSignIn(${JSON.stringify(partner)}, ${JSON.stringify(place)})`);
    assert.equal(location.pathname, '/members/partner');
  };
  const storage = key => events['window:storage'].forEach(f => f({ key }));

  // What the page promises in its markup.
  assert.match(html, /<button class="btn sec" type="button" id="partner-scan-start">Scan QR code<\/button>/);
  assert.match(html, /<video id="partner-scan-video" playsinline muted /);
  assert.match(html, /id="partner-scan-stop">Stop scanning<\/button>/);
  assert.match(html, /id="partner-scan-status" role="status" aria-live="polite"/);
  // The banner is inside the area of the video, an alert, hidden at first, with an icon that is hidden from screen readers.
  assert.match(html, /<div class="scan-frame" id="partner-scan-frame">\s*<video id="partner-scan-video"[^>]*><\/video>\s*<div class="scan-banner" id="partner-scan-banner" role="alert" hidden><span class="scan-banner-icon" aria-hidden="true">[^<]*<\/span><span id="partner-scan-banner-text"><\/span><\/div>\s*<\/div>/);
  assert.doesNotMatch(html, /jsQR/, 'The reader is not loaded with the page');
  assert.match(html, /no picture is saved or sent anywhere/);

  run('resetDemo()');
  // Enough free money for two coupons: a general gift of 500 GEL moved to the site budget.
  memory.set(
    'pog-impact-v2',
    JSON.stringify({
      ...store(),
      ledger: JSON.parse(
        run(`JSON.stringify(PawsLedger.addDonation(ledger, { id: 'general-gift', amount: 50000,
          actor: 'demo-donor-alex', now: Date.now() }).state)`),
      ),
    }),
  );
  as('coordinator');
  assert.equal(run("deskMove('500')").ok, true);
  const coupon = makeCoupon('milo', 'exam|fernhollow');
  const other = makeCoupon('luna', 'exam|fernhollow');
  const cancelled = makeCoupon('milo', 'exam|fernhollow');
  assert.equal(run(`deskCancel(${JSON.stringify(cancelled.id)}, 'Dog was adopted')`).ok, true);
  const racing = makeCoupon('luna', 'exam|fernhollow');
  panel.hidden = true;
  code().value = '';
  nodes.get('#partner-result').innerHTML = '';
  useCamera();
  signInPartner('fernhollow', 'fernhollow-tbilisi');
  await flush();

  // Opening the page asks for nothing: no camera, no reader.
  assert.equal(requests.length, 0);
  assert.equal(scripts.length, 0);
  assert.equal(panel.hidden, true);

  // What counts as a coupon code: the full code only, never a link or a long text.
  const isCode = text => run(`isCouponCode(${JSON.stringify(text)})`);
  assert.equal(isCode(coupon.code), true);
  assert.equal(isCode(coupon.code.toLowerCase()), true);
  for (const text of ['https://example.com/' + coupon.code, 'javascript:alert(1)', '<img src=x onerror=alert(1)>', '', 'ABCD-EFGH', coupon.code + coupon.code, 'A'.repeat(5000), 'O'.repeat(20), 'ABCDEFGHJKMNPQRSTVWX' + '!'])
    assert.equal(isCode(text), false, text.slice(0, 40));
  assert.equal(run('isCouponCode(42)'), false);

  // Only a partner can scan.
  as('donor');
  await press(startButton);
  assert.equal(requests.length, 0);
  signInPartner('fernhollow', 'fernhollow-tbilisi');

  // The reader is loaded when the button is pressed, and a failed load says so and can be retried.
  await press(startButton);
  assert.equal(scripts.length, 1, 'The reader is loaded on the button');
  assert.equal(scripts[0].src, '/assets/vendor/jsQR.js');
  assert.equal(panel.hidden, false);
  assert.equal(focused, stopButton, 'Focus goes to Stop scanning');
  assert.equal(startButton.disabled, true);
  // The picture with its banner area is scrolled into view; with reduced motion, without animation.
  assert.deepEqual(JSON.parse(JSON.stringify(scrolls)), [{ behavior: 'smooth', block: 'center' }]);
  assert.equal(banner.hidden, true, 'No banner when scanning starts');
  assert.equal(requests.length, 0, 'No camera before the reader is there');
  scripts[0].error();
  await flush();
  assert.match(status(), /The QR reader could not be loaded\. Type the code instead\./);
  assert.equal(requests.length, 0);
  assert.equal(focused, startButton, 'Focus returns to the scan button');
  released();
  await press(startButton);
  assert.equal(scripts.length, 2, 'Pressing again tries to load it again');
  useReader();
  scripts[1].load();
  await flush();
  assert.equal(requests.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(requests[0].constraints)), { video: { facingMode: 'environment' }, audio: false });
  assert.equal(status(), 'Starting the camera…');
  await answer(0, makeStream());
  assert.notEqual(video.srcObject, null, 'The camera picture is shown');
  assert.equal(video.muted, true);
  assert.equal(video.attributes.playsinline, '');
  assert.equal(status(), 'Scanning for a QR code.');
  assert.equal(live(), 1);
  // Frames are read small and not too often.
  assert.equal(timers.size, 1);
  assert.ok([...timers.values()][0].ms >= 100 && [...timers.values()][0].ms <= 200);
  tick();
  assert.deepEqual(JSON.parse(JSON.stringify(reads.at(-1))), {
    width: 640,
    height: 360,
    options: { inversionAttempts: 'dontInvert' },
  });
  assert.deepEqual(draws.at(-1), [640, 360]);
  assert.equal(code().value, '', 'Nothing was read yet');
  assert.equal(timers.size, 1, 'The next frame is scheduled');
  // A small picture is read as it is.
  video.videoWidth = 320;
  video.videoHeight = 240;
  tick();
  assert.deepEqual(draws.at(-1), [320, 240]);
  video.videoWidth = 480;
  video.videoHeight = 1000;
  tick();
  assert.deepEqual(draws.at(-1), [307, 640]);
  video.videoWidth = 1280;
  video.videoHeight = 720;
  // A picture that is not ready is skipped.
  video.readyState = 1;
  const readCount = reads.length;
  tick();
  assert.equal(reads.length, readCount);
  video.readyState = 4;

  // A QR code that is not a coupon is never opened or shown. A banner appears over the picture,
  // the camera keeps running, and nothing is said in the status line.
  const here = location.href;
  const unsafe = ['https://evil.example/?x=' + coupon.code, '<img src=x onerror=alert(1)>', 'Z'.repeat(3000)];
  vibrations.length = 0;
  const bannerBefore = bannerWrites;
  for (const text of unsafe) {
    reading = { data: text };
    tick();
    assert.equal(banner.hidden, false, 'The banner is shown');
    assert.equal(bannerNode.textContent, NOT_COUPON);
    assert.equal(status(), 'Scanning for a QR code.', 'The message is not repeated in the status line');
    assert.equal(bannerNode.textContent.includes('evil') || bannerNode.textContent.includes('<img'), false, 'The text is not echoed');
    assert.equal(location.href, here, 'Nothing is opened');
    assert.equal(code().value, '');
    assert.equal(result(), '');
    assert.equal(windowOpen(), false, 'No window for a foreign code');
    assert.equal(run('partnerScan') !== null, true, 'Scanning continues');
    assert.equal(live(), 1);
  }
  // It is announced and felt once, however many frames show the code, even a different code.
  assert.equal(bannerWrites - bannerBefore, 1, 'The banner is announced once');
  assert.deepEqual(vibrations, [[200, 100, 200]], 'Two short pulses, once');
  const writes = statusWrites;
  reading = { data: unsafe[2] };
  for (let i = 0; i < 5; i++) tick();
  assert.equal(statusWrites, writes, 'The status line is not touched');
  assert.equal(bannerWrites - bannerBefore, 1, 'It does not flicker or repeat on every frame');
  assert.equal(vibrations.length, 1);
  // Each frame with a foreign code moves the end 3 seconds away; there is one timer only.
  assert.equal(pending('scanBannerOff').length, 1);
  assert.equal(pending('scanBannerOff')[0][1].ms, 3000);
  // A frame without a code does not hide it by itself; the timer does, 3 seconds after the last one.
  reading = null;
  tick();
  assert.equal(banner.hidden, false);
  expireBanner();
  assert.equal(banner.hidden, true, 'The banner goes away by itself');
  assert.equal(bannerNode.textContent, '');
  assert.equal(pending('scanBannerOff').length, 0);
  assert.equal(live(), 1, 'The camera runs on');
  // The same code in view again after that is a new appearance.
  reading = { data: unsafe[2] };
  tick();
  assert.equal(banner.hidden, false);
  assert.equal(bannerWrites - bannerBefore, 2);
  assert.equal(vibrations.length, 2);
  // It goes at once when scanning ends ...
  await press(stopButton);
  released();
  assert.equal(banner.hidden, true);
  assert.equal(pending('scanBannerOff').length, 0);
  // ... and when a coupon code is read (below).
  await scanning();
  reading = { data: unsafe[0] };
  tick();
  assert.equal(banner.hidden, false);

  // A coupon that can be redeemed: the camera stops, the banner goes, the code is filled in and
  // checked once, and the green window opens. Scanning does not redeem. The result is in the
  // window only: #partner-result stays empty.
  run(`globalThis.checkOriginal = partnerCheck; globalThis.checkCalls = 0;
    partnerCheck = function (text) { checkCalls++; return checkOriginal(text); };`);
  const before = raw();
  vibrations.length = 0;
  reading = { data: coupon.code };
  tick();
  released();
  assert.equal(banner.hidden, true, 'The banner goes at once when a coupon is read');
  assert.equal(code().value, coupon.code);
  assert.equal(run('checkCalls'), 1, 'Checked once');
  assert.equal(result(), '', 'Nothing in #partner-result');
  assert.equal(windowOpen(), true);
  assert.match(dialogText(), /class="scan-result scan-ok"/);
  assert.match(dialogText(), /<span class="scan-icon" aria-hidden="true">/, 'An icon that screen readers skip');
  assert.match(dialogText(), /<h2 id="dialog-title">This coupon can be redeemed<\/h2>/);
  assert.match(dialogText(), /A vet check/);
  assert.match(dialogText(), /Vet check|Service|Product/, 'The kind');
  assert.match(dialogText(), /GEL|₾/, 'The price');
  assert.match(dialogText(), /Valid until /);
  assert.match(dialogText(), /Checking has not changed anything yet\./);
  assert.match(dialogText(), /data-scan-action="redeem">Redeem coupon<\/button>/);
  assert.match(dialogText(), /data-scan-action="cancel">Cancel<\/button>/);
  assert.equal(dialogText().includes(coupon.code), false, 'The code is not repeated in the window');
  assert.deepEqual(vibrations, [200], 'One short pulse');
  assert.equal(raw(), before, 'Scanning changes nothing');
  assert.equal(saved().coupons.find(c => c.id === coupon.id).status, 'issued');
  assert.equal(saved().history.filter(h => h.action === 'coupon_redeemed').length, 0);
  assert.equal(focused, nodes.get('#dialog'), 'Focus moves into the dialog');
  assert.equal(status(), '');
  assert.equal(run('checkCalls'), 1);
  // "Cancel" closes the window and changes nothing; focus is back on "Scan QR code".
  pressScan('cancel');
  assert.equal(windowOpen(), false);
  assert.equal(focused, startButton);
  assert.equal(saved().coupons.find(c => c.id === coupon.id).status, 'issued');
  assert.equal(result(), '');
  // "Redeem coupon" uses the existing redeeming; pressing twice redeems once.
  await scanCoupon(coupon.code);
  vibrations.length = 0;
  pressScan('redeem');
  pressScan('redeem');
  assert.equal(saved().coupons.find(c => c.id === coupon.id).status, 'redeemed');
  assert.equal(saved().history.filter(h => h.action === 'coupon_redeemed').length, 1, 'Redeemed once');
  assert.match(dialogText(), /scan-ok/);
  assert.match(dialogText(), /<h2 id="dialog-title">Coupon redeemed<\/h2>/);
  assert.match(dialogText(), /The coupon cannot be used again\./);
  assert.match(dialogText(), /data-scan-action="again">Scan another coupon<\/button>/);
  assert.match(dialogText(), /data-scan-action="close">Close<\/button>/);
  assert.doesNotMatch(dialogText(), /data-scan-action="redeem"/);
  assert.equal(focused, nodes.get('#dialog'));
  assert.equal(code().value, '', 'The code field is cleared');
  assert.equal(result(), '');
  assert.match(nodes.get('#partner-redeemed').innerHTML, /A vet check/, 'The partner list is updated');
  assert.equal(windowOpen(), true);
  // "Close" ends it; focus is back on "Scan QR code".
  pressScan('close');
  assert.equal(windowOpen(), false);
  assert.equal(focused, startButton);
  run('partnerCheck = checkOriginal');
  // Typing still works the same way: on the page, without the window and without vibration.
  vibrations.length = 0;
  nodes.get('#partner-code').value = other.code;
  nodes.get('#partner-check-form').submit({ preventDefault() {} });
  assert.match(result(), /A vet check/);
  assert.match(result(), /data-partner="redeem"/);
  assert.equal(windowOpen(), false);
  assert.deepEqual(vibrations, []);
  nodes.get('#partner-code').value = 'ABCDEFGHJKMNPQRSTVWX';
  nodes.get('#partner-check-form').submit({ preventDefault() {} });
  assert.match(result(), /No coupon was found for this code\./);
  assert.equal(windowOpen(), false);

  // Every refusal opens the red window with its own heading, the reason and what to do; the
  // buttons are "Scan again" and "Type the code". The page result stays empty.
  const refusalCases = [
    ['not found', 'ABCDEFGHJKMNPQRSTVWX', /Coupon not found<\/h2>/, /No coupon was found for this code\./, /Scan again, or type the code by hand\./],
    ['already used', coupon.code, /Coupon already used<\/h2>/, /This coupon was already used at .+ on /, /Do not hand anything over for this coupon\./],
    ['cancelled', cancelled.code, /Coupon cancelled<\/h2>/, /This coupon was cancelled and cannot be used\./, /Do not hand anything over for this coupon\./],
  ];
  for (const [name, text, heading, reason, advice] of refusalCases) {
    await scanCoupon(text);
    released();
    assert.equal(windowOpen(), true, name);
    assert.match(dialogText(), /class="scan-result scan-bad"/, name);
    assert.match(dialogText(), /<span class="scan-icon" aria-hidden="true">/, name);
    assert.match(dialogText(), heading, name);
    assert.match(dialogText(), reason, name);
    assert.match(dialogText(), advice, name);
    assert.match(dialogText(), /data-scan-action="again">Scan again<\/button>/, name);
    assert.match(dialogText(), /data-scan-action="type">Type the code<\/button>/, name);
    assert.doesNotMatch(dialogText(), /data-scan-action="redeem"/, name);
    assert.deepEqual(vibrations, [[200, 100, 200]], name + ': two short pulses');
    assert.equal(result(), '', name + ': nothing in #partner-result');
    assert.equal(status(), '', name);
    assert.equal(focused, nodes.get('#dialog'), name);
    pressScan('type');
    assert.equal(windowOpen(), false, name);
  }
  // Expired: with the date. The clock of the page is moved forward past the end of the coupon.
  run('globalThis.realNow = Date.now; Date.now = () => realNow() + 400 * 86400000;');
  await scanCoupon(other.code);
  run('Date.now = realNow;');
  assert.match(dialogText(), /scan-bad/);
  assert.match(dialogText(), /Coupon expired<\/h2>/);
  assert.match(dialogText(), /This coupon expired on /);
  assert.match(dialogText(), /Do not hand anything over for this coupon\./);
  pressScan('type');
  // A coupon of another partner: the heading and the same words as on the page, nothing more.
  signInPartner('bramblepaw', 'bramblepaw-batumi');
  await scanCoupon(other.code);
  assert.match(dialogText(), /Coupon for another partner<\/h2>/);
  assert.match(dialogText(), /This coupon is for another partner, so you cannot redeem it\./);
  assert.equal(/A vet check|Fernhollow|GEL/.test(dialogText()), false, 'Nothing about the coupon is revealed');
  assert.equal(saved().coupons.find(c => c.id === other.id).status, 'issued');
  pressScan('type');
  signInPartner('fernhollow', 'fernhollow-tbilisi');
  // Any other refusal gets a general heading and the existing text.
  run(`globalThis.checkOriginal = partnerCheck; partnerCheck = () => ({ ok: false, reason: 'something_new' });`);
  await scanCoupon(other.code);
  run('partnerCheck = checkOriginal');
  assert.match(dialogText(), /scan-bad/);
  assert.match(dialogText(), /This coupon cannot be redeemed<\/h2>/);
  assert.match(dialogText(), /This could not be done\./);
  assert.match(dialogText(), /Scan again, or type the code by hand\./);
  pressScan('type');

  // "Type the code": the window closes, focus is in the code field and its text is selected.
  await scanCoupon(coupon.code);
  let selected = 0;
  code().select = () => selected++;
  pressScan('type');
  assert.equal(windowOpen(), false);
  assert.equal(focused, code());
  assert.equal(selected, 1, 'The text is selected');
  assert.equal(code().value, coupon.code, 'The scanned code is in the field');
  delete code().select;
  // "Scan again": the window closes and the camera starts again.
  await scanCoupon(coupon.code);
  requests.length = 0;
  pressScan('again');
  await flush();
  assert.equal(windowOpen(), false);
  assert.equal(run('partnerScan') !== null, true, 'The camera starts again');
  assert.equal(requests.length, 1);
  assert.equal(panel.hidden, false);
  assert.equal(focused, stopButton);
  // Each scan scrolls when it starts, and again when the camera has given the picture its height.
  assert.equal(scrolls.length, 3, 'The picture is scrolled into view again');
  await answer(0, makeStream());
  assert.equal(scrolls.length, 4, 'And once more at its real height');
  assert.equal(live(), 1);
  assert.equal(banner.hidden, true);
  await press(stopButton);
  released();
  // After a successful redeeming, "Scan another coupon" starts the camera too.
  await scanCoupon(racing.code);
  pressScan('redeem');
  assert.match(dialogText(), /Scan another coupon/);
  requests.length = 0;
  pressScan('again');
  await flush();
  assert.equal(windowOpen(), false);
  assert.equal(requests.length, 1);
  await press(stopButton);
  released();

  // The coupon was redeemed in another tab while the window was open: pressing "Redeem coupon"
  // is refused, and the window turns red with the reason. Nothing is redeemed twice.
  const racer = makeCoupon('luna', 'exam|fernhollow');
  signInPartner('fernhollow', 'fernhollow-tbilisi');
  await scanCoupon(racer.code);
  assert.match(dialogText(), /scan-ok/);
  const redeemedElsewhere = JSON.parse(run(`JSON.stringify(PawsLedger.redeemCoupon(ledger, { code: ${JSON.stringify(racer.code)},
    partnerId: 'fernhollow', location: 'fernhollow-tbilisi', actor: 'partner-other-tab', now: Date.now() }).state)`));
  memory.set('pog-impact-v2', JSON.stringify({ ...store(), ledger: redeemedElsewhere }));
  vibrations.length = 0;
  const redeemedCount = saved().history.filter(h => h.action === 'coupon_redeemed').length;
  pressScan('redeem');
  assert.match(dialogText(), /scan-bad/);
  assert.match(dialogText(), /Coupon already used<\/h2>/);
  assert.match(dialogText(), /This coupon was already used at /);
  assert.match(dialogText(), /data-scan-action="again"/);
  assert.match(dialogText(), /data-scan-action="type"/);
  assert.doesNotMatch(dialogText(), /data-scan-action="redeem"/);
  assert.deepEqual(vibrations, [[200, 100, 200]]);
  assert.equal(saved().history.filter(h => h.action === 'coupon_redeemed').length, redeemedCount, 'Not redeemed twice');
  assert.equal(result(), '');
  pressScan('type');

  // Signing out with the window open closes it, and nothing can be redeemed afterwards.
  // (The coupon `other` is still waiting; the partner place must be the same one to redeem it.)
  await scanCoupon(other.code);
  assert.equal(windowOpen(), true);
  nodes.get('#signout').click();
  assert.equal(windowOpen(), false, 'Sign-out closes the window');
  pressScan('redeem');
  assert.equal(saved().coupons.find(c => c.id === other.id).status, 'issued');
  signInPartner('fernhollow', 'fernhollow-tbilisi');
  // Leaving the page, another partner place in this tab and a change of account in another tab close it too.
  await scanCoupon(other.code);
  run("navigate('/partners')");
  assert.equal(windowOpen(), false, 'Leaving the page closes the window');
  run("navigate('/members/partner')");
  await scanCoupon(other.code);
  signInPartner('bramblepaw', 'bramblepaw-batumi');
  assert.equal(windowOpen(), false, 'Another place closes the window');
  signInPartner('fernhollow', 'fernhollow-tbilisi');
  await scanCoupon(other.code);
  memory.set('pog-session', JSON.stringify('donor'));
  storage('pog-session');
  assert.equal(windowOpen(), false, 'Another account in another tab closes the window');
  pressScan('redeem');
  assert.equal(saved().coupons.find(c => c.id === other.id).status, 'issued');
  signInPartner('fernhollow', 'fernhollow-tbilisi');
  await scanCoupon(other.code);
  memory.delete('pog-session');
  storage('pog-session');
  assert.equal(windowOpen(), false, 'Signing out in another tab closes the window');
  signInPartner('fernhollow', 'fernhollow-tbilisi');
  await scanCoupon(other.code);
  memory.set('pog-partner', JSON.stringify({ partner: 'bramblepaw', location: 'bramblepaw-tbilisi' }));
  storage('pog-partner');
  assert.equal(windowOpen(), false, 'Another place in another tab closes the window');
  pressScan('redeem');
  assert.equal(saved().coupons.find(c => c.id === other.id).status, 'issued');
  signInPartner('fernhollow', 'fernhollow-tbilisi');
  // Escape, the close button and a click outside close it through the dialog itself.
  await scanCoupon(other.code);
  run('closeDialog()');
  assert.equal(windowOpen(), false);
  assert.equal(focused, startButton, 'Focus returns to Scan QR code');
  // An unrelated change in another tab leaves it open.
  await scanCoupon(other.code);
  storage('pog-language');
  assert.equal(windowOpen(), true);
  run('closeDialog()');

  // A browser without vibration (an iPhone) works the same, without errors.
  const motor = ctx.navigator.vibrate;
  delete ctx.navigator.vibrate;
  await scanCoupon(unsafe[0]);
  assert.equal(banner.hidden, false);
  reading = { data: coupon.code };
  tick();
  assert.equal(windowOpen(), true);
  assert.match(dialogText(), /Coupon already used<\/h2>/);
  pressScan('type');
  await scanCoupon(other.code);
  assert.match(dialogText(), /scan-ok/);
  pressScan('redeem');
  assert.match(dialogText(), /Coupon redeemed/);
  pressScan('close');
  // A motor that throws is no problem either.
  ctx.navigator.vibrate = () => {
    throw new Error('not allowed');
  };
  await scanCoupon(unsafe[0]);
  assert.equal(banner.hidden, false);
  await press(stopButton);
  ctx.navigator.vibrate = motor;
  released();
  // Reduced motion: the picture is scrolled into view without animation.
  ctx.window.matchMedia = query => ({ matches: query.includes('reduce') });
  fresh();
  await press(startButton);
  assert.deepEqual(JSON.parse(JSON.stringify(scrolls)), [{ behavior: 'auto', block: 'center' }]);
  delete ctx.window.matchMedia;
  await press(stopButton);
  released();
  // The window in the other languages.
  for (const [language, heading, button] of [
    ['ka', 'კუპონი უკვე გამოყენებულია', 'კოდის აკრეფა'],
    ['ru', 'Купон уже использован', 'Ввести код вручную'],
  ]) {
    run(`setLanguage('${language}')`);
    await scanCoupon(coupon.code);
    assert.ok(dialogText().includes(heading), language);
    assert.ok(dialogText().includes(button), language);
    pressScan('type');
    await scanCoupon(unsafe[0]);
    assert.equal(bannerNode.textContent, language === 'ru' ? 'Это не купон. Наведите камеру на QR-код купона.' : 'ეს კუპონი არ არის. კამერა კუპონის QR კოდისკენ მიმართე.');
    await press(stopButton);
  }
  run("setLanguage('en')");
  fresh();
  useCamera();
  useReader();

  // Stop scanning releases the camera and puts focus back on the scan button.
  await scanning();
  assert.equal(live(), 1);
  await press(stopButton);
  released();
  assert.equal(status(), 'Scanning stopped.');
  assert.equal(focused, startButton);
  // A stopped scan does not read again.
  assert.equal(timers.size, 0);

  // Every refusal says what is wrong and advises typing the code.
  const refusals = [
    ['NotAllowedError', /camera is blocked\..*type the code instead\./],
    ['PermissionDeniedError', /camera is blocked\./],
    ['NotFoundError', /No camera was found on this device\. Type the code instead\./],
    ['NotReadableError', /used by another app\..*type the code instead\./],
    ['AbortError', /used by another app\./],
    ['TypeError', /could not be started\. Type the code instead\./],
  ];
  for (const [name, expected] of refusals) {
    fresh();
    await press(startButton);
    await fail(0, name);
    assert.match(status(), expected, name);
    assert.match(status(), /type the code instead/i, name);
    assert.equal(focused, startButton, name);
    released();
  }
  // The browser or the address does not allow the camera.
  ctx.navigator = {};
  ctx.window.isSecureContext = false;
  await press(startButton);
  assert.match(status(), /not secure\. Open the page with https, or type the code instead\./);
  assert.equal(focused, startButton);
  released();
  ctx.window.isSecureContext = true;
  await press(startButton);
  assert.match(status(), /This browser does not allow the camera\. Type the code instead\./);
  released();
  delete ctx.navigator;
  await press(startButton);
  assert.match(status(), /does not allow the camera/);
  released();
  useCamera();
  delete ctx.window.isSecureContext;
  // A refusal is also a normal way to end: the page can scan again afterwards.
  fresh();
  await scanning();
  assert.equal(live(), 1);
  await press(stopButton);
  released();

  // The camera is released when the person leaves the page ...
  fresh();
  await scanning();
  run("navigate('/partners')");
  released();
  run("navigate('/members/partner')");
  // ... signs out ...
  await scanning();
  nodes.get('#signout').click();
  released();
  signInPartner('fernhollow', 'fernhollow-tbilisi');
  // ... changes to another partner place in this tab ...
  await scanning();
  signInPartner('bramblepaw', 'bramblepaw-batumi');
  released();
  signInPartner('fernhollow', 'fernhollow-tbilisi');
  // ... or the account is changed or signed out in another tab ...
  await scanning();
  memory.set('pog-session', JSON.stringify('donor'));
  storage('pog-session');
  released();
  signInPartner('fernhollow', 'fernhollow-tbilisi');
  await scanning();
  memory.delete('pog-session');
  storage('pog-session');
  released();
  signInPartner('fernhollow', 'fernhollow-tbilisi');
  await scanning();
  memory.set('pog-partner', JSON.stringify({ partner: 'bramblepaw', location: 'bramblepaw-tbilisi' }));
  storage('pog-partner');
  released();
  signInPartner('fernhollow', 'fernhollow-tbilisi');
  // ... an unrelated change in another tab does not stop it ...
  await scanning();
  storage('pog-language');
  assert.equal(live(), 1);
  // ... the tab is hidden ...
  document.hidden = true;
  events.visibilitychange.forEach(f => f());
  document.hidden = false;
  released();
  assert.match(status(), /Scanning stopped because the page was hidden\./);
  // ... or closed.
  await scanning();
  events['window:pagehide'].forEach(f => f());
  released();

  // The permission question is still open when the person stops: a camera granted later is
  // released at once and never shown.
  fresh();
  await press(startButton);
  await press(stopButton);
  released();
  const late = makeStream();
  await answer(0, late);
  assert.equal(late.track.stopped, true, 'A late camera is released');
  released();
  assert.equal(video.srcObject, null);
  assert.equal(status(), 'Scanning stopped.');
  // ... the person leaves the page ...
  fresh();
  await press(startButton);
  run("navigate('/partners')");
  const away = makeStream();
  await answer(0, away);
  assert.equal(away.track.stopped, true);
  run("navigate('/members/partner')");
  released();
  // ... signs out ...
  fresh();
  await press(startButton);
  nodes.get('#signout').click();
  const gone = makeStream();
  await answer(0, gone);
  assert.equal(gone.track.stopped, true);
  released();
  signInPartner('fernhollow', 'fernhollow-tbilisi');
  // ... the answer is a refusal after stopping: nothing is said any more ...
  fresh();
  await press(startButton);
  await press(stopButton);
  await fail(0, 'NotAllowedError');
  assert.equal(status(), 'Scanning stopped.');
  // ... and an old request never takes over a newer scan.
  fresh();
  await press(startButton);
  await press(stopButton);
  await press(startButton);
  assert.equal(requests.length, 2);
  const first = makeStream();
  await answer(0, first);
  assert.equal(first.track.stopped, true);
  assert.equal(video.srcObject, null, 'The old camera is not shown');
  assert.equal(panel.hidden, false, 'The new scan goes on');
  const second = makeStream();
  await answer(1, second);
  assert.equal(second.track.stopped, false);
  assert.equal(video.srcObject, second);
  await press(stopButton);
  assert.equal(second.track.stopped, true);
  released();
  // The reader is still loading when the person stops: no camera is asked for afterwards.
  delete ctx.jsQR;
  fresh();
  await press(startButton);
  await press(stopButton);
  useReader();
  scripts[0].load();
  await flush();
  assert.equal(requests.length, 0, 'No camera after stopping');
  released();

  // Messages in the other languages.
  for (const [language, expected] of [
    ['ka', /კამერა დაბლოკილია/],
    ['ru', /Камера заблокирована/],
  ]) {
    run(`setLanguage('${language}')`);
    fresh();
    await press(startButton);
    await fail(0, 'NotAllowedError');
    assert.match(status(), expected);
    released();
  }
  run("setLanguage('en')");

  ctx.setTimeout = originals.setTimeout;
  ctx.clearTimeout = originals.clearTimeout;
  document.createElement = originals.createElement;
  Object.defineProperty(document, 'activeElement', { configurable: true, writable: true, value: null });
  delete document.head;
  delete ctx.jsQR;
  delete ctx.navigator;
  run('resetDemo();PawsAuth.signOut()');
}
scanTests()
  .then(() => {
    require('./ledger.cjs');
    console.log(
      'Demo smoke tests passed: routing, access roles, sponsor timeline, allocation, expense, verification, shareable badges, languages, dog filters, camera scanning and HTML escaping.',
    );
  })
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
