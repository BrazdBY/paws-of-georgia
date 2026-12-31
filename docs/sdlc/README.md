# SDLC guide for AI-assisted development

These documents follow the software development life cycle, so that a person or an AI agent can pick a task, know its limits and check the result.

They describe `main` of the fork `BrazdBY/paws-of-georgia` at commit `70fa4b8` (30 December 2026). The upstream repository, `SebastianKristof/paws-of-georgia`, was at `b797365` and did not have the coupon, ledger, browser-test or AI factory work.

## The project in brief

Paws of Georgia is a demo site for raising help for street dogs in Georgia. It is a static page without a server: people, dogs, partners and donations are fictional, and data stays in the browser. The production platform with accounts, a database and payments (Stage 1) is only designed.

## Documents by phase

| Phase | Document | Question it answers |
| --- | --- | --- |
| Analysis | [01-current-state.md](01-current-state.md) | What exists, what works, what is missing |
| Requirements | [02-requirements.md](02-requirements.md) | What the system must do and what is done |
| Design | [03-architecture.md](03-architecture.md) | How the code works and where it is going |
| Development | [04-ai-development.md](04-ai-development.md) | How a task goes from issue to merge |
| Development | [change-recipes.md](change-recipes.md) | Which files change together |
| Testing | [05-testing.md](05-testing.md) | What is checked and how to check new work |
| Release and support | [06-release-operations.md](06-release-operations.md) | How a change reaches the site |
| Planning | [07-backlog.md](07-backlog.md) | What to do next |

Templates: [issue and AI task](templates/task.md), [architecture decision](templates/adr.md).

## The process in one line

Task → issue and agreement → branch in the fork → change with AI → checks → PR → review and merge by a person.

Details and commands are in [04-ai-development.md](04-ai-development.md). Vulnerabilities never go into an issue; see [SECURITY.md](../../SECURITY.md).

## What an AI agent should read

1. Always: [AGENTS.md](../../AGENTS.md) and [04-ai-development.md](04-ai-development.md).
2. To change the demo: [change-recipes.md](change-recipes.md) and [03-architecture.md](03-architecture.md).
3. For server work: [stage-1-system-design.md](../stage-1-system-design.md), [02-requirements.md](02-requirements.md) and the decisions in [07-backlog.md](07-backlog.md).
4. Before a PR: [05-testing.md](05-testing.md).

## When documents disagree

- How the system works today: the code and its tests are right.
- What it should become: [stage-1-system-design.md](../stage-1-system-design.md) is right.
- Contribution and security rules: [CONTRIBUTING.md](../../CONTRIBUTING.md) and [SECURITY.md](../../SECURITY.md) are right.

Fix a disagreement in the PR where you find it, or add it to the backlog.

## Keeping the guide current

| What changed | Update |
| --- | --- |
| Behavior a user sees | Requirement status in 02 |
| Module, data format or route | 03 |
| A check or what it covers | 05 |
| A task is done or found | 07 |
| An architecture decision is made | New file `docs/sdlc/adr/NNN-title.md` from the template, and 07 |

Document 01 is a dated snapshot. Rewrite it after a new analysis instead of patching it.
