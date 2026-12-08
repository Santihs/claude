# claude — personal Claude Code harness

Hooks, skills, agents, global rules, project template and evals, installed into `~/.claude` by `install.ts`.
TypeScript run by Bun, no runtime deps, must work on Debian and Windows. See `README.md`.

## Commands

```sh
bun install
bun test
bun run lint && bun run format && bun run typecheck
bun run lint:skills && bun tools/context-budget.ts
bun install.ts --dry-run && bun install.ts && bun sync.ts   # apply to ~/.claude, check drift
```

## Architecture

- `hooks/` → `~/.claude/harness/hooks/` (per-repo config: `hooks/_config.ts`, `.claude/harness.json`).
- `skills/`, `agents/`, `global/CLAUDE.md`, `global/settings.json` (merged, `{{CLAUDE_DIR}}` expanded).
- `tools/` checks and scaffolding · `evals/` `claude plugin eval` cases · `templates/project/` new-repo files.

## Rules

- Every hook change gets a test that runs the hook as a process (stdin JSON → exit code).
- Hooks fail closed when the dir or branch cannot be known, but must not block prose (false positives cost trust).
- Paths with `node:path` and `os.homedir()`; no bash-only logic; no symlinks.
- After changing installed files: `bun install.ts` then `bun sync.ts` must say "no drift".
- Decisions go to `docs/decisions.md` (newest first).
- Single-user repo: commit directly on `main` (`protectedBranches: []` in `.claude/harness.json`).

## Commit format

`[@santihs]: <type>: <description> — <details>` · types in `.release-it.js` · enforced by `.githooks/commit-msg`.
