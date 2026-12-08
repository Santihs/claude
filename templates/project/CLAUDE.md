# {{NAME}}

{{One paragraph: what this repo is, stack, who uses it.}}

## Commands

```sh
bun install
bun test
bun run lint && bun run typecheck
```

## Architecture

- {{entry points, layers, where business logic lives}}

## Rules

- {{project-specific rules; global rules live in ~/.claude/CLAUDE.md}}
- Protected branches and test command: `.claude/harness.json`.
- Review rules: `REVIEW.md`. Decisions: `DECISIONS.md`.

## Commit format

`[@santihs]: <type>: <description> — <details>` · types in `.release-it.js`.
