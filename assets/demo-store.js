/* Replace this adapter and the demo auth service with an authenticated backend.
   No credentials, network writes or real account data are used. */
const PawsStore = {
  read(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : JSON.parse(value);
    } catch {
      return fallback;
    }
  },
  write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {}
  },
};
const demoAccounts = {
  donor: { id: 'demo-donor-alex', name: 'Alex', role: 'donor', label: 'Donor' },
  caregiver: { id: 'demo-caregiver-nino', name: 'Nino', role: 'caregiver', label: 'Caregiver' },
  coordinator: {
    id: 'demo-coordinator-mariam',
    name: 'Mariam',
    role: 'coordinator',
    label: 'Coordinator',
  },
  partner: { id: 'demo-partner', name: 'Partner', role: 'partner', label: 'Partner' },
};
const PawsAuth = {
  // The partner and place chosen when signing in as a partner: { partner, location } or null.
  // The choice is checked against the example partners (a server knows it from the account).
  partnerChoice() {
    const choice = PawsStore.read('pog-partner', null);
    const found = typeof partners === 'undefined' || !choice ? null : partners.find(p => p.id === choice.partner);
    return found && found.locations.some(l => l.id === choice.location)
      ? { partner: choice.partner, location: choice.location }
      : null;
  },
  current() {
    const role = PawsStore.read('pog-session', null);
    const account = demoAccounts[role];
    if (!account) return null;
    // A partner account is the partner and place together; without them it is not signed in.
    const choice = role === 'partner' ? this.partnerChoice() : null;
    if (role === 'partner') return choice ? { ...account, id: 'demo-partner-' + choice.location } : null;
    return account;
  },
  signIn(role, choice = null) {
    if (!demoAccounts[role]) return null;
    if (role === 'partner') {
      const found = partners.find(p => p.id === choice?.partner);
      if (!found || !found.locations.some(l => l.id === choice.location)) return null;
      if (!PawsStore.write('pog-partner', { partner: choice.partner, location: choice.location })) return null;
    }
    if (!PawsStore.write('pog-session', role)) return null;
    return this.current();
  },
  signOut() {
    PawsStore.remove('pog-session');
    PawsStore.remove('pog-partner');
  },
  has(...roles) {
    return roles.includes(this.current()?.role);
  },
};
