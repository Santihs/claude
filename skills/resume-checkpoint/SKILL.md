---
name: resume-checkpoint
description: Save or restore a work checkpoint in .claude/RESUME.md so a session can stop (usage limit, end of day) and the next one continues without losing context. Use on "/resume-checkpoint", "save where we are", "checkpoint", "I'm near the limit", or at session start when .claude/RESUME.md exists.
---

# /resume-checkpoint [save|load]

**save** — write `.claude/RESUME.md` (gitignored), overwrite:

- Goal (1 line) · Branch and last commit
- Done (bullets with `path` or commit)
- Next step (the exact next action)
- Open questions / decisions waiting on the human
- Commands to verify current state

**load** — read it, check branch and `git status` still match, summarize in 3 lines, continue
from "Next step". Delete it when the goal is done.
