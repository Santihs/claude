# {{NAME}} — threat model

Fill in the placeholders. Review it when auth, data or deployment changes.

## What we protect

- {{data or asset}}: {{what happens if it leaks, changes or is lost}}
- {{secrets: where they are stored and who rotates them}}

## Trust boundaries

Input is untrusted until checked at each of these:

- {{browser or client}} → {{API}}
- {{API}} → {{database or third-party service}}
- {{CI and dependencies}} → {{production}}

## Who can do what

| Actor            | Can     | Cannot  | Enforced by              |
| ---------------- | ------- | ------- | ------------------------ |
| {{anonymous}}    | {{...}} | {{...}} | {{middleware, DB rules}} |
| {{user}}         | {{...}} | {{...}} | {{...}}                  |
| {{admin, or CI}} | {{...}} | {{...}} | {{...}}                  |

## Out of scope

- {{threat we accept}}: {{why}}
