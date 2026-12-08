---
name: card
description: Work one task card (issue, ticket, Trello/Jira/GitHub card) end to end — gate, analyze, plan with one human approval, test first, implement, review, PR, retro with metrics. Use when the user says "/card <n>", "work on #n", "pick up the next card/issue", or gives an issue link to implement.
---

# /card <n> [--autonomous]

Project rules win over this file: the repo's `CLAUDE.md`, `.claude/harness.json`, `REVIEW.md`, `docs/`.
Agents never merge, in any form (enforced by `guard-git`).

Mark every phase for the retro (never skip):
`bun "$HOME/.claude/harness/hooks/log-event.ts" phase <n> <phase> start|end`

**One stop by default: the plan.** After approval the session runs alone to the PR.
`--autonomous` only when the human typed it (simple tasks): plan written to a file, no stop.

## 0. gate (Definition of Ready)

Card has: clear goal, acceptance criteria, size ≤ medium, not blocked. Missing → stop, list what is missing.
Update the local default branch (`git fetch`, `pull --ff-only`). Do not create the branch yet.

## 1. analyze

Read the card, linked docs and the code involved. Reuse before writing new code.
Output: each acceptance criterion → how it will be proven; open questions; risks (money, auth, data, prod).

## 2. plan — STOP (plan mode; `--autonomous`: write `<scratchpad>/plan-<n>.md` instead)

Plan file: context, files, approach, **tests to write first** (named as business cases), verification,
commits, estimate, open questions with your recommended answer. Approval only through `ExitPlanMode`.

## 3. test first

Branch `<type>/<n>-<slug>` from the updated default branch. Minimal stubs so the red is about behavior.
Run the tests: RED for the right reason (record it in one line). Quality bar: one behavior per test,
asserts outcomes, mocks only at external boundaries, no sleeps or order dependence.

## 4. implement

Smallest change to green. Save every red run (`| tee <scratchpad>/red-<n>.txt`); never call a failure
flaky without evidence. Run the full suite twice; results must match.

## 5. review

Run the `reviewer` agent (or `/code-review medium`, `high` for money/auth). Wait for it. Fix real
findings, rerun tests. Out-of-scope bugs → propose new cards, never fix silently.

## 6. deliver

Commits in the repo's format. Push, `gh pr create` ready for review (test-gate blocks red tests).
`gh pr checks <pr> --watch` until every required check is green; "no checks reported" is not green.

## 7. retro

`bun "$HOME/.claude/harness/hooks/pbi-audit.ts" <n>`; every ❌ is a deviation.
Write `docs/metrics/cards/<n>.md` from `_template.md`: planned vs delivered, timings, review findings
fixed, user corrections (quoted), max 3 proposals to improve this skill/hooks. Commit it in the same PR.
