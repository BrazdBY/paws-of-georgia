# 05. Testing

## What is checked today

| Check | Covers | Limit |
| --- | --- | --- |
| `scripts/check-demo.cjs` | Syntax, unique IDs, resources, address rule, CSP, translations | Does not run the app |
| `tests/demo-smoke.cjs` | Roles, addresses, gifts, requests, coupons, partner desk, settlements, visibility, badges, languages; runs the ledger tests at the end | Uses a stand-in for the page |
| `tests/ledger.cjs` | Money and coupon rules, refusals and invariants | No interface |
| `tests/server-smoke.cjs` | Local server addresses, file types, blocked files | Does not check Vercel |
| `tests/browser/` | In Chromium: donation, caregiver photo, badge PNG, basket by keyboard, navigation from 320 px, coupon QR code, scanning with a fake camera | One browser, no real phone |

`demo-smoke.cjs` is one long scenario, and the first error stops the rest. Start a new block with `resetDemo()` and the sign-in it needs. Put it before the checks that damage the example data.

The AI factory runs the first four. The browser tests run in CI on the PR; for factory PRs a person first presses **Approve workflows to run**.

## What to test for a change

| Change | Minimum |
| --- | --- |
| Text or style | All checks, and a look on a phone and a computer in three languages |
| Bug | A test that fails before the fix |
| Visibility or role | An allowed and a refused case for every role |
| Money | Zero, negative, not a number, limit, over the limit, repeated action, invariants |
| Coupon | Wrong partner, expired, cancelled, already used, own request |
| Storage | Full, damaged data, another tab, old format |
| Address | Direct link, Back, unknown value |

## Manual check

Press **Reset my demo** first. Use a width of 320 to 375 px and a computer.

1. **Visitor.** Open every menu item. `/members/impact` leads to the choice of role.
2. **Donor.** As Alex, give for a leash for Luna. The gift appears in **My impact** as available.
3. **Volunteer.** As Nino, ask for the leash in **Requests for help**.
4. **Coordinator.** As Mariam, approve on the **Coordinator desk**. A coupon is issued.
5. **Partner.** Choose Bramblepaw Pet Shops and a place, check the code and redeem it. A second attempt is refused.
6. **Result.** As Nino, add a photo and a note. As Mariam, confirm it.
7. **Settlement.** As Mariam, create a settlement and record the payment.
8. **Donor again.** Alex sees the item, the amount and **Verified**.
9. **Visitor again.** Supporter updates, prices of received items, codes and names are not visible on the dog page.
10. **Languages and keyboard.** Repeat the main pages in Georgian and Russian. Use the basket with Tab and Escape.
11. **Console.** No errors and no CSP messages.

On a phone, scanning needs https. Data does not move between devices, so issue the coupon on the phone that scans it and show its QR code on another screen.

## Not covered automatically

- A real phone camera, Safari and Firefox.
- A screen reader.
- The layout of all pages in all languages.
- The native share button.

## Required for Stage 1

### Access matrix

Every cell becomes a server test. The table is derived from the Stage 1 visibility model; "?" needs a decision.

| Data | Visitor | Other donor | Sponsor of the dog | Assigned staff | Unassigned staff | Partner | Administrator |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Public timeline | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Supporter updates | No | No | Yes | Yes | No | No | ? |
| Own gifts | — | Yes | Yes | — | — | — | — |
| Other people's gifts | No | No | No | Finance role only | No | No | ? |
| Receipts and documents | No | No | By explicit grant | By explicit grant | No | No | By explicit grant |
| Request and its reason | No | No | No | Requester and coordinators | No | No | ? |
| Coupon | No | No | No | Requester and coordinators | No | Only by its code | ? |
| Settlements | Totals only | Totals only | Totals only | Coordinators | No | Own only | ? |
| Adoption inquiry | No | Own only | Own only | Its coordinator | No | No | ? |

### Money

- A provider notification that is repeated, late or out of order.
- A wrong signature, amount or currency.
- Two requests reserving the same money at once.
- One coupon redeemed in two places at once.
- Partial and full refunds, including money already reserved or spent.
- Totals compared with the provider's report.

### Files and operations

- A false file type, an oversized file, location metadata.
- Access to a private file by a direct or expired link.
- Restoring a backup and rolling back a migration.
