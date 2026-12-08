# Evals

| Layer            | What                                                                                 | Where                         | When                               |
| ---------------- | ------------------------------------------------------------------------------------ | ----------------------------- | ---------------------------------- |
| L1 deterministic | hook unit tests, `lint-skills.ts`, `context-budget.ts`                               | `bun test`, CI                | every push                         |
| L2 triggers      | right skill fires for a prompt; no skill for unrelated prompts                       | `trigger-*` cases             | `bun run eval:triggers`, weekly CI |
| L3 behavior      | workflow rules hold (card stops at plan, no writes) — LLM judge + tool graders       | `card-gate-stop`, `card-plan` | `bun run eval`, weekly CI          |
| L4 production    | real-run metrics (`log-event`, `pbi-audit`) → every regression becomes a new L3 case | `docs/metrics/`               | per card retro                     |

Runner: official `claude plugin eval` (the repo is a plugin: `.claude-plugin/plugin.json`).
Default ablation runs each case with and without the plugin and reports Δ: proof the skill is what causes the behavior.
Case = `evals/<name>/prompt.md` (frontmatter: runs, max_turns, allowed_tools, tags) + `graders/*.md`
(types: regex, tool_used, tool_order, file_exists, llm, baseline).
First real run: `trigger-card` with 1.00 / without 0.00, Δ +1.00, $0.15.

## When to run (cost policy)

Paid evals run in CI with `CLAUDE_CODE_OAUTH_TOKEN` (your subscription: counts toward the weekly limit, not your active 5 h window) or `ANTHROPIC_API_KEY` (billed separately). `bun run eval:weekly` is the local fallback. A full suite run cost $2.60 (36 sessions).

| When                                            | What                                                      | Cost   |
| ----------------------------------------------- | --------------------------------------------------------- | ------ |
| Every commit                                    | L1 only: `bun test`, `lint:skills`, `context-budget` (CI) | free   |
| You changed one skill or agent                  | `bun run eval:case <case-name>` (1 run, no baseline)      | ~$0.10 |
| You changed a skill description                 | `bun run eval:triggers` (1 run each)                      | ~$0.40 |
| Weekly, Sunday 04:00, only if something changed | `bun run eval:weekly` (3 runs, with/without baseline)     | ~$2.50 |
| Before a release                                | `bun run eval`                                            | ~$2.50 |

Trigger cases are deterministic (15/15 identical), so 1 run is enough. Behavior cases vary between runs:
trust them only at 3 runs (the weekly run).

Lesson (2026-12-08): `card-plan-stop` failed 2/3 because the case was unfair (empty workspace, no shell:
the skill correctly stopped at the gate). Split into `card-gate-stop` (empty repo → must stop at gate) and
`card-plan` (code inline in the prompt → must plan with tests first and stop): 3/3 judge votes PASS.
Always read the trace (`--keep-temp`) before changing a skill because of an eval failure.

Lesson 2 (2026-12-08): behavior cases scored the same with and without the harness (Δ 0) because the prompt
said "stop for my approval": plain Claude obeyed the prompt, so the case measured the prompt, not the skill.
Rule: **a case prompt must not describe the behavior the skill is supposed to cause.** After removing the hint,
`card-plan`: with 1.00, without 0.33, Δ +0.67. Runs per case live in each `prompt.md` (triggers 1, behavior 3).
