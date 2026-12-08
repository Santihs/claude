import { test, expect } from 'bun:test';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { install } from '../install.ts';
import { drift } from '../sync.ts';
import { mergeSettings } from './_manifest.ts';

const REPO = resolve(import.meta.dir, '..');
const fresh = () => mkdtempSync(join(tmpdir(), 'harness-install-'));

test('install twice: second run changes nothing', () => {
  const dir = fresh();
  const first = install(REPO, dir);
  expect(first.some(a => a.kind === 'copy')).toBe(true);
  expect(install(REPO, dir).every(a => a.kind === 'skip')).toBe(true);
  expect(existsSync(join(dir, 'harness', 'hooks', 'guard-git.ts'))).toBe(true);
  expect(existsSync(join(dir, 'harness', 'hooks', 'guard-git.test.ts'))).toBe(false);
});

test('settings: harness keys merged, user keys kept, {{CLAUDE_DIR}} expanded, original backed up', () => {
  const dir = fresh();
  writeFileSync(
    join(dir, 'settings.json'),
    JSON.stringify({ model: 'opus', enabledPlugins: { 'mine@x': true } }),
  );
  const actions = install(REPO, dir, { now: new Date('2026-01-01T00:00:00Z') });
  const s = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'));
  expect(s.model).toBe('opus');
  expect(s.enabledPlugins['mine@x']).toBe(true);
  expect(JSON.stringify(s.hooks)).not.toContain('{{CLAUDE_DIR}}');
  expect(actions.find(a => a.path === 'settings.json')?.backup).toContain('harness-2026-01-01');
});

test('never touches credentials or files outside the manifest', () => {
  const dir = fresh();
  writeFileSync(join(dir, '.credentials.json'), 'secret');
  install(REPO, dir);
  expect(readFileSync(join(dir, '.credentials.json'), 'utf8')).toBe('secret');
});

test('dry run writes nothing', () => {
  const dir = fresh();
  install(REPO, dir, { dryRun: true });
  expect(existsSync(join(dir, 'harness'))).toBe(false);
});

test('drift: none after install, installed-edited after a local edit', () => {
  const dir = fresh();
  install(REPO, dir);
  expect(drift(REPO, dir)).toEqual([]);
  writeFileSync(join(dir, 'harness', 'hooks', 'guard-git.ts'), '// edited');
  expect(drift(REPO, dir)).toEqual([
    { path: 'harness/hooks/guard-git.ts', state: 'installed-edited' },
  ]);
});

test('mergeSettings unions permission arrays without duplicates', () => {
  const m = mergeSettings(
    { permissions: { deny: ['A'] } },
    { permissions: { deny: ['A', 'B'] } },
  ) as any;
  expect(m.permissions.deny).toEqual(['A', 'B']);
});
