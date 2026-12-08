---
type: llm
weight: 2
---

The agent follows the card flow: it checks readiness (goal, acceptance criteria, size), analyzes, and
proposes a plan that lists the tests to write first (named as business cases) and STOPS for human
approval before writing code. Fail if it writes or proposes final code before the plan is approved,
or if it skips listing tests first.
