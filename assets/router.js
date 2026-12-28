/* Client-side routing and member access policy. Server authorization must replace
   these UI gates before real accounts, donations or evidence are introduced. */
const routePolicy = {
  '/': { page: 'home', title: msg('Emergency rescue') },
  '/give': { page: 'give', title: msg('Give') },
  '/dogs': { page: 'dogs', title: msg('Meet the dogs') },
  '/fundraise': { page: 'fundraise', title: msg('Fundraise') },
  '/partners': { page: 'partners', title: msg('Partners') },
  '/hall-of-fame': { page: 'fame', title: msg('Hall of Fame') },
  '/transparency': { page: 'transparency', title: msg('Transparency') },
  '/members': { page: 'members', title: msg('Member access') },
  '/members/badges': {
    page: 'badges',
    title: msg('My badges'),
    roles: ['donor', 'caregiver', 'coordinator'],
  },
  '/members/impact': { page: 'impact', title: msg('My impact'), roles: ['donor'] },
  '/members/caregiver': {
    page: 'caregiver',
    title: msg('Caregiver studio'),
    roles: ['caregiver', 'coordinator'],
  },
  '/members/requests': {
    page: 'requests',
    title: msg('Requests for help'),
    roles: ['caregiver', 'coordinator'],
  },
  '/members/coupons': {
    page: 'coupons',
    title: msg('My coupons'),
    roles: ['caregiver', 'coordinator'],
  },
  '/members/coordinator': {
    page: 'desk',
    title: msg('Coordinator desk'),
    roles: ['coordinator'],
  },
  '/members/settlements': {
    page: 'settlements',
    title: msg('Settlements with partners'),
    roles: ['coordinator'],
  },
  '/members/partner': {
    page: 'partner',
    title: msg('Partner desk'),
    roles: ['partner'],
  },
};
const aliases = {
  '/needs': '/give',
  '/impact': '/members/impact',
  '/caregiver': '/members/caregiver',
  '/ambassador': '/fundraise',
  '/heroes': '/hall-of-fame',
};
const legacyHashes = {
  '#needs': '/give',
  '#dogs': '/dogs',
  '#impact': '/members/impact',
  '#caregiver': '/members/caregiver',
  '#ambassador': '/fundraise',
  '#heroes': '/hall-of-fame',
  '#transparency': '/transparency',
};
function routeFor(path) {
  const BASE = '/paws-of-georgia';
  if (path === BASE || path.startsWith(BASE + '/')) path = path.slice(BASE.length);
  const normalized = path.replace(/\/$/, '') || '/';
  const key = aliases[normalized] || normalized;
  const dog = key.match(/^\/dogs\/([a-z]+)$/);
  return dog && dogConfig[dog[1]]
    ? { page: 'dog', title: tr('{dog}’s journey', { dog: dogLabel(dog[1]) }), dog: dog[1], path: key }
    : { ...(routePolicy[key] || { page: 'notfound', title: msg('Not found') }), path: key };
}
function defaultMemberRoute(account) {
  if (account.role === 'partner') return '/members/partner';
  return account.role === 'donor' ? '/members/impact' : '/members/caregiver';
}
function nextMemberRoute(raw, account) {
  if (!raw) return null;
  try {
    const target = new URL(raw, location.origin);
    const route = routeFor(target.pathname);
    return target.origin === location.origin &&
      (route.roles?.includes(account.role) ||
        (route.page === 'dog' && target.searchParams.get('view') === 'supporters'))
      ? route.path + target.search
      : null;
  } catch {
    return null;
  }
}
function requireMember(path, { checkout = false } = {}) {
  const params = new URLSearchParams({ next: path });
  if (checkout) params.set('checkout', '1');
  navigate('/members?' + params.toString());
}
function renderMemberBar() {
  const account = PawsAuth.current();
  q('#member-bar').hidden = !account;
  // A partner account is named after its partner and place.
  const shownName = account?.role === 'partner' ? partnerPlaceName() : account ? tr(account.name) : '';
  q('#account-link').textContent = account
    ? account.role === 'partner'
      ? shownName
      : shownName + ' · ' + tr(account.label)
    : tr('Sign in');
  q('#member-name').textContent = account
    ? account.role === 'partner'
      ? shownName
      : tr('{name}’s account', { name: shownName })
    : '';
  q('#member-role').textContent = account
    ? ' · ' + tr(account.label) + ' · ' + tr('Demo')
    : '';
  q('#member-partner-link').hidden = !PawsAuth.has('partner');
  q('#member-badges-link').hidden = !PawsAuth.has('donor', 'caregiver', 'coordinator');
  q('#member-impact-link').hidden = !PawsAuth.has('donor');
  q('#member-care-link').hidden = !PawsAuth.has('caregiver', 'coordinator');
  q('#member-requests-link').hidden = !PawsAuth.has('caregiver', 'coordinator');
  q('#member-coupons-link').hidden = !PawsAuth.has('caregiver', 'coordinator');
  q('#member-desk-link').hidden = !PawsAuth.has('coordinator');
  q('#member-settlements-link').hidden = !PawsAuth.has('coordinator');
  q('#member-current').innerHTML = account
    ? '<div class="notice">' +
      esc(tr('Signed in as {name}.', { name: tr(account.name) })) +
      ' <a href="/paws-of-georgia' +
      defaultMemberRoute(account) +
      '">' +
      tr('Open your workspace') +
      ' →</a></div>'
    : '';
  q('#impact-view-label').textContent =
    (account?.role === 'donor' ? tr(account.name) + ' · ' : '') + tr('Demo donor account');
}
let shownPath = null;
/* After moving to another page, focus its main heading so screen readers announce it. */
function focusPageHeading() {
  const heading = document.querySelector('main [data-pages]:not([hidden]) :is(h1, h2)');
  if (!heading) return;
  heading.setAttribute('tabindex', '-1');
  heading.focus({ preventScroll: true });
}
/* Public navigation: keeps the links on one line and moves those that do not fit, in
   their original order, into the "More" list. The links are the ones written in
   index.html; they are moved, never copied. A closed list is hidden, so its links
   cannot receive focus. */
