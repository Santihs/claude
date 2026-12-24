# claude

[![ci](https://img.shields.io/github/actions/workflow/status/Santihs/claude/ci.yml?branch=main&style=flat-square&label=ci)](https://github.com/Santihs/claude/actions/workflows/ci.yml)
[![release](https://img.shields.io/github/v/release/Santihs/claude?style=flat-square)](https://github.com/Santihs/claude/releases/latest)
![Bun](https://img.shields.io/badge/Bun-1.4.5-f9f1e1?style=flat-square&logo=bun&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Platforms](https://img.shields.io/badge/platforms-Debian%20%7C%20Windows-555?style=flat-square)

Personal Claude Code harness: global rules, hooks, skills, agents, project templates and evals.
Cross-platform (Debian + Windows): every hook and tool is TypeScript run by Bun, with no runtime dependencies
(dev tools only: oxlint, prettier, typescript, release-it).

Built from evidence: a review of 9 projects, ~4,260 prompts and 43 memories (`docs/history.md`).
Every design choice is recorded in `docs/decisions.md`.

## Requirements

- [Bun](https://bun.sh) ≥ 1.4 (Node ≥ 22.18 also runs the hooks)
- git (Windows: Git for Windows, its `sh` runs the git hooks)
- Claude Code CLI (for evals)

## Install into Claude Code

```sh
bun install
bun install.ts --dry-run   # show what would change
bun install.ts             # copy into ~/.claude (or $CLAUDE_CONFIG_DIR); backups in ~/.claude/backups/harness-<time>/
bun sync.ts                # drift between repo and installed copy; --pull copies local edits back
```

What it installs:

| From                    | To                                                                                                                               |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `hooks/`, `statusline/` | `~/.claude/harness/`                                                                                                             |
| `skills/`, `agents/`    | `~/.claude/skills/`, `~/.claude/agents/`                                                                                         |
| `global/CLAUDE.md`      | `~/.claude/CLAUDE.md`                                                                                                            |
| `global/settings.json`  | merged into `~/.claude/settings.json`: `hooks` and `statusLine` replaced, `permissions` and plugins merged, every other key kept |

`{{CLAUDE_DIR}}` in `global/settings.json` is replaced with the absolute config dir, so hook commands work on Linux and Windows.
The installer never touches `.credentials.json`, history or sessions.

## What you get

| Part         | Contents                                                                                                                                                                                                                                                                                |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hooks        | `guard-git` (agents never merge, force push or write to protected branches) · `test-gate` (no `gh pr create` with red tests) · `guard-secrets` (never read or print `.env`, keys, credentials) · `log-event` (redacted event log) · `pbi-audit` (checks a card run followed its phases) |
| Skills       | `card` (gate → plan stop → test first → implement → review → PR → retro) · `spec` (SDD) · `branch-review` · `pr-desc` · `resume-checkpoint` · `verify-notes` · `maintain` (weekly maintenance, one PR)                                                                                  |
| Agents       | `reviewer`                                                                                                                                                                                                                                                                              |
| Global rules | `global/CLAUDE.md`: senior mindset, spec and test first, CI-equivalent checks, keep the user's design, git and secret rules, model routing                                                                                                                                              |
| Status line  | `statusline/statusline.ts`: user, dir, branch, model, context %, 5 h and weekly usage                                                                                                                                                                                                   |

## Use it in a project

```sh
bun tools/new-project.ts <repo-dir>    # adds CLAUDE.md, .claude/harness.json, REVIEW.md, DECISIONS.md, docs/SECURITY.md,
                                       # .release-it.js, .githooks/ and docs/metrics/cards/_template.md,
                                       # .github/workflows/claude-review.yml (never overwrites)
git -C <repo-dir> config core.hooksPath .githooks
```

Per-repo config `.claude/harness.json` (missing file → defaults protect main/master/dev/develop, PR gate off):

```json
{
  "protectedBranches": ["main", "dev"],
  "testCommand": "pnpm test",
  "worktreeTestCommand": "sh scripts/t.sh {n}"
}
```

## Tools

| Command                          | Does                                                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `bun run lint:skills`            | skill/agent frontmatter and paths; `bun tools/lint-skills.ts --project <repo>` checks a project's `.claude/` |
| `bun tools/context-budget.ts`    | fails if CLAUDE.md, SKILL.md or agent files grow past their line budget                                      |
| `bun tools/mcp-audit.ts`         | lists MCP servers and plugins; flags unpinned packages, plain http, literal secrets, untrusted marketplaces  |
| `bun run report [repo] --days 7` | report from `.claude/logs`: corrections rate, tool calls, red tests, gate blocks, minutes per card phase     |

## Evals

Four layers, see `evals/README.md`. The repo is also a plugin (`.claude-plugin/plugin.json`), so the official runner works:

```sh
bun run eval:triggers   # does the right skill fire? (with vs without the plugin)
bun run eval            # all cases, LLM judge included; capped at $3
```

## Development

```sh
bun test                # 85 tests
bun run lint && bun run format && bun run typecheck
bun run check           # format + lint autofix
```

- Commits: `[@santihs]: <type>: <description> — <details>`; types `feat fix ui infra refactor perf chore docs test`.
  Enforced by `.githooks/commit-msg` (`git config core.hooksPath .githooks`).
- Release: `bun run release` (release-it bumps `package.json`, writes CHANGELOG with DeUna sections, tags). No remote yet: `bun run release:local`.
- CI (`.github/workflows/`): `ci.yml` lint, format, typecheck, tests, budgets on Ubuntu and Windows ·
  `evals.yml` weekly/manual (needs `ANTHROPIC_API_KEY`) · `claude-review.yml` PR review (needs `CLAUDE_CODE_OAUTH_TOKEN`).

## Optional third-party skills

archify, skill-creator: install with their own tooling (not vendored, see `docs/decisions.md`).
