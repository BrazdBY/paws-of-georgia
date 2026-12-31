# AI factory

The queue is the issues labelled `ai-ready`. The factory takes the oldest one, works on it in the branch `ai/issue-<number>`, runs the three checks, opens a PR and takes the next. It runs in GitHub Actions, so your computer can be off. All the code is in [ai-factory.yml](../.github/workflows/ai-factory.yml).

## How to use it

1. Create an issue: what is needed and how to tell that it is done. One small task per issue.
2. Add the label `ai-ready`. This is your permission for a branch and a PR.
3. Review the PR and merge it. The issue closes by itself.

| What you see | What it means | What to do |
| --- | --- | --- |
| `ai-ready` | In the queue or in progress | Nothing |
| No label, and a PR | Ready for review | Merge or return it |
| `ai-blocked` | You are needed; the reason is in a comment | Answer in the issue and add `ai-ready` again |

**To return work:** comment in the issue, not in the PR, and add `ai-ready` again. The factory continues the same branch and PR.

**To stop it:** Actions tab → AI factory → "…" → Disable workflow.

## Limits

- The factory reads only issues and comments of the repository owner. Other people's text never reaches the AI.
- Only a person merges a PR. The factory does not change files in `.github/`.
- Every task starts from `main`. If a task depends on another, add the label after the first one is merged.
- The factory does not open a browser. Browser checks run in the PR after you press **Approve workflows to run**. Press it before merging.
- Do not describe vulnerabilities in an issue: the repository is public. See [SECURITY.md](../SECURITY.md).

## One-time setup

Replace `OWNER` with your GitHub login. You need a signed-in `gh` and a Claude subscription.

1. In the fork's Actions tab, press the button that enables workflows.
2. Run:

   ```sh
   gh repo edit OWNER/paws-of-georgia --enable-issues
   gh label create ai-ready --repo OWNER/paws-of-georgia --color 0E8A16 --description "Queued for the AI factory"
   gh label create ai-blocked --repo OWNER/paws-of-georgia --color D93F0B --description "The AI factory needs the owner"
   gh api -X PUT repos/OWNER/paws-of-georgia/actions/permissions/workflow -f default_workflow_permissions=read -F can_approve_pull_request_reviews=true
   ```

   The last command lets Actions create PRs.
3. Run `claude setup-token`, then `gh secret set CLAUDE_CODE_OAUTH_TOKEN --repo OWNER/paws-of-georgia`, and paste the token. It lasts one year and uses the limits of your subscription.
4. Merge `ai-factory.yml` into the fork's `main`: it does not start from another branch.

If the subscription limit is used up, the task stays in the queue and the factory tries again every three hours.
