# 06. Release and support

This document starts where the [development process](04-ai-development.md) ends: the PR is approved.

## Releasing the demo

1. The maintainer merges the PR into `main`.
2. The site is published:

   | Where | How |
   | --- | --- |
   | Upstream | Vercel publishes `main`, according to [CONTRIBUTING.md](../../CONTRIBUTING.md). Its settings are not visible in the repository |
   | Fork | GitHub Pages serves the branch `gh-pages`. It does not update by itself |

3. Open `/`, `/dogs/luna`, `/members` and the changed page. Check the browser console.
4. If all is well, close the issue and update the [backlog](07-backlog.md). If not, the maintainer restores the previous version, and the fix goes through a new PR.

**Publishing the fork's demo.** The build script is only in the branch `feat/pages-demo` (task B-13). It writes a copy with corrected addresses to an empty folder. Commit that copy to `gh-pages` and push. Publish only after the fork owner agrees.

## Supporting the demo

- A bug: a new issue and the usual process.
- A vulnerability or an exposed secret: a private report under [SECURITY.md](../../SECURITY.md). Revoke the secret at once; deleting it from a commit is not enough.
- Dependabot suggests updates of GitHub Actions every week.
- Playwright and the files in `assets/vendor/` are updated by hand, each in its own PR.
- The AI factory's token lasts one year. Setup is described in [ai-factory.md](../ai-factory.md).

## Before accepting real money

Every item is required. The owner decides, not an AI.

- [ ] The recipient of the money is known; accounting, payout and refund rules are agreed.
- [ ] A payment provider is chosen and has confirmed its terms for this recipient.
- [ ] Legal requirements for fundraising and personal data are checked.
- [ ] Contracts and prices with partners are agreed.
- [ ] Local prices are verified and example data is replaced.
- [ ] The access matrix and money tests in [05-testing.md](05-testing.md) pass.
- [ ] An independent specialist has reviewed sign-in, permissions and payments.
- [ ] A backup has been restored in a test; error logs and reconciliation work.
- [ ] People are assigned to handle failures and requests.
- [ ] The owner has approved the launch and the removal of `noindex` in writing.
