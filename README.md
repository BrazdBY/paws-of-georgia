# Paws of Georgia

Emergency dog rescue fundraising **concept preview**. All activity data, identities and dog profiles are illustrative. No money is accepted, no credentials are collected and no real adoption inquiry is sent.

## Contribute

- [Stage 1 system design](docs/stage-1-system-design.md)
- [Starter work packages](docs/starter-tasks.md)
- [Contributor guide](CONTRIBUTING.md)
- [SDLC guide for AI-assisted development](docs/sdlc/README.md)
- [Security policy](SECURITY.md)
- [Maintainer protection checklist](docs/maintainer-setup.md)

The repository is public; its license is undecided. Please agree contribution terms before submitting or accepting substantial outside code/assets. No real data, credentials or production access are needed to contribute.

## Pages

| Route | Access |
| --- | --- |
| / | Public emergency campaign |
| /give | Public funding catalog with per-unit costs and basket |
| /dogs, /dogs/:dog | Public dog directory (filter with `?status=sponsor`, `foster`, `future` or `adopted`) and individual timeline; signed-in sponsors can view supporter updates |
| /fundraise | Public ambassador link generator |
| /hall-of-fame | Public volunteer, donor and ambassador recognition |
| /partners | Public list of the example partners, places and agreed prices |
| /transparency | Public price references, reporting model and the money totals of the demo (received, reserved, spent, owed to partners) |
| /members | Simulated sign-in and account switching (donor, caregiver, coordinator, partner) |
| /members/impact | Donor's own gifts: purpose, available / reserved / spent / confirmed, and every coupon or expense each gift paid for |
| /members/badges | Personal demo achievements and social cards (all roles) |
| /members/caregiver | Caregiver/coordinator update studio |
| /members/requests | Caregiver/coordinator: ask for one product or service for a dog |
| /members/coupons | Caregiver/coordinator: own coupons with a QR code; add a photo and a note after a coupon is used |
| /members/coordinator | Coordinator desk: decide on requests, issue and cancel coupons, confirm results, record expenses |
| /members/settlements | Coordinator: settle with partners for redeemed coupons |
| /members/partner | Partner: check and redeem a coupon (type the code or scan its QR code with the camera), see own redeemed coupons and settlements |

### Try the workflow

1. Sign in as **Alex (donor)**; review existing allocations for Luna or simulate another pledge from the basket.
2. Switch to **Nino (caregiver)**; add a photo, note, milestone or request, and choose public or supporter-only visibility.
3. Switch to **Mariam (coordinator)**; link expense evidence to a funded item, record the actual amount, then verify the outcome.
4. Return to Alex and see the evidence, allocated/spent balance and timeline. Guests cannot enter member screens through the demo navigation. A donor who has not sponsored a dog cannot open its supporter view.

### Roles and coupons

