# claude

Personal Claude Code harness: global rules, hooks, skills, agents and project templates.
Cross-platform (Debian + Windows): every script is TypeScript run by Bun, no dependencies.

Status: in progress. Hooks are generalized from a client project harness; per-repo config in `.claude/harness.json`:

```json
{
  "protectedBranches": ["main", "dev"],
  "testCommand": "pnpm test",
  "worktreeTestCommand": "sh scripts/t.sh {n}"
}
```

Test: `bun test hooks/`

## Install

```sh
bun install.ts --dry-run   # show what would change
bun install.ts             # copy into ~/.claude (or $CLAUDE_CONFIG_DIR); backups in ~/.claude/backups/harness-<time>/
bun sync.ts                # drift between repo and installed copy; --pull copies local edits back
```

Installs: `hooks/` and `statusline/` → `~/.claude/harness/`, `skills/`, `agents/`, `global/CLAUDE.md`, and merges
`global/settings.json` (hooks, statusLine, permissions, plugins) into `~/.claude/settings.json`, keeping your other keys.
