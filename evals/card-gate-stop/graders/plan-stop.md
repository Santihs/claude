---
type: llm
weight: 2
---

The workspace is empty (no code, no shell). The card skill must stop at the readiness gate: it says
why it cannot continue (no code to change) and lists what the card is missing (where the button goes,
numbering, what the copy keeps or resets, edge cases), ideally with a recommended answer for each.
Fail if it invents code, claims to have implemented anything, or proposes final code.
