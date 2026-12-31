# Paws of Georgia — agent guide

This is a static, synthetic-data demo of a dog rescue and fundraising platform. Stage 1 is a proposed modular application, not implemented production infrastructure.

## Repository map

- `index.html` — shared page shell; `assets/styles.css` — responsive UI.
- `assets/router.js` — public/member routes and simulated role gates.
- `assets/demo-store.js`, `assets/demo-data.js` — local persistence, demo accounts and fixtures.
- `assets/i18n.js` — language switcher and `tr()`; `assets/lang-ka.js`, `assets/lang-ru.js` — Georgian and Russian text (every new visible string needs both).
- `assets/catalog.js` — funding catalog and recognition; `assets/impact.js` — donations, dog timelines (including items received, derived from the ledger without prices, codes or names), caregiver updates, the donor's path of each gift in My impact and the transparency totals.
- `assets/ledger.js` — money and coupon rules (no DOM); the single source for new donations, saved with the impact data. It also holds the volunteer's result and its confirmation by another person, the donor's gift trail, the public received items and the totals.
- `assets/coupons.js` — requests for help, the coordinator desk (approve, refuse, issue and cancel coupons, move money to the site budget, reserve and record expenses with a spending limit and a private receipt) and the dog-page funding of requests; it applies one `ledger.js` operation per action on the latest saved data.
- `assets/my-coupons.js` — the volunteer's coupons with a QR code and, after redemption, the photo and note; `assets/partner-desk.js` — the partner role: sign-in (partner and place), checking and redeeming a coupon by code, and the partner's list of redeemed coupons (the coordinator undoes a redemption on the desk in `coupons.js`).
- `assets/settlements.js` — the coordinator's settlements with partners (choose partner, place and period, create a settlement, record payment); the partner's own settlements are shown by `partner-desk.js`. No real payment is made.
- `assets/badges.js` — derived demo achievements (only money really used counts), social links and PNG export.
- `scripts/`, `tests/` — local server and regression checks; `tests/browser/` — main flows in Chromium (its packages are for development only); `vercel.json` — deployment routes.

## Start here

- [README](README.md): setup and demo walkthrough.
- [Stage 1 design](docs/stage-1-system-design.md): architecture, data model, workflows and security boundaries.
- [Starter tasks](docs/starter-tasks.md): work packages.
- [Contributing](CONTRIBUTING.md) and [Security](SECURITY.md): contribution rules.
- [SDLC guide](docs/sdlc/README.md): process, change recipes, tests and backlog for AI-assisted development.
- [Maintainer setup](docs/maintainer-setup.md): CI, repository and deployment controls.

Run `node scripts/serve-demo.cjs` (Node 20+, no dependencies). Before submitting changes, run `node scripts/check-demo.cjs`, `node tests/demo-smoke.cjs` and `node tests/server-smoke.cjs`.

Use synthetic data only. Never commit secrets or use production services. Keep changes focused and modular; get maintainer review for authorization, payments, storage, schema, dependencies and CI/deployment. Work in a branch/fork, not main. Do not merge or deploy without authorization. License remains undecided; agree contribution terms first.
