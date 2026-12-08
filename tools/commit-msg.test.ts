import { test, expect } from 'bun:test';
import { checkMessage } from './commit-msg.ts';

test('accepts the DeUna format', () => {
  expect(checkMessage('[@santihs]: feat: card skill — gate, plan, test first\n\nbody')).toBeNull();
  expect(checkMessage('[@santihs]: chore: release v0.1.0')).toBeNull();
});
test('rejects missing author, unknown type or empty description', () => {
  for (const m of ['feat: x', '[@santihs]: Added x', '[@santihs]: feature: x', '[@santihs]: fix: '])
    expect(checkMessage(m)).not.toBeNull();
});
test('leaves merges and reverts to git', () => {
  expect(checkMessage('Merge pull request #1 from x')).toBeNull();
});
