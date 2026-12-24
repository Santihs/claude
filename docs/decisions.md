# Decisions

Newest first. Never edit an old entry; supersede it.

## 2026-12-24 — /verify only on request

- **Context:** $20 plan, about 8 tasks per 5 h window. In `barrier/web`, one `/verify` cost about 15–25% of a card (API-price weighting, a proxy for the plan limit).
- **Decision:** UI or flow changes run the repo's smoke script if it has one; `/verify` only when the user asks. Supersedes the mandatory `/verify` of 2026-12-23.
- **Consequences:** visual bugs that only a driven app shows can reach a PR; the report must say what was not verified.

## 2026-12-23 — Verify in the running app, threat model, review CI, /maintain

- **Context:** comparison with Boris Cherny's Claude Code tips: tests alone were the only proof, new repos had no threat model or CI review, no maintenance routine.
- **Decision:** use the bundled `/verify` (no own verify skill) in `/card` and the global rules; `new-project.ts` adds `docs/SECURITY.md` and `claude-review.yml` (skipped if a workflow already uses claude-code-action); new `maintain` skill for one PR per run.
- **Consequences:** whether Claude can invoke `/verify` by itself is unverified, so the rule has a fallback. The workflow needs `CLAUDE_CODE_OAUTH_TOKEN` and has not run on GitHub. `maintain` has not run yet.

## 2026-12-23 — Install keeps hooks added by other tools

- **Context:** `mergeSettings` replaced the whole `hooks` key, so `install.ts` removed Orca's agent hooks from `~/.claude/settings.json`.
- **Decision:** only commands under `/harness/hooks/` are replaced; any other hook entry is kept, after the harness ones.
- **Consequences:** a hand-added hook now survives installs; remove it by hand if unwanted.

## 2026-12-23 — /card explores code with a Sonnet subagent

