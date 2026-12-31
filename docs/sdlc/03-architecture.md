# 03. Architecture

## How it works today

`index.html` holds every page section. Scripts are ordinary `<script>` tags that share one global scope and run in order. There is no server.

```mermaid
flowchart TD
  Router[router.js: addresses and access] --> Impact[impact.js: basket, gifts, timeline, caregiver]
  Router --> Badges[badges.js: badges and PNG]
  Router --> Coupons[coupons.js: requests, coordinator desk]
  Router --> Mine[my-coupons.js: volunteer coupons]
  Router --> Desk[partner-desk.js and partner-scan.js]
  Router --> Settle[settlements.js]
  Impact --> Ledger[ledger.js: money and coupon rules]
  Coupons --> Ledger
  Mine --> Ledger
  Desk --> Ledger
  Settle --> Ledger
  Impact --> Data[demo-data.js: examples]
  Impact --> Store[demo-store.js: storage and sign-in]
  Store --> LS[(localStorage)]
```

**Load order:** `demo-store`, `lang-ka`, `lang-ru`, `i18n`, `demo-data`, `ledger`, `catalog`, `impact`, `badges`, `partners`, `coupons`, `vendor/qrcode`, `my-coupons`, `partner-desk`, `partner-scan`, `settlements`, `router`. The last one draws the first page. `vendor/jsQR` is loaded only when a partner starts the camera.

### Modules

| File | Responsible for | Key names |
| --- | --- | --- |
| `demo-store.js` | Storage and simulated sign-in | `PawsStore`, `PawsAuth` |
| `i18n.js` | Language and translation | `tr`, `msg`, `setLanguage` |
| `demo-data.js` | Needs, dogs, partners, example records | `needs`, `dogConfig`, `partners` |
| `ledger.js` | Money and coupon rules, no page code | `PawsLedger` |
| `catalog.js` | Catalog, dialog, Hall of Fame, shared helpers | `esc`, `q`, `toast`, `clickActions` |
| `impact.js` | Basket, gifts, timeline, caregiver form, totals | `loadSaved`, `confirmPledge`, `publishEvent` |
| `coupons.js` | Requests for help and the coordinator desk | `commitLedger`, `createHelpRequest`, `renderDesk` |
| `my-coupons.js` | The volunteer's coupons, QR code and result | `renderMyCoupons`, `saveResult` |
| `partner-desk.js`, `partner-scan.js` | Partner sign-in, checking, redeeming, camera | `partnerCheck`, `partnerRedeem`, `startPartnerScan` |
| `settlements.js` | Settlements with partners | `createSettlementNow`, `paySettlementNow` |
| `partners.js` | Public partner list | `renderPartners` |
| `badges.js` | Badge rules, images, sharing | `achievementsFor`, `createBadgePng` |
| `router.js` | Addresses, simulated access, page drawing | `routePolicy`, `renderRoute`, `navigate` |

### Addresses

| Address | Access |
| --- | --- |
| `/`, `/give`, `/dogs`, `/dogs/:dog`, `/fundraise`, `/partners`, `/hall-of-fame`, `/transparency`, `/members` | Everyone |
| `/members/impact` | Donor |
| `/members/badges` | Donor, caregiver, coordinator |
| `/members/caregiver`, `/members/requests`, `/members/coupons` | Caregiver, coordinator |
| `/members/coordinator`, `/members/settlements` | Coordinator |
| `/members/partner` | Partner |

### Browser storage

| Key | Content |
| --- | --- |
| `pog-impact-v2` | `{ records, events, ledger }`, saved together |
| `pog-cart` | Basket |
| `pog-session` | Role |
| `pog-partner` | Partner and place chosen at sign-in |
| `pog-language` | `en`, `ka` or `ru` |

The ledger state holds `donations`, `requests`, `coupons`, `expenses`, `settlements` and `history`. A damaged ledger is replaced by the example data. An incompatible format needs a new key version or a conversion of saved data.

### Path of money and a coupon

```mermaid
flowchart LR
  G[Gift: available] -->|coupon issued or expense limit set| R[Reserved]
  R -->|coupon redeemed or expense recorded| S[Spent]
  R -->|cancelled or expired| G
  S -->|coupon redemption undone| R
  S --> C[Result confirmed]
  S --> P[Settlement with the partner]
```

A coupon takes money in this order: gifts for this dog and item, the shared item, the dog, then the site budget. Several donors can pay for one coupon.

### Decisions to keep

- Every ledger operation takes a state and returns a new one or a refusal code. It never changes the state it was given.
- `ledger.js` has no DOM, storage, clock or random numbers. The caller passes them in.
- `loadSaved()` or `commitLedger()` reads the latest saved data before a change, so another tab's work is kept.
- The status of a new gift is derived from the ledger and is not stored.
- Scanning only checks a coupon. A person presses the button that redeems it.
- Values from the address are untrusted.
- Clicks use `data-*` attributes, never `onclick`. User text goes through `esc()` or `textContent`.

## Security boundary

There is none in the demo. Roles, visibility and amounts can be changed in the browser, and all data is visible in the source. Escaping and the Content Security Policy protect against script injection only.

## Where it is going

The main document is [stage-1-system-design.md](../stage-1-system-design.md). It proposes a modular monolith with Next.js, TypeScript, PostgreSQL/Supabase, Vercel and an external payment provider. The stack is not approved yet (D-03).

| Demo | Stage 1 |
| --- | --- |
| `PawsAuth`, `routePolicy.roles` | Accounts and server checks by role, assignment and ownership |
| `PawsStore`, `pog-impact-v2` | API and database with migrations |
| `ledger.js` | The same rules inside database transactions with row locks |
| Ledger `history` | `AuditEvent` |
| `events` | `CareEvent`, `Media` |
| `confirmPledge` | Payment at the provider and a signed notification |
| `entriesFor`, `canSeeSupporter` | Server queries that return only permitted data |
| `photoToJpeg` | File validation, metadata removal, private storage |

**Reuse:** ledger rules and their tests, workflows, texts, translations and appearance. **Do not reuse:** simulated access, photos in browser storage, dollar amounts from `records`.
