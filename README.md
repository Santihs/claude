# claude

Personal Claude Code harness: global rules, hooks, skills, agents and project templates.
Cross-platform (Debian + Windows): every script is TypeScript run by Bun, no dependencies.

Status: in progress. Hooks are generalized from a client project harness; per-repo config in `.claude/harness.json`:

```json
{ "protectedBranches": ["main", "dev"], "testCommand": "pnpm test", "worktreeTestCommand": "sh scripts/t.sh {n}" }
```

Test: `bun test hooks/`