- **Context:** `/card` read the code in the main session; parttime `/pbi` already delegates it (backend_gastro `f70a726`, #224).
- **Decision:** `/card` has an Analyze step: one `Explore` subagent with `model: sonnet` before plan mode; the plan stays on Opus. Contract test in `tools/card-skill-contract.test.ts`.
- **Consequences:** less Opus context spent on reading; the session re-reads only what it will change or quote.

## 2026-12-21 — 1M window for Sonnet 5.6 and Opus 5.6

- **Context:** `modelSettings` had `autoCompactWindow: 1000000` for older models only; the 5.6 models ran with a 400k window. The installer also dropped `modelSettings` (not in `SETTINGS_KEYS`).
- **Decision:** `global/settings.json` sets 1M for both 5.6 models; `modelSettings` is a harness-owned key.
- **Consequences:** a new model needs its entry here. A larger window lowers the percentage used, not the tokens spent; sessions can grow further before compacting.

## 2026-12-18 — claude-obsidian off by default; subagent models

- **Context:** /doctor over 50 sessions: claude-obsidian had 1 skill call in its lifetime but 10 skills + hooks in every session; two agents were pinned to sonnet-4-6 ($3/$15 vs $2/$10); built-in subagents inherited Opus.
- **Decision:** `claude-obsidian` is `false` in `global/settings.json` (enable it per vault repo); agents use `model: sonnet`; global rule: read-only subagents get `model: haiku` or `sonnet`.
- **Consequences:** a vault repo must set `enabledPlugins` true in its own `.claude/settings.json`.

## 2026-12-15 — Parttime frictions fixed in the harness

- **Context:** parttime run: `gh pr create --repo <other>` gated the cwd's checkout; the harness was installed by hand per config dir; `new-project.ts` added `[@santihs]` release/commit files to team repos; spend per card needed a manual grep; Orca workers ran `/pbi` with no plan mode.
- **Decision:** test-gate blocks when `-R/--repo` is not the checkout's origin; `install.ts`/`sync.ts` cover `~/.claude` plus every `~/.claude-*` already holding the harness (`CLAUDE_CONFIG_DIR` still pins one); scaffold skips `.release-it.js` and `.githooks/` when the repo has its own convention; `tokens.ts --by-card` groups sessions by their first pbi/card/card-gate Skill call or typed `/pbi n`, restarts included; `/card` says never run as an Orca worker.
- **Consequences:** a new config dir is picked up after one manual `CLAUDE_CONFIG_DIR=… bun install.ts`.

## 2026-12-15 — Fetch one card, never the whole board

- **Context:** `trelloReadCard list_by_board` on GAMA (118 cards) returned 261k chars (~65k tokens), half of it DONE/REMOVED; `card-gate` ran it on every `/pbi`, and coordination re-read it, paying it again as cache reads on each later call.
- **Decision:** global rule: fetch by id/URL or narrow first; large dumps go to a file and a script slims them. `/card` fetches only its card. Coordination passes the card URL to `/pbi`.
- **Consequences:** ~65k → ~3k tokens per board read; repo skills (parttime `card-gate`, `/pbi`, `status-report`) are updated in their repos.

## 2026-12-15 — Concise output style everywhere

- **Context:** terse answers already preferred (caveman, "lead with the result"); the style was set per folder only.
- **Decision:** `outputStyle: "Concise"` is a harness-owned settings key, installed globally. Code profile (claude-obsidian off) lives in each repo's `.claude/settings.json` (worktrees inherit it) plus `parttime/.claude` for coordinator sessions.
- **Consequences:** a repo or local setting can still override the style.

## 2026-12-15 — Spend logged per session (SessionEnd)

- **Context:** model-per-phase and harness trims need real numbers across repos, not one-off benchmarks.
- **Decision:** `hooks/token-meter.ts` on SessionEnd logs a `tokens` event (list-price USD from the official pricing page, per-model usage, first-call context) to the repo's `.claude/logs`; `tools/report.ts` shows spend, fixed context and USD per card. Logic shared in `hooks/_tokens.ts`.
- **Alternatives:** Stop hook (re-reads the transcript every turn); statusline only (no history).
- **Consequences:** 0 model tokens (prints nothing), ~90 ms per session end. USD is list price: on Pro/Max it reads as relative cost, not a bill. Prices need an update when models change (unknown models are reported as unpriced).

## 2026-12-15 — Code repos turn off claude-obsidian

- **Context:** A/B on quiron (search + backlinks task, 2 rounds, Opus): same quality (oracle 6/6 both arms), harness arm ~15–20% more tokens. Diff of injected context: skill listing +5.6k, MCP tools +3.2k, MCP instructions +2.2k, agents +0.9k, caveman SessionStart +0.7k (rough, bytes/4). Bench: `C:\SANTIAGO\bench`.
- **Decision:** `.claude/settings.json` in this repo and in `templates/project/` sets `claude-obsidian` to `false`; the plugin stays on globally for the vaults.
- **Consequences:** next: move repo-specific user skills out of `~/.claude/skills`, turn claude.ai connectors off per project, rerun one A/B round to confirm.

## 2026-12-15 — Model per phase in /card

- **Context:** Pro plan ($20) runs out after ~8 cards with 3 in parallel; Opus on every phase burns the window.
- **Decision:** `/card` plans on Opus and implements on Sonnet (`/model opusplan`); the `reviewer` agent runs on Sonnet (`model: sonnet`), Opus only for money, auth, data or migration risk.
- **Alternatives:** Opus everywhere (best quality, quota gone fast); Sonnet everywhere (weaker plans, more rework).
- **Consequences:** savings not measured yet; next step is tokens per phase in the `/card` retro to confirm.

## 2026-12-13 — Hooks flexible under parallel card sessions

- **Context:** 3 parallel `/card` sessions in worktrees (Windows host, backend_gastro) hit false blocks: test-gate ran `php artisan test` on the host, blocked `sync/*` branches; guard-git said "cannot resolve" the branch; pbi-audit mixed the sessions' events. Spec: `docs/specs/2026-12-13-parallel-cards.md`.
- **Decision:** guard-git root cause was Git Bash paths (`cd /c/x` → `C:\c\x`): `staticPath` now maps `/<drive>/…` on Windows, and an unknown branch says why. test-gate uses `scripts/test-worktree.sh` when a worktree has no `worktreeTestCommand`, names the key when the runner is missing on the host, skips `skipGateBranches`, and reuses a green run whose working-tree fingerprint (`git write-tree` of a temp index) matches and is ≤ `greenRunMaxAgeMinutes` old. pbi-audit scopes a run to the sessions that logged its phases. `/card` creates the card before using its number. `sync.ts --project <dir>` flags stale hook copies.
- **Consequences:** blocks stay for protected branches, force push, merges, red or untested suites. A green run is only reused for byte-identical content; the log is not tamper-proof (same trust as before: the agent can already edit files).

## 2026-12-08 — install removes files the repo dropped

- **Context:** PR #2 review: `install.ts` never deleted and rewrote the ledger with current files only, so a skill/agent removed from the repo kept loading from `~/.claude` and `sync.ts` could never report `removed-from-repo`.
- **Decision:** install compares with the previous ledger. A dropped file unchanged since install is backed up and deleted; a hand-edited one is kept and its ledger entry carried forward, so sync keeps reporting it until the human decides. No readable ledger → nothing is removed. Only ledger paths are ever touched.
- **Consequences:** removing a skill/agent from the repo now takes effect on the next install.

## 2026-12-08 — Unhobble the harness for Opus 5.x

- **Context:** "Unhobbling agent harnesses" (claude.dev, 2026-12-08): verification rituals, how-to-think rules, fixed steps, forced delegation and overlapping tools add cost without accuracy on Opus 5.x. Baseline evals: `card-plan` 1.00, `card-gate-stop` 1.00 (3 runs each).
- **Decision:** global rules state outcomes, not how to think; the model-routing table becomes "delegate when it needs its own context or runs in parallel; depth via effort". `/card` keeps the gate, the plan stop, phase logging (with its reason) and the retro; steps 3–6 become a Definition of Done; dropped "run the suite twice", "smallest change to green", "tee every red run". `--autonomous` states its budget and reports Blockers in the PR. `implementer` agent removed (duplicated `/card`).
- **Consequences:** first rewrite dropped both cases to 0.78: "go ahead" in the prompt was read as plan approval once the rule lost its reason. Stating why the stop exists restored 1.00/1.00; `card-plan` cost $0.35 → $0.27. Hooks unchanged: guardrails stay in code. Lesson: when trimming a kept rule, keep its _why_.

## 2026-12-08 — LF line endings on every OS

`.gitattributes` sets `* text=auto eol=lf`. The Windows CI runner has `core.autocrlf=true`, so checkout wrote CRLF and `prettier --check` (`endOfLine: 'lf'`) failed on all 88 files. Pinning the endings in the repo covers CI and local Windows clones alike, instead of a CI-only `autocrlf false`. With format passing, Windows `bun test` exposed a hook bug: `staticPath` rejected any `~`, so 8.3 short paths (`C:\Users\RUNNER~1\...`) failed closed; now only a word-initial `~` is treated as an expansion.

## 2026-12-08 — Paid evals weekly at night, only on change

- **Context:** a full eval run cost $2.60 and ~10% of a 5 h session window.
- **Decision:** L1 on every commit; one case after a skill change; full suite in CI (`evals.yml`) Sunday 08:00 UTC only when
  skills/agents/global rules/cases changed (fingerprint from `tools/eval-weekly.ts` as cache key); manual run with `force`.
- **Consequences:** no spend when nothing changed; runs while I am not using Claude; with the OAuth token it still counts toward the weekly limit. Needs the GitHub remote.

## 2026-12-08 — Evals with the official `claude plugin eval`

- **Context:** needed trigger and behavior evals for skills and agents.
- **Decision:** package the repo as a plugin (`.claude-plugin/plugin.json`) and use `claude plugin eval`.
- **Alternatives:** custom `claude -p` runner + judge (more code to maintain, no baseline arm).
- **Consequences:** free with/without ablation (Δ proves the skill causes the behavior); costs tokens, so weekly/manual, not per push.

## 2026-12-08 — Third-party skills are not vendored

- **Context:** archify (25 MB) and skill-creator live in `~/.agents/skills`.
- **Decision:** keep them out of the repo; install them with their own tooling.
- **Consequences:** smaller repo, no stale copies; README lists them as optional.

## 2026-12-08 — Plugins declared in settings, no plugins.ts

- **Context:** plan listed a `plugins.ts` installer.
- **Decision:** `enabledPlugins` + `extraKnownMarketplaces` in `global/settings.json`; Claude Code installs them.
- **Consequences:** one less script; `mcp-audit.ts` checks the marketplace owners.

## 2026-12-08 — Linters and format from DeUna

- **Decision:** oxlint 1.63.0 + prettier 3.8.1 with the DeUna configs, `tsc --noEmit` with `@types/bun`, release-it with DeUna CHANGELOG sections and commit format `[@santihs]: <type>: <desc>`.
- **Consequences:** same habits across personal repos; commit-msg hook enforces the format.

## 2026-12-08 — Per-repo config in `.claude/harness.json`

- **Context:** gastro hooks hardcoded `main`/`dev` and a docker/artisan test command.
- **Decision:** `protectedBranches`, `testCommand`, `worktreeTestCommand` per repo; defaults protect main/master/dev/develop; no test command → PR gate off.
- **Consequences:** same hooks work in any repo; fail closed on branch protection.

## 2026-12-08 — Install by copy with a hash ledger

- **Context:** symlinks break on Windows; skill copies drifted across vaults before.
- **Decision:** `install.ts` copies into `~/.claude` (backups, idempotent), writes `harness/manifest.json`; `sync.ts` reports drift both ways.
- **Consequences:** works on Windows; edits in `~/.claude` are detected and can be pulled back.

## 2026-12-08 — Bun + TypeScript only, no runtime dependencies

- **Context:** Debian and Windows; the bash status line and `.githooks` did not port.
- **Decision:** all hooks and tools in TypeScript run by Bun; git hooks are a 2-line `sh` wrapper calling Bun (Git for Windows ships sh).
- **Consequences:** one language, testable with `bun test`; Node ≥ 22.18 also runs the hooks.
