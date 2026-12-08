---
name: verify-notes
description: Check technical claims in notes or docs against official documentation and the code before they are trusted, and mark each claim verified, wrong or unverified. Use on "/verify-notes <file>", "check these notes", "is this correct", or before committing study notes or docs.
---

# /verify-notes <file>

1. Extract each factual claim (APIs, flags, versions, behavior, numbers).
2. For each: find an authoritative source (official docs, spec, source code, `--help` output). Cite it.
3. Mark ✅ verified · ❌ wrong (give the correct statement) · ❓ no source found.
4. Fix ❌ in the file only when asked; otherwise list them. Never "fix" from memory.
