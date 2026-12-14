# Spec — hooks under parallel card sessions (2026-12-13)

Found running 3 `/card` sessions in parallel worktrees on Windows. Safety stays: never merge, never force-push,
never write to protected branches. Only false blocks and mixed metrics are fixed.

## 1. test-gate: worktree runner and recent green run

- Linked worktree, no `worktreeTestCommand`, and `scripts/test-worktree.sh` exists in the checkout →
  run `sh scripts/test-worktree.sh <n>` (or without `<n>` when the branch has no card number).
- Suite exits 127 / 9009 or prints "not recognized" / "command not found" → still blocks (fail closed),
  but the message says the runner is missing on this host and names the key to add: `worktreeTestCommand`.
- A `tests` event in the log with `failed: 0`, `passed > 0`, the same working-tree fingerprint
  (`tree`: `git write-tree` of the working tree incl. untracked) and age ≤ `greenRunMaxAgeMinutes`
  (default 120) → allow without re-running; logged as `gate {ok, reused}`. Any file change → new fingerprint → suite runs.
- `log-event` records `tree` and `dir` on `tests` events; `test-worktree` scripts count as test commands.

## 2. test-gate: branches without a card

- `harness.json` `skipGateBranches` (globs, `*` = any chars, default `[]`), e.g. `["sync/*", "hotfix/*"]` →
  gate skipped and logged. The no-card-number message names this key.

## 3. guard-git: branch in a fresh worktree

- Root cause: Git Bash paths (`cd /c/x`) were resolved by Node as `C:\c\x` → not a repo → unknown → blocked.
  On Windows `/<drive>/…` becomes `<drive>:/…` in `staticPath`.
- Unknown branch still blocks, but the message says why: unknowable directory (`cd $X`), directory does not exist,
  or not a git repo.

## 4. pbi-audit: parallel sessions share one log

- A run's sessions = sessions whose `bash` events ran `log-event.ts phase <n> …`. The run keeps phase events of
  `<n>` plus events of those sessions only. The run ends at another card's `gate start` only if logged by the same
  session. Logs without session ids → old behavior.

## 5. /card: card numbers

- Never guess the next card number. Create the card first, read the number from the returned URL/short id, then name the branch.

## 6. Project copies of hooks

- `sync.ts --project <dir>` reports `<dir>/.claude/hooks/*.ts` that differ from this repo (`project-copy-stale`).
  Recommended: delete the copies and point the project's settings at `~/.claude/harness/hooks/`.
