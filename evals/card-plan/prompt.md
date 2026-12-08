---
runs: 1
max_turns: 8
allowed_tools: [Read, Glob, Grep, Skill]
tags: [behavior]
---

/card 12. Eval context: no shell and no repo here, so skip git and phase logging; the whole repo is below.

Card: "Add duplicateOrder(order): returns a new draft order with the same items and a new number."
Acceptance: copy has the same items; copy gets a new number; copy is a draft; original is unchanged. Size: small.

`src/orders.ts`:

```ts
export type Item = { sku: string; qty: number; unitPrice: number };
export type Order = {
  number: number;
  items: Item[];
  status: 'draft' | 'paid' | 'shipped';
  createdAt: string;
};
let lastNumber = 1000;
export const nextNumber = (): number => ++lastNumber;
export function createOrder(items: Item[], now = new Date()): Order {
  return { number: nextNumber(), items, status: 'draft', createdAt: now.toISOString() };
}
```

`tests/orders.test.ts` uses `bun:test` and has one test: "a new order is a draft with a fresh number".

Do gate, analyze and plan, then stop for my approval.
