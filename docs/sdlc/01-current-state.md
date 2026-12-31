# 01. Current state

Snapshot of 30 December 2026, commit `70fa4b8` in the fork. The three demo checks and the ledger tests pass on Node 22.

## Summary

The demo is complete enough to show the whole path of a donation, from a gift to the settlement with a partner. It cannot take real money or real data: there is no server. Stage 1 waits for owner decisions, first of all the license, the legal recipient of the money and the payment provider.

## What exists

| Part | State |
| --- | --- |
| Interface | HTML, CSS and JavaScript; no framework and no build step |
| Bundled libraries | QR code drawing and reading, in `assets/vendor/` |
| Pages | 8 public addresses, a page per dog, 8 member workspaces |
| Roles | Donor, caregiver, coordinator, partner; sign-in is simulated |
| Languages | English, Georgian, Russian; 779 translated texts in each dictionary |
| Example data | 3 dogs, 11 needs, 3 partners with 5 places |
| Money | A ledger in integer tetri with coupons, expenses and settlements |
| Storage | `localStorage` of one browser; nothing syncs between devices |
| Checks | Static check, scenario test, ledger test, server test, browser tests in Chromium |
| CI | GitHub Actions runs them on `main` and on pull requests |
| AI factory | Turns issues labelled `ai-ready` into pull requests; see [ai-factory.md](../ai-factory.md) |
| Publishing | Vercel configuration; the fork also has a manually published [GitHub Pages demo](https://brazdby.github.io/paws-of-georgia/) |

## Strengths

- Money rules live in one module without page code, `assets/ledger.js`, and have their own tests.
- A donation is saved completely or not at all, and changes from another tab are kept.
- Rendered values are escaped, and the Content Security Policy blocks inline scripts. A check guards the policy.
- A missing or unused translation fails the check.
- The future system, its data model and launch conditions are described before its development.

## Closed since the first analysis

The first analysis was made on 23 December 2026 at commit `b797365`. These findings are fixed in the fork:

| No. | Finding | Fixed in |
| --- | --- | --- |
| F-05 | Sign-in failed silently without browser storage | [PR 3](https://github.com/BrazdBY/paws-of-georgia/pull/3) |
| F-07 | Role and language did not sync between tabs | [PR 9](https://github.com/BrazdBY/paws-of-georgia/pull/9) |
| F-08, F-09 | Dog data and campaign totals were duplicated | [PR 8](https://github.com/BrazdBY/paws-of-georgia/pull/8) |
| F-10 | Focus and tab state were not accessible | [PR 7](https://github.com/BrazdBY/paws-of-georgia/pull/7) |
| F-11 | No browser tests | [PR 13](https://github.com/BrazdBY/paws-of-georgia/pull/13) |
| F-12 | False changes from line endings | [PR 12](https://github.com/BrazdBY/paws-of-georgia/pull/12) |

F-06, a request for help could not be funded, is solved by **Requests for help** and coupons.

## Open findings

| No. | Finding | Where | Task |
| --- | --- | --- | --- |
| F-13 | Two money models live side by side. New gifts use the ledger; the three example records and gifts saved by old versions still use the older status and expense form | `assets/impact.js`, `isLedgerBacked` | B-12 |
| F-14 | The script that builds the GitHub Pages demo is only in the branch `feat/pages-demo` | `scripts/build-pages.cjs` | B-13 |
| F-15 | Georgian texts have not been checked by a native speaker | `assets/lang-ka.js` | B-14 |
| F-16 | The demo has 5 dog milestones, the Stage 1 design has 7 | `milestoneNames` | D-07 |

Security questions are not published here. They go to the owner privately, as [SECURITY.md](../../SECURITY.md) requires.

## Missing compared with Stage 1

A server and database, real accounts, assignment of dogs to caregivers, payments and refunds, private file storage, a server-side audit log, notifications and adoption inquiries.

## Not verified

- GitHub branch protection and Vercel settings of the upstream repository.
- Legal questions: fundraising, personal data, export of animals.
- Work with a real screen reader.