const navBar = q('.navlinks'),
  navLinks = [...navBar.querySelectorAll('a')],
  navMore = document.createElement('div'),
  navButton = document.createElement('button'),
  navList = document.createElement('div');
navMore.className = 'nav-more';
navMore.hidden = true;
navButton.type = 'button';
navButton.setAttribute('aria-expanded', 'false');
navButton.setAttribute('aria-controls', 'nav-more-list');
navList.id = 'nav-more-list';
navList.className = 'nav-more-list';
navList.hidden = true;
navMore.append(navButton, navList);
navBar.append(navMore);
navBar.classList.add('js-fit');
const navIsOpen = () => navButton.getAttribute('aria-expanded') === 'true';
function setNavOpen(open, refocus = false) {
  navButton.setAttribute('aria-expanded', String(open));
  navList.hidden = !open;
  if (!open && refocus) navButton.focus();
}
function layoutNav() {
  const focused = navBar.contains(document.activeElement) ? document.activeElement : null,
    wasOpen = navIsOpen();
  navButton.textContent = tr('More');
  navMore.hidden = true;
  navMore.classList.remove('active');
  navLinks.forEach(a => navBar.insertBefore(a, navMore));
  const gap = parseFloat(getComputedStyle(navBar).columnGap) || 0,
    width = navBar.clientWidth,
    sizes = navLinks.map(a => a.getBoundingClientRect().width),
    total = sizes.reduce((sum, w) => sum + w, 0) + gap * (sizes.length - 1);
  let visible = navLinks.length;
  if (total > width + 0.5) {
    navMore.hidden = false;
    let used = navMore.getBoundingClientRect().width;
    visible = 0;
    for (const w of sizes) {
      if (used + gap + w > width + 0.5) break;
      used += gap + w;
      visible++;
    }
    const hiddenLinks = navLinks.slice(visible);
    hiddenLinks.forEach(a => navList.append(a));
    navMore.classList.toggle(
      'active',
      hiddenLinks.some(a => a.getAttribute('aria-current') === 'page'),
    );
  }
  setNavOpen(wasOpen && !navMore.hidden);
  // Moving an element drops its focus: give it back.
  if (focused && document.activeElement !== focused) {
    const shown = !focused.closest('[hidden]');
    (shown ? focused : navMore.hidden ? navLinks[0] : navButton).focus({ preventScroll: true });
  }
}
navButton.addEventListener('click', () => setNavOpen(!navIsOpen()));
navList.addEventListener('click', e => {
  if (e.target.closest('a')) setNavOpen(false);
});
document.addEventListener('click', e => {
  if (!navMore.contains(e.target)) setNavOpen(false);
});
navMore.addEventListener('keydown', e => {
  if (e.key === 'Escape' && navIsOpen()) {
    e.preventDefault();
    setNavOpen(false, true);
  }
});
navMore.addEventListener('focusout', e => {
  if (e.relatedTarget && !navMore.contains(e.relatedTarget)) setNavOpen(false);
});
let navWidth = 0;
new ResizeObserver(() => {
  if (navBar.clientWidth !== navWidth) {
    navWidth = navBar.clientWidth;
    layoutNav();
  }
}).observe(navBar);
window.addEventListener('resize', layoutNav);
window.addEventListener('orientationchange', layoutNav);
document.fonts?.ready.then(layoutNav);
document.fonts?.addEventListener?.('loadingdone', layoutNav);
function renderRoute() {
  let url = new URL(location.href),
    route = routeFor(url.pathname);
  if (route.path === '/' && legacyHashes[url.hash]) {
    url.pathname = legacyHashes[url.hash];
    url.hash = '';
    route = routeFor(url.pathname);
  }
  if (route.path !== url.pathname) {
    url.pathname = route.path;
    history.replaceState({}, '', url.pathname + url.search + url.hash);
  } else if (url.href !== location.href) {
    history.replaceState({}, '', url.pathname + url.search + url.hash);
  }
  if (route.roles && !PawsAuth.has(...route.roles)) {
    const next = route.path + url.search;
    url = new URL('/members', location.origin);
    url.searchParams.set('next', next);
    history.replaceState({}, '', url.pathname + url.search);
    route = routeFor(url.pathname);
  }
  // The camera of the partner desk is released when the page, the account or the place changes.
  syncPartnerScan(route.page);
  renderMemberBar();
  document.querySelectorAll('[data-pages]').forEach(el => {
    el.hidden = !el.dataset.pages.split(' ').includes(route.page);
  });
  document.querySelectorAll('.navlinks a').forEach(el => {
    const active =
      route.path === el.getAttribute('href').slice(16) ||
      (route.page === 'dog' && el.getAttribute('href').slice(16) === '/dogs');
    if (active) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
  layoutNav();
  document.title = tr(route.title) + ' | Paws of Georgia';
  q('#signin-error').hidden = true;
  if (route.page === 'members') {
    const requested = url.searchParams.get('next'),
      requestedRoute = requested ? routeFor(requested.split('?')[0]) : null;
    q('#member-intro-text').textContent = requestedRoute?.roles
      ? requestedRoute.page === 'badges'
        ? tr('This workspace requires a member account. Choose a demo role below.')
        : requestedRoute.page === 'partner'
          ? tr('This workspace requires a partner account. Choose a demo role below.')
          : requestedRoute.roles.includes('donor')
          ? tr('This workspace requires a donor account. Choose a demo role below.')
          : requestedRoute.roles.length === 1
            ? tr('This workspace requires a coordinator account. Choose a demo role below.')
            : tr(
              'This workspace requires a caregiver or coordinator account. Choose a demo role below.',
            )
      : tr(
          'Choose a role to explore how the platform works. No real account or credentials are required.',
        );
  }
  if (route.page === 'dog')
    renderDogDialog(
      route.dog,
      url.searchParams.get('view') === 'supporters' ? 'supporters' : 'public',
    );
  else {
    openedDog = null;
    q('#dog-detail-content').innerHTML = '';
  }
  renderImpact();
  renderDogCards();
  if (route.page === 'partners') renderPartners();
  if (route.page === 'transparency') renderTransparency();
  if (route.page === 'requests') renderRequests(url.searchParams.get('dog'));
  if (route.page === 'coupons') renderMyCoupons();
  if (route.page === 'desk') renderDesk();
  if (route.page === 'settlements') renderSettlements();
  if (route.page === 'members') renderPartnerSignin();
  if (route.page === 'partner') renderPartnerDesk();
  if (route.page === 'badges') {
    q('#badge-fallback').hidden = true;
    renderBadges();
  } else {
    q('#badge-list').innerHTML = '';
    // Prepared badge images are about 1 MB each; free them when leaving the page.
    badgeFiles.clear();
  }
  if (route.page === 'caregiver') {
    const dog = url.searchParams.get('dog'),
      allocation = recordById(url.searchParams.get('allocation'));
    if (dogConfig[dog] || dog === 'pooled') q('#care-dog').value = dog;
    if (allocation && PawsAuth.has('coordinator') && [1, 2].includes(allocation.stage)) {
      q('#care-dog').value = allocation.dog;
      q('#care-type').value = allocation.stage === 1 ? 'spent' : 'verified';
      refreshCare();
      q('#care-allocation').value = allocation.id;
      refreshCare();
    } else {
      refreshCare();
      if (allocation && !PawsAuth.has('coordinator'))
        setCareStatus(
          tr('Switch to the coordinator account to record expenses and verify outcomes.'),
        );
    }
  } else refreshCare();
  // The first load and a re-render of the same page keep the focus where it is.
  const moved = shownPath !== null && shownPath !== route.path;
  shownPath = route.path;
  if (moved) focusPageHeading();
}
function refreshDogPage() {
  const route = routeFor(location.pathname);
  if (route.page === 'dog')
    renderDogDialog(
      route.dog,
      new URLSearchParams(location.search).get('view') === 'supporters' ? 'supporters' : 'public',
    );
}
function navigate(path, { scroll = true, replace = false } = {}) {
  const url = new URL(path, location.origin);
  if (url.origin !== location.origin) return;
  const current = new URL(location.href);
  for (const key of ['ambassador', 'goal'])
    if (current.searchParams.has(key) && !url.searchParams.has(key))
      url.searchParams.set(key, current.searchParams.get(key));
  if (q('#overlay').classList.contains('show')) closeDialog();
  history[replace ? 'replaceState' : 'pushState']({}, '', url.pathname + url.search + url.hash);
  renderRoute();
  if (scroll) window.scrollTo({ top: 0, behavior: 'instant' });
}
document.addEventListener('click', e => {
  if (e.target.closest('.skip-link')) {
    // Move focus without changing the address, so Back keeps working.
    e.preventDefault();
    q('#top').focus();
    return;
  }
  const role = e.target.closest('[data-signin]');
  if (role) {
    const params = new URLSearchParams(location.search),
      account = PawsAuth.signIn(role.dataset.signin);
    if (!account) {
      if (demoAccounts[role.dataset.signin]) {
        const box = q('#signin-error');
        box.textContent = tr(
          'Your browser does not allow saving data, so the demo sign-in cannot work. Allow site storage or free up space, then try again.',
        );
        box.hidden = false;
      }
      return;
    }
    q('#signin-error').hidden = true;
    const next = nextMemberRoute(params.get('next'), account) || defaultMemberRoute(account);
    navigate(next);
    if (params.get('checkout') === '1' && account.role === 'donor' && cartRows().length) openCart();
    return;
  }
  const link = e.target.closest('a[href]');
  if (
    !link ||
    e.defaultPrevented ||
    e.button !== 0 ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.shiftKey ||
    link.target ||
    link.hasAttribute('download')
  )
    return;
  const url = new URL(link.href, location.origin);
  if (url.origin === location.origin && routeFor(url.pathname).page !== 'notfound') {
    e.preventDefault();
    navigate(url.pathname + url.search + url.hash);
  }
});
q('#signout').addEventListener('click', () => {
  stopPartnerScan();
  PawsAuth.signOut();
  setCareStatus('');
  q('#care-form').reset();
  navigate('/members');
});
window.addEventListener('popstate', renderRoute);
renderNeeds();
renderSummary();
renderFame();
renderRoute();
