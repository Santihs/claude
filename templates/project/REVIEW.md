# Review rules

Used by the `reviewer` agent and `/branch-review`. A human merges; this is the gate before that.

## Tests required

| Change touches      | Required test                                                |
| ------------------- | ------------------------------------------------------------ |
| {{pure logic}}      | unit test                                                    |
| {{API / DB}}        | integration test: success, validation error, not found, auth |
| UI text/layout only | none; list the manual check                                  |

## Rules

- {{code and style rules not enforced by linters}}
- No scope creep: unrelated refactors are a `minor` finding.
