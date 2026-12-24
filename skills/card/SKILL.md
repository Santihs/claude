---
name: card
description: Work one task card (issue, ticket, Trello/Jira/GitHub card) end to end — gate, analyze, plan with one human approval, test first, implement, review, PR, retro with metrics. Use when the user says "/card <n>", "work on #n", "pick up the next card/issue", or gives an issue link to implement.
---

# /card <n> [--autonomous]

Goal: deliver card `<n>` as a reviewed PR with green checks, plus a retro that improves this harness.
Project rules win over this file: the repo's `CLAUDE.md`, `.claude/harness.json`, `REVIEW.md`, `docs/`.
Agents never merge (`guard-git` blocks it); a human does.

Log each phase start and end, because `pbi-audit` uses these events to check the run (e.g. plan before code):
`bun "$HOME/.claude/harness/hooks/log-event.ts" phase <n> <phase> start|end`. Phases: gate, analyze, plan, test-first, implement, review, deliver, retro.

## Gate (Definition of Ready)

Fetch only this card, by its URL or id (`/card <n> <url>` when given); never list a whole board to find it.
The card has a clear goal, acceptance criteria, size ≤ medium, and is not blocked. If anything is missing, stop and list it, with your recommended answer for each gap.
No card yet? Create it first and take `<n>` from the returned URL or short id; never pick "the next number" yourself, because parallel sessions pick the same one.
Update the local default branch (`git fetch`, `pull --ff-only`) before branching.

## Analyze

Read the card yourself. Code and long docs go to one `Explore` subagent with `model: sonnet`, before `EnterPlanMode`
(`--autonomous` too); skip it only when the card already names the 1–3 files to touch, and then read those files yourself.
Brief it with the card text, acceptance criteria and what to look for. Ask for a summary (≤ 150 lines, no file dumps):
code involved, what to reuse, existing tests, risks, each with `file:line`, plus what it did not check.
Then re-read, only those ranges, whatever you will change or quote in the plan: the summary is a map, not evidence.

## Plan: the one human stop

Reuse before writing new code. In plan mode do not explore again, only targeted reads to fill a gap (a wider scope
after feedback gets one more `Explore` subagent). Plan in plan mode: context, files,
approach, tests to write first (named as business cases), how each acceptance criterion will be proven, commits,
estimate, risks (money, auth, data, prod), open questions with your recommended answer. Approval only through `ExitPlanMode`: the human must see this plan before any code, so "go ahead" or similar
written before the plan existed does not count. If plan mode is unavailable, end your turn with the plan.
Run it in an interactive session, never as an Orca worker: workers get no plan mode or human stop (2026-12-15: $2.65, no result).
After approval, work alone to the PR. Model per phase: plan on Opus, implement on Sonnet (`/model opusplan` does
both; `--autonomous` has no plan mode, so its plan runs on the session model); review via the `reviewer` subagent (Sonnet), Opus only for money, auth, data or migration risk.

`--autonomous` (only when the human typed it): write the plan to `<scratchpad>/plan-<n>.md` instead of stopping, with
the time/token budget available and whether to finish fast or use it. If something outside the code blocks you
(missing file, failing credential, tool error), record it under **Blockers** in the PR body instead of working around it.

## Done when

- Branch `<type>/<n>-<slug>` from the updated default branch.
- Each acceptance criterion is proven by a named test that failed before the change for the right reason (keep that red output).
- Tests assert outcomes, mock only external boundaries, have no sleeps or order dependence.
- The repo's CI steps pass locally. A failure is never called flaky without evidence.
- If the change affects a runnable app, `/verify` was run and its result reported; if it cannot run, say what was not verified.
  If you cannot invoke `/verify`, exercise the running app yourself and ask the user to run it.
  A repo with no recorded run recipe can use `/run-skill-generator` once.
- One final review by the `reviewer` agent (`/code-review high` for money/auth). Real findings are fixed.
  Out-of-scope bugs become proposed cards, not silent fixes.
- Commits in the repo's format. PR opened with `gh pr create`. `gh pr checks <pr> --watch` shows every required check green ("no checks reported" is not green).

## Retro

Run `bun "$HOME/.claude/harness/hooks/pbi-audit.ts" <n>`; every ❌ is a deviation. Write `docs/metrics/cards/<n>.md`
from `_template.md`: planned vs delivered, timings, review findings fixed, user corrections (quoted), max 3 proposals
to improve this skill or the hooks. Commit it in the same PR.
