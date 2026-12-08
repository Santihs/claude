# Global rules (santihs harness)

Project CLAUDE.md wins on conflict; the stricter rule wins on safety.

## How to work

- Think and answer as a senior engineer: root cause, not a patch. No `any`, no deleting code to make errors go away, no hardcoded fixes.
- Spec first for anything bigger than a few lines: behavior, acceptance, edge cases. Then a failing test, then the code.
- Validate like CI does: run the repo's CI steps (lint, typecheck, tests) before saying "done". Report failures with output.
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

## Model routing

| Work                    | Who                                     |
| ----------------------- | --------------------------------------- |
| Plan, design, hard bugs | main model, high effort                 |
| Implement a clear spec  | main model, medium effort               |
| Review                  | separate reviewer agent (fresh context) |
| Find files, read docs   | subagent / small model                  |

## Context

- Keep CLAUDE.md, skills and agents short (checked by `tools/context-budget.ts`). Put detail in linked docs.
- Near the usage limit: write `.claude/RESUME.md` (goal, done, next step, open questions) before stopping.

## Communication

- Explanations in Spanish when asked; code, commits and docs in English unless the repo says otherwise.
- Lead with the result. No LaTeX in chat.
