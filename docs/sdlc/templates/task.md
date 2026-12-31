# Template: issue and AI task

The first part follows the "Feature proposal" form on GitHub. For a bug use the "Bug report" form. Do not describe vulnerabilities here; see [SECURITY.md](../../../SECURITY.md).

## 1. Issue

```md
Title: [Feature]: short outcome

User need and proposed outcome
- Who needs it and why:
- Now:
- After the change:

Acceptance criteria and testing approach
- [ ] Visible result:
- [ ] Forbidden or error case:
- [ ] What must not change:
- Tests:

Review scope
- Synthetic data only: yes
- Affects identity, payments, data, CI or deployment: yes / no
```

In the fork, the issue itself is the task for the [AI factory](../../ai-factory.md): add the label `ai-ready`.

## 2. Task for an AI in a session

Use it after the issue is agreed.

```md
Issue: link
Included:
Not included:
Likely files:
Decisions from the discussion:

Follow docs/sdlc/04-ai-development.md from step 3.
Show the plan first. At the end say what changed, what was checked and what was not.
```
