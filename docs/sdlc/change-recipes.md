# What changes together

Hints for step 4 of the [process](04-ai-development.md). These links are easy to miss.

| You add | Also change |
| --- | --- |
| Interface text | English in `index.html` or `tr('…')`, plus `lang-ka.js` and `lang-ru.js`. Remove an unused old text from both |
| A page | `routePolicy` in `router.js`, a section with `data-pages` and a link in `index.html`, drawing in `renderRoute`, translations, tests. `vercel.json` stays the same |
| A script | The tag in `index.html` in the right order, and the file lists in `serve-demo.cjs`, `demo-smoke.cjs` and `check-demo.cjs` |
| A dog | `dogConfig`, a `.webp` photo, its name in `serve-demo.cjs`, its author in `CREDITS.md`, translations, expected counts in tests |
| A need | `needs` with a price in tetri and its `providers`, translations; for a dog also `dogConfig[…].needs`; for a badge the groups in `badges.js` |
| A partner | `partners`, prices in `needs[…].providers`, translations of type, description and city |
| A money rule | An operation in `ledger.js`, `checkInvariants` if needed, `tests/ledger.cjs`, a message for every refusal code, and the Stage 1 design. Needs a separate review |
| A button | `data-action` with an entry in `clickActions`, or the module's own `data-*` handler. `onclick` is blocked |
| A CSP rule | `index.html` and `vercel.json` together. Needs a separate review |

## Details

- **Translations.** The check finds only single-quoted text directly inside `tr(` or `msg(`, in the modules listed in `check-demo.cjs`. Use the apostrophe `’` inside a text.
- **Numbers.** Forms are separated by `|`: two in English, three in Russian, one in Georgian.
- **Names.** Dog keys and photo names use lowercase Latin letters only.
- **Money.** Ledger amounts are integers in tetri: 1 GEL is 100 tetri. Dollars are kept only to show the donor what they gave.
- **Saving.** Change the ledger through one operation per action and save the ledger, records and events together.
- **Libraries.** Files in `assets/vendor/` are copies with a license; see its [README](../../assets/vendor/README.md). Do not edit them by hand.
- **Style.** Two spaces, single quotes, semicolons, lines of about 100 characters. Comments explain the reason.
