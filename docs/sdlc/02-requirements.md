# 02. Requirements

Collected from [stage-1-system-design.md](../stage-1-system-design.md), the README and the behavior of the demo. Numbers are permanent: tasks, tests and PRs refer to them.

Status: **Demo** means simulated in the browser; **Partial** means only part of the behavior exists; **No** means not started. Nothing is at production level yet.

## Goal and measures

Raise help for dogs quickly, keep volunteer reporting simple, and show donors where their money went.

Measures: time to register a dog or post an update; time from an approved need to its funding; share of allocations with a documented expense; share of verified outcomes. Targets are not set (decision D-10).

## Roles

| Role | Can | Cannot |
| --- | --- | --- |
| Visitor | See dogs, needs, partners, totals and public updates | See supporter updates or member workspaces |
| Donor | See own gifts, what they paid for, and supporter updates of sponsored dogs | See other donors' gifts or private documents |
| Caregiver (volunteer) | Post updates and milestones, ask for an item, use a coupon, report the result | Receive money, approve requests, confirm own result |
| Coordinator | Decide on requests, issue coupons, record expenses, confirm results, settle with partners | Decide on or confirm their own request |
| Partner | Check and redeem coupons, see own redemptions and settlements | See other partners' data, donors or reasons for a request |
| Administrator | Manage accounts and roles | See all private documents automatically |

The demo has no administrator, and staff see all dogs because there are no assignments.

## Functional requirements

| No. | Requirement | Status | Code |
| --- | --- | --- | --- |
| FR-01 | Catalog of needs with price, progress and filter | Demo | `catalog.js` |
| FR-02 | Dog list with a filter in the address | Demo | `impact.js` |
| FR-03 | Dog page: milestones, timeline, needs | Demo | `impact.js` |
| FR-04 | Give for a dog and item, a shared item, a dog, or any amount | Demo | `impact.js`, `ledger.js` |
| FR-05 | Payment confirmed by a provider | No | — |
| FR-06 | Reserve and spend money without exceeding what was received | Demo | `ledger.js` |
| FR-07 | Donor sees where each gift went | Demo | `impact.js`, `ledger.js` |
| FR-08 | Caregiver updates with photos and visibility | Demo | `impact.js` |
| FR-09 | Caregiver registers a dog | No | — |
| FR-10 | Request for help, approved by a coordinator | Demo | `coupons.js`, `ledger.js` |
| FR-11 | Expense with a spending limit, and a confirmed result | Demo | `coupons.js`, `ledger.js` |
| FR-12 | Refunds, cancelled payments, reconciliation with the provider | No | — |
| FR-13 | Accounts, roles and assignments enforced by a server | No, simulated | `demo-store.js`, `router.js` |
| FR-14 | Personal fundraising link | Demo, results are not tracked | `catalog.js` |
| FR-15 | Hall of Fame with consent | Demo with examples | `catalog.js` |
| FR-16 | Badges as an image for social media | Demo | `badges.js` |
| FR-17 | Adoption inquiry | No | — |
| FR-18 | Notifications | No | — |
| FR-19 | Public money totals | Demo | `impact.js`, `ledger.js` |
| FR-20 | Interface in three languages | Demo | `i18n.js`, `lang-*.js` |
| FR-21 | Public list of partners and agreed prices | Demo | `partners.js` |
| FR-22 | Coupon with a QR code and a short code | Demo | `my-coupons.js` |
| FR-23 | Partner checks a coupon by code or camera and redeems it | Demo | `partner-desk.js`, `partner-scan.js` |
| FR-24 | Settlement with a partner; the payment is made outside the platform | Demo | `settlements.js` |

Tests for these requirements are listed in [05-testing.md](05-testing.md).

## Domain rules

These rules stay true in every change.

- BR-01. In production a donation counts only after the provider confirms it. Browser data is never trusted.
- BR-02. Money moves from available to reserved to spent. Confirmed is a separate check of the result.
- BR-03. Received = available + reserved + spent. Nothing is used above what was received.
- BR-04. A photo alone does not prove spending.
- BR-05. Dog milestones are added in order. Corrections are separate entries.
- BR-06. Ledger money is an integer in tetri. Production also stores the currency.
- BR-07. Financial history is not deleted or rewritten.
- BR-08. Sensitive material is private by default. Publishing is a deliberate action.
- BR-09. Public recognition needs consent. A donation can be anonymous.
- BR-10. Demo data is always labelled as an example.
- BR-11. A volunteer never receives money, only a coupon for one product or service.
- BR-12. Nobody approves their own request or confirms their own result.
- BR-13. A coupon has one agreed price, is valid for 30 days and is redeemed once. If it expires or is cancelled, the money returns to the gifts it came from.
- BR-14. A coupon belongs to one settlement at most. Spent is not the same as paid to the partner.

## Quality requirements

| No. | Requirement | Checked by |
| --- | --- | --- |
| NFR-01 | The demo runs on Node 20+ without packages or keys | CI |
| NFR-02 | No inline scripts; rendered values are escaped | `check-demo.cjs`, `demo-smoke.cjs` |
| NFR-03 | No real personal data or secrets in the repository | PR review |
| NFR-04 | Every visible text has Georgian and Russian versions | `check-demo.cjs` |
| NFR-05 | Usable on a phone from 320 px wide | Browser tests for navigation; other pages by hand |
| NFR-06 | Works with a keyboard and a screen reader | Browser tests for the keyboard; screen reader by hand |
| NFR-07 | Permissions are checked by the server on every request | Stage 1, access matrix in 05 |
| NFR-08 | Money and role changes are written to an audit log | Stage 1 |
| NFR-09 | Location and other metadata are removed from photos by the server | Stage 1 |

## Outside Stage 1

Native apps, automated international travel, complex adoption matching, several organizations, advanced AI in the product, complex accounting integrations, paying partners through the platform.
