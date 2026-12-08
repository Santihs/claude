# Review rules

Used by the `reviewer` agent and `/branch-review`. A human merges.

## Tests required

| Change touches                                | Required test                                                                                         |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `hooks/*.ts`                                  | process test (stdin JSON → exit 0/2), bypass attempts (`cd`, `-C`, prefixes) and prose that must pass |
| `install.ts`, `sync.ts`, `tools/_manifest.ts` | temp-dir test: idempotent, backups, private files untouched                                           |
| `tools/*.ts`                                  | unit test with a temp fixture                                                                         |
| `skills/`, `agents/`                          | `lint-skills` passes; trigger eval case for a new skill                                               |
| `global/CLAUDE.md`                            | context budget passes                                                                                 |

## Rules

- Works on Windows: no shell-only syntax in TS, no hardcoded home paths, paths via `node:path`.
- No runtime dependencies.
- Security hooks: a false negative (secret read, merge allowed) is a blocker; a false positive on normal text is major.
- No scope creep: unrelated refactors are a `minor` finding.
