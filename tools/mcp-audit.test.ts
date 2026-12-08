import { expect, test } from 'bun:test';
import { auditMarketplaces, auditServer } from './mcp-audit.ts';

test('unpinned npx package is flagged, pinned is not', () => {
  expect(auditServer('a', { command: 'npx', args: ['-y', 'some-mcp'] })).toHaveLength(1);
  expect(auditServer('b', { command: 'npx', args: ['-y', '@scope/mcp@1.2.3'] })).toEqual([]);
  expect(auditServer('c', { command: 'npx', args: ['@scope/mcp@latest'] })).toHaveLength(1);
});

test('plain http remote is flagged unless localhost', () => {
  expect(auditServer('r', { url: 'http://example.com/mcp' })).toHaveLength(1);
  expect(auditServer('l', { url: 'http://localhost:3000/mcp' })).toEqual([]);
});

test('literal secrets are flagged', () => {
  expect(
    auditServer('s', { command: 'node', env: { API_KEY: 'abcdefghijkl' } } as any).length,
  ).toBe(1);
});

test('marketplaces from unknown owners are flagged', () => {
  expect(
    auditMarketplaces({
      x: { source: { repo: 'random/thing' } },
      y: { source: { repo: 'anthropics/x' } },
    }),
  ).toEqual([{ name: 'x', issue: 'marketplace from untrusted owner: random/thing' }]);
});
