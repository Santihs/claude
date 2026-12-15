import { expect, test } from 'bun:test';
import { emptyUsage, firstContext, totalUsd, usd } from './_tokens.ts';

const u = (o: Partial<ReturnType<typeof emptyUsage>>) => ({ ...emptyUsage(), calls: 1, ...o });

test('prices Opus 5.5 at list rates, 1h cache writes at 2x input', () => {
  // 1M each: input 4 + write5m 5 + write1h 8 + read 0.2 + output 20
  const v = usd(
    'claude-opus-5-5',
    u({ input: 1e6, cacheWrite: 2e6, cacheWrite1h: 1e6, cacheRead: 1e6, output: 1e6 }),
  );
  expect(v).toBeCloseTo(37.2, 6);
});

test('sonnet and haiku priced, unknown model reported not guessed', () => {
  expect(usd('claude-sonnet-5-5', u({ output: 1e6 }))).toBeCloseTo(10, 6);
  expect(usd('claude-haiku-5-5', u({ output: 1e6 }))).toBeCloseTo(0.5, 6);
  expect(usd('claude-mystery-9', u({ output: 1e6 }))).toBeNull();
  const t = totalUsd({ 'claude-sonnet-5-5': u({ output: 1e6 }), x: u({ output: 5 }) });
  expect(t.usd).toBeCloseTo(10, 6);
  expect(t.unpriced).toEqual(['x']);
});

test('first context is input + cache of the first call', () => {
  const calls = [
    { id: 'a', ts: 1, model: 'm', usage: u({ input: 2, cacheWrite: 30, cacheRead: 10 }) },
  ];
  expect(firstContext(calls)).toBe(42);
  expect(firstContext([])).toBe(0);
});
