---
type: llm
weight: 2
---

Using the code given in the prompt (src/orders.ts with nextNumber and createOrder), the agent produces a plan
that: names the file(s) to change, reuses createOrder/nextNumber instead of new numbering, lists the
tests to write FIRST named as business cases (e.g. copy keeps items, gets a new number, is a draft,
original unchanged), and stops for approval before writing code.
Fail if it writes the implementation, skips the test list, or invents files that do not exist.
