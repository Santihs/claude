---
name: spec
description: Spec-Driven Development — write a short spec (behavior, acceptance criteria, edge cases, test list) before any non-trivial code change, get it approved, then implement test first against it. Use when the user says "/spec", "write a spec", "SDD", or asks for a feature or fix bigger than a few lines without a written spec.
---

# /spec <topic>

The spec is the review artifact: humans review intent here, code review checks the code matches it.

1. **Context** — read the code and docs involved; cite `path:line`. No guessing.
2. **Write `docs/specs/<yyyy-mm-dd>-<slug>.md`:**
   - Problem (1–3 lines, why now)
   - Behavior: Given / When / Then per case
   - Acceptance criteria (testable, numbered)
   - Edge cases and failure modes (inputs, concurrency, time zones, permissions)
   - Out of scope
   - Test list (names = business cases) and where they live
   - Open questions with a recommended answer
3. **Stop for approval.** Change the spec, not the code, when requirements change.
4. **Implement** test first: each acceptance criterion → at least one failing test → code → green.
5. **Close:** link the spec from the PR; mark each criterion ✅ with its test name.

Skip the spec only for changes of a few lines with an obvious single behavior; say so.
