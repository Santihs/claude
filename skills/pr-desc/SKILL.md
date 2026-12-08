---
name: pr-desc
description: Write a PR title and description from the branch's commits and diff, in the repo's commit format and PR template. Use when the user says "/pr-desc", "give me a description for the PR", "read my last commits and write the PR".
---

# /pr-desc [base]

1. Commits `base..HEAD` and the diff stat. Read `.github/pull_request_template.md` if present.
2. Title in the repo's commit format (from `.release-it.js` / `CLAUDE.md`; personal repos
   `[@santihs]: <type>: <desc>`).
3. Body: what changed and why, tests added (names), how it was verified (commands actually run),
   anything unverified, linked issue (`Closes #n`), screenshots needed for UI.
4. Print it. Do not create or edit the PR unless asked.
