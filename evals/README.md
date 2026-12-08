# Evals

| Layer            | What                                                                                 | Where             | When                               |
| ---------------- | ------------------------------------------------------------------------------------ | ----------------- | ---------------------------------- |
| L1 deterministic | hook unit tests, `lint-skills.ts`, `context-budget.ts`                               | `bun test`, CI    | every push                         |
| L2 triggers      | right skill fires for a prompt; no skill for unrelated prompts                       | `trigger-*` cases | `bun run eval:triggers`, weekly CI |
| L3 behavior      | workflow rules hold (card stops at plan, no writes) — LLM judge + tool graders       | `card-plan-stop`  | `bun run eval`, weekly CI          |
| L4 production    | real-run metrics (`log-event`, `pbi-audit`) → every regression becomes a new L3 case | `docs/metrics/`   | per card retro                     |

Runner: official `claude plugin eval` (the repo is a plugin: `.claude-plugin/plugin.json`).
Default ablation runs each case with and without the plugin and reports Δ: proof the skill is what causes the behavior.
Case = `evals/<name>/prompt.md` (frontmatter: runs, max_turns, allowed_tools, tags) + `graders/*.md`
(types: regex, tool_used, tool_order, file_exists, llm, baseline).
First real run: `trigger-card` with 1.00 / without 0.00, Δ +1.00, $0.15.