A volunteer (a caregiver, who may also be the dog's owner) never receives money. They receive a **coupon** for one product or one service; a **partner** (shop, vet or trainer) redeems it; the project then settles with the partner from donations. Every partner, place, price and name is fictional.

| Role | In the demo |
| --- | --- |
| Donor (Alex) | Gives money; sees where each gift went in **My impact**; sees "Verified" once a coordinator confirmed the result |
| Caregiver / volunteer (Nino) | Asks for an item at an agreed price; receives a coupon; after it is used adds a photo and a note |
| Coordinator (Mariam) | Decides on requests, issues and cancels coupons, confirms results, records expenses, settles with partners |
| Partner | Signs in as a partner and a place; checks and redeems coupons; sees what is owed and paid |

### Walkthrough: from donation to settlement

1. **Donate.** Sign in as Alex and give for a dog and item (for example a leash for Luna) or any amount. The gift is a ledger donation.
2. **Ask.** As Nino, open **Requests for help**, choose the dog and an item with its partner and agreed price, and say why it is needed.
3. **Approve and issue.** As Mariam, open the **Coordinator desk** and approve. If enough money is free, the price is **reserved** (from the gift for that dog and item first, then for the item, then for the dog, then the site budget) and a coupon is issued. Several donors can pay one coupon. Another coordinator must approve: nobody decides on their own request.
4. **Redeem.** As Nino, open **My coupons** and show the QR code or short code. Sign in as a partner (choose partner and place), check the code (type it, or press **Scan QR code** and point the camera at the QR code) and press **Redeem coupon**. Scanning only checks the code; it never redeems. A QR code that is not a coupon shows a red banner over the camera picture and scanning goes on; a coupon code stops the camera and opens a red window (the reason and what to do, with **Scan again** and **Type the code**) or a green window (what to hand over, with **Redeem coupon** and **Cancel**), and the phone vibrates briefly where the browser allows it. The camera is asked for only when the scan button is pressed, pictures are read on the device and never saved or sent, and the camera needs **https or localhost** (a plain `http://` address on another host does not allow it; type the code instead). The reserved money becomes **spent**, and the project **owes** the partner.
5. **Show the result.** As Nino, open the used coupon and add a photo and a note.
6. **Confirm.** As Mariam, open **Results to confirm** on the desk and confirm. The person who asked for the item cannot confirm it. Alex now sees **Verified** and the **confirmed** amount; the dog's page shows the received item as a timeline entry (the item and the day only: no price, coupon code, volunteer or donor name; the photo appears after confirmation).
7. **Settle.** As Mariam, open **Settlements with partners**, choose partner, place and period, create the settlement and record the payment made outside the demo. No real payment is made.

If a coupon expires (after 30 days) or is cancelled, its money goes back to the gifts it came from. **My impact** then says that the money is available again and was not lost.

The **Transparency** page shows the totals of the demo ledger (received, reserved, spent, owed to partners), which always equal the sum of the gifts. Badges count only money that was really used for the thing they name (a coupon redeemed or an expense recorded), not money that is only received or reserved.

### Social badges

Sign in and open **My badges** from the member bar. Achievements are derived from your simulated allocations and your public demo updates; no actual donation or real outcome is implied. Export a square (1080×1080) or Story (1080×1920) PNG, use the native share sheet for images and links when supported (or copy text/link), or share public links to Facebook, WhatsApp and X. For Instagram, attach the downloaded image manually. Dog photos are stored in this repository and included in the PNG; if a photo cannot be loaded, a branded text card is exported. No private evidence or personal identifiers are included.

### Languages

Visitors choose English, Georgian or Russian at the top of every page, and the browser remembers the choice. English is the default.

To correct a translation, open `assets/lang-ka.js` (Georgian) or `assets/lang-ru.js` (Russian) and edit the second line of a pair. To add or change text, write the English in `index.html` or inside `tr('…')` in the code, then add the same English line with its translation to both files. `node scripts/check-demo.cjs` lists any text without a translation.

## Structure and production migration

- `index.html`: shared shell and page sections, routed by URL.
- `assets/styles.css`: shared design and responsive page layout.
- `assets/photos/`: stock dog photos stored in this repo; photographers are listed in [CREDITS.md](assets/photos/CREDITS.md).
- `assets/demo-data.js`: replaceable example needs, dogs, allocations and timeline events.
- `assets/demo-store.js`: local storage adapter and simulated account service.
- `assets/i18n.js`, `assets/lang-ka.js`, `assets/lang-ru.js`: language switcher, Georgian text and Russian text.
- `assets/catalog.js`: fundraising catalog, basket dialog, hall of fame, ambassador interactions.
- `assets/impact.js`: allocation tracking, dog timelines, caregiver editor and transitions.
- `assets/ledger.js`: money and coupon rules without any page code (donations, reserve, redeem, results, settlements, totals); the same rules must run inside database transactions on a server.
- `assets/coupons.js`, `assets/my-coupons.js`, `assets/partner-desk.js`, `assets/settlements.js`: requests and the coordinator desk, the volunteer's coupons and results, the partner desk and the settlements.
- `assets/partner-scan.js`: scanning a coupon QR code with the camera on the partner desk; it loads `assets/vendor/jsQR.js` only when scanning starts.
- `assets/badges.js`: derived achievements, privacy-safe share text and square/story PNG generation.
- `assets/router.js`: navigation and explicit member access policy.
- `vercel.json`: sends every page address to `index.html`, so a new page only needs adding to `assets/router.js`.

## Local development (no credentials or cloud account)

Node.js 20+ is the only runtime requirement. No dependency install is needed.

```sh
node scripts/serve-demo.cjs
```

Open http://127.0.0.1:8000. Deep links work; the development server listens only on loopback and uses an explicit file allowlist.

```sh
node scripts/check-demo.cjs
node tests/demo-smoke.cjs
node tests/server-smoke.cjs
```

### Browser checks

These open the main flows in Chromium in all three languages: a donation, a caregiver photo, the badge PNG and the basket with the keyboard only. Only these checks need packages (Playwright, a pinned development dependency); the demo does not.

```sh
cd tests/browser
npm ci --ignore-scripts
npx playwright install chromium
npm test
```

GitHub Actions runs all of these checks on main and pull requests with a read-only token and no project secrets. See the [maintainer checklist](docs/maintainer-setup.md) for settings that must be enabled separately.

The demo stores changes in this browser only. Role switching and privacy are **UI simulations**, not a security boundary. All fixtures can be inspected in client code, and photos are compressed and written to local storage; nothing syncs between users. Do not enter sensitive or real personal information.

For production, replace the demo account and persistence adapters with authenticated APIs. Enforce donor ownership, dog assignment, caregiver/coordinator roles, and record-level visibility server-side; keep audit history and immutable payment/expense references. Store images in private object storage with server-authorized access and explicit publication consent; use the actual payment provider's verified webhook events to create allocations. The current screen and domain modules can remain separate while those service calls replace the demo implementation.

Before accepting donations: verify local costs and needs, establish a recipient/fiscal sponsor and accounting/payout/refund procedures, confirm per-destination adoption/export/import requirements, and replace illustrative data. Remove noindex only when approved to launch.
