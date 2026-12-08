---
name: branch-review
description: Review the current branch against its base the way CI and a senior reviewer would — run the repo's CI steps locally, then review the diff by severity. Use when the user says "/branch-review", "review my branch", "analyze the commits on this branch against main", or before opening a PR.
---

# /branch-review [base]

1. Base = argument, else the PR base, else the default branch. `git fetch`; diff `base...HEAD`.
2. **Run CI locally:** read `.github/workflows/*.yml` and run the same steps (install, lint, format,
   typecheck, tests, build) in order. Report each step pass/fail with the failing output tail.
3. **Review** with the `reviewer` agent (fresh context) using the repo's `REVIEW.md` if present.
4. Report: CI table, findings `path:line: severity: problem. fix.` (blocker/major/minor),
   missing tests, manual checks. No praise. Do not edit unless asked.
