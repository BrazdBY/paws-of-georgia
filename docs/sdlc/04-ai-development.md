# 04. Development process with AI

One task, one issue, one branch, one PR. The rules come from [CONTRIBUTING.md](../../CONTRIBUTING.md). If the documents disagree, that file is right.

## Seven steps

| Step | What happens | Who | Go on when |
| --- | --- | --- | --- |
| 1. Choose | Take a task from the [backlog](07-backlog.md) or describe a new one | Contributor | The benefit and acceptance criteria are clear |
| 2. Agree | Create an issue and discuss the solution | Contributor and maintainer | The maintainer agrees |
| 3. Start | Create a branch in the fork | AI or contributor | The branch starts from the current `main` |
| 4. Build | Plan, test, change, documents | AI; the contributor reviews the plan | Acceptance criteria are met |
| 5. Check | Run the checks and read the changes | AI, then contributor | Everything passes |
| 6. Submit | Open a PR | AI or contributor | The PR is filled in and CI passes |
| 7. Accept | Review, merge, publish | Maintainer | The change is checked on the site |

Review comments return the task to step 4, in the same branch and PR.

**Found a vulnerability?** Do not create an issue or PR. Report it privately as described in [SECURITY.md](../../SECURITY.md) and wait for an answer.

## Two places of work

| | Fork | Upstream |
| --- | --- | --- |
| Repository | `BrazdBY/paws-of-georgia` | `SebastianKristof/paws-of-georgia` |
| Who agrees and merges | Fork owner | Upstream maintainer |
| Branch starts from | `origin/main` | `upstream/main` |
| Steps 3 to 6 | By hand or by the [AI factory](../ai-factory.md) | By hand |
| Before the first substantial change | Nothing | Agree contribution terms: the license is undecided |

In the fork, the label `ai-ready` on an issue is the owner's permission for the factory to create a branch and a PR. A person still reviews and merges.

## Commands

**Once: connect the fork.** For a folder cloned from upstream:

```sh
git remote rename origin upstream
git remote add origin https://github.com/YOUR-LOGIN/paws-of-georgia.git
```

**Step 3: branch.** For work in the fork:

```sh
git fetch origin
git switch -c fix/short-name origin/main
```

For a PR to upstream, use `git fetch upstream` and `upstream/main`. Branch names start with `feat/`, `fix/`, `docs/` or `chore/`.

**Step 5: checks**

```sh
node scripts/check-demo.cjs
node tests/demo-smoke.cjs
node tests/server-smoke.cjs
git status
git diff
```

For interface changes also run the [browser checks](../../README.md#browser-checks) and look at the pages in three languages at 320 px.

**Step 6: submit**

```sh
git add path/to/file
git commit -m "Fix short description"
git push -u origin fix/short-name
```

Add files by name, not with `git add .`. Fill in the [PR template](../../.github/pull_request_template.md). Write issues, commits, PRs and documents in English.

## When a separate review is needed

Say so in the issue if the task touches:

- sign-in, roles or data visibility;
- donations, coupons, expenses or settlements;
- storage, schema or migrations;
- dependencies, CI, `vercel.json`, the Content Security Policy or publishing.

Access, storage and money changes also need tests of what must be refused.

## Rules for AI

**On its own:** read the code, propose a plan, change files within the task, write tests, run checks, draft issues and PRs.

**With the contributor's permission:** push a branch, create an issue or PR, comment on GitHub.

**Never:**

- push to upstream or merge a PR without a person's explicit decision;
- add real data, secrets or material without rights to it;
- describe vulnerabilities in public or commit the `private/` folder;
- weaken a test or change code outside the task;
- present demo checks as real security.

If something is unclear or contradicts the issue, the AI stops and asks.

## Done when

- [ ] the criteria in the issue are met;
- [ ] there is a test, or a reason why none is needed;
- [ ] all checks pass;
- [ ] the PR has no unrelated files, secrets or real data;
- [ ] related documents are updated.

## Ready prompts

**Issue**

> Read AGENTS.md, docs/sdlc/04-ai-development.md and task B-12 in the backlog. Do not change code. Draft an issue from docs/sdlc/templates/task.md. Do not send anything to GitHub.

**Plan and code**

> The issue for B-12 is agreed. Propose a short plan and wait for my answer. Then create a branch, add a failing test and make the change. Use docs/sdlc/change-recipes.md.

**Check**

> Check the branch against the issue and the "Done when" list. Run all checks, show the results and list the changed files.

**PR**

> Draft the PR description from .github/pull_request_template.md. Tick only what was really checked. Do not send it without my permission.
