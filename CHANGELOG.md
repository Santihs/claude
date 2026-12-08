# Changelog

## 0.1.0 (2026-12-08)

### 🚀 Features

* evals in four layers — lint-skills.ts (frontmatter, harness and skill paths, --project mode found broken paths in karpathy-path and achilles), repo packaged as a plugin, claude plugin eval cases for skill triggers (4 positive, 1 negative) and card plan-stop behavior with LLM judge, weekly evals workflow, first run Δ +1.00 3773140
* global rules and context budget — CLAUDE.md from 4k prompts and 43 memories (senior mindset, spec and test first, CI-equivalent checks, keep user design, git and secret rules, model routing), context-budget.ts in CI ba54cdf
* install and drift check — install.ts copies into ~/.claude with backups and a hash ledger, sync.ts reports repo vs installed drift (--pull), settings merge with {{CLAUDE_DIR}}, Bun status line port, 71 tests db97ea9
* MCP and plugin audit — mcp-audit.ts lists MCP servers (user, per project, .mcp.json) and plugins, flags unpinned npx/uvx packages, plain-http remotes, literal secrets and untrusted marketplaces; first run found obsidian-vault on [@latest](latest) 11946f8
* secrets guard — guard-secrets.ts blocks reading or printing .env, credentials, keys and certificates from Read/Grep/Bash (safe .env.example allowed), permission deny list for secrets, force push and gh pr merge 96cd549
* skills, agents and project template — card (from pbi: gate, plan stop, test first, review, PR, retro), spec (SDD), branch-review, pr-desc, resume-checkpoint, verify-notes; implementer and reviewer agents (from sga); templates/project with CLAUDE.md, harness.json, REVIEW.md, DECISIONS.md, release-it, commit-msg hook and card retro template; new-project.ts scaffolder; log-event detects any test runner 7577482
* telemetry report — report.ts summarizes event logs (sessions, corrections rate, tool calls, failed calls, red test runs, PR gate blocks, minutes per card phase); on real logs it showed deliver (CI wait) as the longest phase; model routing table lives in global CLAUDE.md e33d9ec

### ⚙️ Infrastructure

* harness repo — git and test hooks generalized via .claude/harness.json, 60 Bun tests, CI on Ubuntu and Windows 97ba3f9

### 🔧 Chores

* DeUna linters and types — oxlint 1.63.0 and prettier 3.8.1 with the DeUna configs, @types/bun and tsc typecheck, whole repo formatted, shadowing and duplicate imports fixed, CI runs lint, format, typecheck and tests 59a330f
* versioning with release-it — DeUna commit format, commit-msg check in Bun with tests, CHANGELOG sections 19848fb

### 📚 Docs

* decisions, project history and Claude PR review — docs/decisions.md (7 ADRs), docs/history.md (evidence per project), claude-review.yml adapted from DeUna using the reviewer agent and REVIEW.md, README layout c541298
