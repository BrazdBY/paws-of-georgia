# 07. Backlog

Every task follows the [seven steps](04-ai-development.md): first an issue and agreement, then code. Priorities are proposals: P1 is next, P2 later, P3 when there is time.

## Owner decisions

An AI can prepare a comparison with the [ADR template](templates/adr.md). A person decides.

| No. | Question | Blocks |
| --- | --- | --- |
| D-01 | License and contribution terms | Substantial work going upstream |
| D-02 | Who legally receives the money; refund rules | All payments |
| D-03 | Stage 1 stack; same repository as the demo or a separate one | E1 and later |
| D-04 | Payment provider and currencies available to the recipient | E3 |
| D-05 | Sign-in method and how roles are granted | E1 |
| D-06 | May one coordinator approve, record the expense and settle | E3, E4 |
| D-07 | One list of dog milestones: 5 as in the demo or 7 as in the design | E1, E2 |
| D-08 | Confirm for production the demo rule: an approved request can be funded and is paid by a coupon or an expense | E3 |
| D-09 | How long personal data, documents and inquiries are kept | E1, E5 |
| D-10 | Target measures and accessibility level | Acceptance of Stage 1 |

## Open demo tasks

Security questions are not part of the public backlog.

### B-12. One money model for all gifts — P2, separate review

- **Finding:** F-13. **Files:** `assets/demo-data.js`, `assets/impact.js`, translations, tests.
- **Accepted when:** the example gifts are ledger donations; the older expense form is gone; data saved by earlier versions still opens; totals stay correct.

### B-13. Pages build script in main — P2, separate review

- **Finding:** F-14. **Files:** `scripts/build-pages.cjs`, `README.md`.
- **Accepted when:** the demo can be built from `main` with one documented command. Publishing stays a manual step.

### B-14. Native review of Georgian — P1, needs a person

- **Finding:** F-15. **File:** `assets/lang-ka.js`.
- **Accepted when:** a native speaker has read the texts, and the coupon and money terms are consistent.

## Done in the fork

| Task | Result |
| --- | --- |
| B-05 to B-11 | Storage message, tab sync, one data source, keyboard access, browser tests, line endings, and this guide |
| P-01 to P-10 | Ledger, partners, gifts, requests, coupons, partner desk, settlements, expenses and the donor's report: issues [17](https://github.com/BrazdBY/paws-of-georgia/issues/17) to [26](https://github.com/BrazdBY/paws-of-georgia/issues/26) |
| Navigation | Items that do not fit move into a "More" list: [issue 15](https://github.com/BrazdBY/paws-of-georgia/issues/15) |
| Scanning | Camera scanning and clear results: issues [37](https://github.com/BrazdBY/paws-of-georgia/issues/37) and [39](https://github.com/BrazdBY/paws-of-georgia/issues/39) |

None of this has been offered upstream yet.

## Stage 1

Each item is one or more tasks. Details and limits are in [stage-1-system-design.md](../stage-1-system-design.md).

### E1. Foundation (after D-03, D-05, D-07)

1. Application skeleton, test environment and CI.
2. Schema: user, role, dog, assignment, partner, audit log.
3. Sign-in and permission checks on the server.
4. Dog registry and public profile.

**Accepted when:** the access matrix passes for dogs, no permission depends on the client, and a migration can be rolled back.

### E2. Care (after E1)

1. Upload contract and private storage.
2. File validation and metadata removal.
3. Timeline with visibility and a form for phones.

**Accepted when:** a stranger cannot open a private photo even by a direct link, and an interrupted upload can be repeated.

### E3. Funding and coupons (after E1, D-02, D-04, D-06, D-08)

1. Ledger rules from the demo inside database transactions.
2. Sandbox payments and provider notifications.
3. Requests, coupons and redemption by partners.
4. Refunds, cancelled payments and reconciliation.

**Accepted when:** the money tests in [05-testing.md](05-testing.md) pass, and simultaneous actions cannot reserve or redeem anything twice.

### E4. Reporting (after E2, E3)

1. Expenses and settlements with partners.
2. Donor workspace.
3. Public report and notifications.

**Accepted when:** every reported amount can be traced to an operation, and nobody sees other people's data.

### E5. Engagement (after E4, D-09)

1. Adoption inquiry.
2. Recognition with consent.
3. Personal fundraisers and badges from confirmed events.

**Accepted when:** only the applicant and the coordinator see an inquiry, and consent can be withdrawn.

## Where to start

1. Agree contribution terms with the upstream owner (D-01).
2. B-14: find a native Georgian speaker.
3. B-12: leave one money model in the demo.
4. Prepare D-02 and D-03: Stage 1 cannot start without them.
