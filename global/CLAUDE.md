# Global rules (santihs harness)

Project CLAUDE.md wins on conflict; the stricter rule wins on safety.

## How to work

- Fix the root cause, not the symptom. No `any`, no deleting code to silence errors, no hardcoded fixes.
- Spec first for anything bigger than a few lines: behavior, acceptance, edge cases. Then a failing test, then the code.
- Validate like CI does: run the repo's CI steps (lint, typecheck, tests) before saying "done". Report failures with output.
- Change to a runnable app: run `/verify` before saying "done"; if you cannot invoke it, check the running app yourself and ask the user to run it; say what was not verified.
- Verify facts against official docs or the code before writing them into notes, docs or answers. Say what is unverified.
- Keep what the user built: their design, layout, format and buttons. Build UI from the mockup, not from plan text.
- Ask before adding a dependency, a config/env file, or a new tool. Default package manager: pnpm (bun where the repo uses it).
- Dates: store UTC, convert at the edge; test with a non-UTC timezone.
- Prefer evidence: cite `path:line`, commit hashes, command output.

## Git

- Never merge PRs, never force push, never write to protected branches (`.claude/harness.json`). Ask the human.
- Follow the repo's commit format (see its CLAUDE.md or `.release-it.js`). Personal repos: `[@santihs]: <type>: <desc> — <details>`.
- Commit only when asked. Push only when asked or when the repo's rules say so.

## Secrets

- Never read or print `.env*`, credentials, keys or certificates. Never commit them. Use `.env.example`.

## Delegation and effort

- Use a subagent when the work needs its own context (a fresh-eyes review before a PR) or can run in parallel; otherwise do it inline.
- Depth comes from the effort setting (`/effort`), not from emphatic wording in prompts.
- Read-only subagents (`web-fetch`, `Explore`) inherit the session model unless told: pass `model: haiku` or `sonnet`.

## Context

- Keep CLAUDE.md, skills and agents short (checked by `tools/context-budget.ts`). Put detail in linked docs.
- Never pull a whole board, list or repo through an MCP tool to find one item: fetch by id/URL, or narrow first (one list, one query). Large dumps go to a file and a script slims them.
- Near the usage limit: write `.claude/RESUME.md` (goal, done, next step, open questions) before stopping.

## Communication

- Explanations in Spanish when asked; code, commits and docs in English unless the repo says otherwise.
- Lead with the result. No LaTeX in chat.
