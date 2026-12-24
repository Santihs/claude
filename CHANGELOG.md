# Changelog

## [0.6.0](https://github.com/Santihs/claude/compare/v0.5.0...v0.6.0) (2026-12-24)

### 🚀 Features

* maintain skill for weekly repo maintenance — one evidence-backed PR per run, safe to run unattended from a routine, contract test ([c80f78a](https://github.com/Santihs/claude/commit/c80f78a0dfac46bafbf3d17d218daa62112844ec))
* require /verify before done on runnable apps — /card done-when and global rules, with contract test ([8723214](https://github.com/Santihs/claude/commit/8723214dedb3668fcc45ee8d7e86d7ab592515cd))
* scaffold threat model and Claude review workflow — new-project adds docs/SECURITY.md and .github/workflows/claude-review.yml, skips the workflow when one already uses claude-code-action ([d0dee20](https://github.com/Santihs/claude/commit/d0dee2006c88855abec99fd69624da5b028edf72))

### 🐛 Bug Fixes

* /verify only on request — UI changes run the repo smoke script, to save plan quota ([645890b](https://github.com/Santihs/claude/commit/645890b21fac4b6d47cb4adbdf7b0b10006de258))

### 🔧 Chores

* ignore .worktree — local worktrees for parallel Orca sessions ([de01c4d](https://github.com/Santihs/claude/commit/de01c4de557ec2d990ad0bef0bdfe88ba09c3bfd))

### 📚 Docs

* verify, threat model and maintain — README, decision entry, fallback when /verify cannot be invoked ([f56a3f9](https://github.com/Santihs/claude/commit/f56a3f96257a6b8c8821f4851fa0170648d732bb))

## [0.5.0](https://github.com/Santihs/claude/compare/v0.4.0...v0.5.0) (2026-12-23)

### 🚀 Features

* concise output style everywhere — outputStyle becomes a harness-owned settings key set to Concise in global settings; install test covers it ([4118546](https://github.com/Santihs/claude/commit/41185463bf8e9693f56516ba4e01b01b4d900177))
* fetch one card, never the whole board — global rule to fetch MCP items by id/URL or narrow first (dumps go to a file, a script slims them); /card fetches only its card; GAMA board dump measured at ~65k tokens vs ~3k slim ([eee9eec](https://github.com/Santihs/claude/commit/eee9eecae086f6e96e2bf9cdedb9082831b3b072))

### 🐛 Bug Fixes

* 1M window for sonnet and opus 5.6 — installer now merges modelSettings, which it silently dropped ([2c3eb42](https://github.com/Santihs/claude/commit/2c3eb42e4509035e685947977cad3f7d8f7cc3e7))
* install keeps other tools' hooks, /card explores with sonnet — mergeSettings replaces only /harness/hooks/ commands; Explore subagent before plan mode ([41c3a06](https://github.com/Santihs/claude/commit/41c3a06dc6ab01b1807806dd59602ea1b2b7a3cc))
* parttime frictions — test-gate blocks when gh pr create --repo/-R is not the checkout's origin (it gated the cwd's repo); install/sync cover ~/.claude plus every ~/.claude-* already holding the harness; new-project skips the personal .release-it.js and .githooks/ when the repo has its own convention; tokens.ts --by-card groups sessions by their first pbi/card/card-gate call, restarts included; /card never runs as an Orca worker ([efa8f62](https://github.com/Santihs/claude/commit/efa8f62a305468b5e244c025a6e19cf2afe7f4a9))
* token meter for parallel cards — price opus/sonnet 5.6, match phases only against the session's own card, count subagents when given a session file ([3bb42b4](https://github.com/Santihs/claude/commit/3bb42b4f5f0d58449dbcd7cae4739765b774c0a6))

### 🔧 Chores

* bump dev dependencies — @types/bun 1.5.0 and lockfile transitive updates ([cfafd6e](https://github.com/Santihs/claude/commit/cfafd6e49ca794bf9e4c5e9dcdc524a72d09b563))
* doctor cleanup — claude-obsidian off by default (enable per vault repo), global rule to pass model haiku/sonnet to read-only subagents; /doctor over 50 sessions found 1 lifetime skill call against 10 skills and hooks in every session ([e3af5aa](https://github.com/Santihs/claude/commit/e3af5aa913631856db40820c05dd0bd0cf9760e6))

## [0.4.0](https://github.com/Santihs/claude/compare/v0.3.1...v0.4.0) (2026-12-15)

### 🚀 Features

* model per phase in /card — plan on Opus, implement on Sonnet via opusplan; reviewer agent runs on Sonnet, Opus only for money/auth/data/migration risk ([43fac95](https://github.com/Santihs/claude/commit/43fac9521c75d8ebd14441e51fd15184dda32e8a))
* spend per session — SessionEnd hook token-meter logs list-price USD, per-model usage and first-call context to .claude/logs (auto .gitignore so metrics never reach git); report shows spend, fixed context and USD per card; tokens CLI prices per model, lists sessions with --by-session and skips synthetic messages; logic shared in hooks/_tokens.ts ([17359ba](https://github.com/Santihs/claude/commit/17359ba663d95b28e7a93f6855ce52940bdffd62))
* token meter and code profile — tools/tokens.ts sums transcript usage per model and per /card phase (dedupes by message id, includes subagents); code repos turn off claude-obsidian (repo + project template); A/B on quiron: harness ~15-20% more tokens from fixed context, opusplan keeps quality with ~1/3 of the Opus tokens ([573adc6](https://github.com/Santihs/claude/commit/573adc66edd4038d025ef735e9ae4d1147031be2))

### 🐛 Bug Fixes

* global test-gate steps aside when the repo has its own — backend_gastro registers .claude/hooks/test-gate.ts, both gates ran scripts/test-worktree.sh <n> in parallel with the same container name and one reported red ([#109](https://github.com/Santihs/claude/issues/109), [#115](https://github.com/Santihs/claude/issues/115)); the in-repo copy still gates ([d1d8e2e](https://github.com/Santihs/claude/commit/d1d8e2e9f4c050844b2b2bede822a91c9c460bbc))
* hooks flexible under parallel card sessions — guard-git maps Git Bash /c/ paths and says why a branch is unknown; test-gate uses scripts/test-worktree.sh, names the missing key, skipGateBranches, reuses a recent green run of the same tree; pbi-audit scopes runs by session; /card creates the card before taking its number; sync --project flags stale hook copies ([3170735](https://github.com/Santihs/claude/commit/3170735ef70179b7c9c379bdfbf3f0f85e11f6b3))
* install removes files dropped from the repo — unedited ones backed up and deleted, edited ones kept and still reported by sync; addresses PR [#2](https://github.com/Santihs/claude/issues/2) review ([78872ed](https://github.com/Santihs/claude/commit/78872ed2831298b01ed752d7f7eb1cd4862d338f))

### ♻️ Refactor

* card skill — Definition of Done instead of steps 3-6; keeps gate, plan stop (with its reason), phase logging, retro; --autonomous states budget and reports Blockers in the PR ([9cf7e98](https://github.com/Santihs/claude/commit/9cf7e986fe5294877e45a8f00a95bb3be0939a03))
* global rules — outcomes over how-to-think, drop forced delegation table; delegate when work needs its own context or runs in parallel, depth via /effort ([ee0f952](https://github.com/Santihs/claude/commit/ee0f952ddcdd05e0101bf44d5f2cc1206bfc5eed))

### 🔧 Chores

* remove implementer agent — duplicated /card; README and plugin.json updated ([60bd402](https://github.com/Santihs/claude/commit/60bd4029be9e3a2c16724ad1e9526a58bdbddd56))

### 📚 Docs

* decision — unhobble harness for Opus 5.x, eval results before/after ([882ccce](https://github.com/Santihs/claude/commit/882ccce7617aee4000129bb380ad0f6c621ed670))

## [0.3.1](https://github.com/Santihs/claude/compare/v0.3.0...v0.3.1) (2026-12-08)

### ⚙️ Infrastructure

* pin Bun 1.4.5 — packageManager bun@1.4.5 and engines.bun >=1.4.5 in package.json (latest release, same as local); ci.yml and evals.yml read it via setup-bun bun-version-file, so local, Linux and Windows CI run the same Bun ([af69265](https://github.com/Santihs/claude/commit/af6926503c8a9eaabcf847b212dddf08772c7750))

### 📚 Docs

* README badges — ci status, latest release, Bun 1.4.5, TypeScript 5.9, platforms Debian | Windows (shields.io, flat-square) ([0ac1d03](https://github.com/Santihs/claude/commit/0ac1d035f36808b40191f3c93e528b75369beeed))

## [0.3.0](https://github.com/Santihs/claude/compare/v0.1.0...v0.3.0) (2026-12-08)

### 🚀 Features

* eval cost policy — weekly night run only when skills, agents, rules or cases changed (eval-weekly.ts fingerprint), eval:case and eval:triggers at 1 run, CI evals manual only; card-plan-stop split into card-gate-stop and card-plan with inline code after the trace showed the case was unfair (now 3/3 PASS) ([dd23d15](https://github.com/Santihs/claude/commit/dd23d15073cfc13e0f9e2a60aedaa0c93650aba8))

### 🐛 Bug Fixes

* behavior evals measure the skill, not the prompt — removed the stop-for-approval hint (card-plan now with 1.00, without 0.33), runs per case in prompt.md (triggers 1, behavior 3) instead of a global --runs 3 that hit the $3 ceiling ([8ac9bcf](https://github.com/Santihs/claude/commit/8ac9bcf01b581949f4a416ce71726a9a6a3d56f9))
* guard-git reads protected branches from the repo the command runs in — a session in an opt-out repo (protectedBranches []) no longer lets cd/git -C into another repo commit on main; found by live test after the global install, 3 regression tests ([5b7d27f](https://github.com/Santihs/claude/commit/5b7d27f2fcbccb9c3071be1eb3fc3508a2d3bd06))
* guard-secrets ignores prose — quoted text with spaces and heredoc bodies are not paths, so commit messages and docs that mention credentials.json pass; quoted paths, sh -c, eval, command substitution and heredoc headers are still blocked; bare word credentials only counts as a path ([fb403df](https://github.com/Santihs/claude/commit/fb403dfebf82af6a92bc5597a1feedef028bb46c))
* harness.json accepts an empty protectedBranches list — personal repos that commit to main can opt out of branch protection; missing key or broken file still protects main/master/dev/develop ([405dd8b](https://github.com/Santihs/claude/commit/405dd8bd12c136a1c443e48b2e202c5f6b35df6e))
* LF line endings on every OS — .gitattributes `* text=auto eol=lf` so Windows CI checkout (autocrlf=true) no longer writes CRLF and fails prettier endOfLine lf on all 88 files; prettier on the generated Claude workflows ([c6e8af4](https://github.com/Santihs/claude/commit/c6e8af422df9adac1aa02c3dc204e81e913503c0))
* mid-word `~` is a literal path — staticPath rejected any `~`, so Windows 8.3 short paths (C:\Users\RUNNER~1\...) failed closed and 10 guard-git/test-gate tests blocked on windows-latest; only a word-initial `~` is an expansion now, `~user` still needs a shell; test with a RUNNER~1 worktree reproduces it on Linux ([410b26d](https://github.com/Santihs/claude/commit/410b26de9a3942e5c506380582b7b044deb3df49))
* test-gate tests pass on Windows — fake suites were POSIX sh (`;`, `exit 1`, `pwd >`) but shell:true runs cmd.exe there, so RED passed and ran-in held an MSYS path; suites are now bun one-liners that behave the same in sh and cmd, paths are compared by realpathSync.native (8.3 short vs long names), and the hook resolve()s git's `C:/x` toplevel to the OS form ([d0946f4](https://github.com/Santihs/claude/commit/d0946f414d55d933d3dd3297e2a97d8b80747e17))

### ⚙️ Infrastructure

* weekly evals run in CI, not locally — evals.yml Sunday 08:00 UTC (04:00 Bolivia), skipped when the skills/agents/rules/cases fingerprint is already in the cache, force input for manual runs, subscription OAuth token, results as artifact ([b17f941](https://github.com/Santihs/claude/commit/b17f941340f8ab4743519fcb298540100d2964da))

### 🔧 Chores

* commit directly on main — single-user repo, protectedBranches [] in .claude/harness.json; bun test PR gate kept ([6078144](https://github.com/Santihs/claude/commit/6078144fa471e3657d9af860136d4140a0628398))
* drop duplicate PR review workflow — claude-code-review.yml from /install-github-app ran alongside the existing claude-review.yml on the same PR events; keep ours (paths-ignore for docs, concurrency cancel) ([2953737](https://github.com/Santihs/claude/commit/295373798b7905622e3449b014b411d44972b694))
* GitHub Releases on — release-it github.release true now that the repo is on GitHub, so each `bun run release` creates the release, not only the tag ([93e7bf6](https://github.com/Santihs/claude/commit/93e7bf65869295569f733e8cce2ae9a746194284))
* harness on itself — .claude/harness.json (main protected, bun test gate), CLAUDE.md and REVIEW.md for this repo, card retro template ([194c6dc](https://github.com/Santihs/claude/commit/194c6dc6dbb2398f7c05c165075a415cefc6b09e))

### 📚 Docs

* README for v0.1.0 — requirements, install table, what you get, project setup, tools, evals, development and CI; package and plugin manifest at 0.1.0 ([171d043](https://github.com/Santihs/claude/commit/171d043fcb2150c562669b9760c0187b8e46a8f6))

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
