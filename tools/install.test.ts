import { test, expect } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { install } from '../install.ts';
import { drift } from '../sync.ts';
import { claudeDirs, hash, mergeSettings } from './_manifest.ts';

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
  expect(s.outputStyle).toBe('Concise');
  expect(s.modelSettings['claude-sonnet-5-6'].autoCompactWindow).toBe(1000000);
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

// A file the repo no longer ships: install it by hand and record it in the ledger, as an earlier install would.
const staleSetup = (content = 'old agent') => {
  const dir = fresh();
  install(REPO, dir);
  const file = join(dir, 'agents', 'old.md');
  writeFileSync(file, content);
  const ledgerFile = join(dir, 'harness', 'manifest.json');
  const ledger = JSON.parse(readFileSync(ledgerFile, 'utf8'));
  ledger.files['agents/old.md'] = hash(file);
  writeFileSync(ledgerFile, JSON.stringify(ledger));
  return { dir, file };
};

test('removed from repo, unedited: install backs it up and deletes it; no drift after', () => {
  const { dir, file } = staleSetup();
  const actions = install(REPO, dir, { now: new Date('2026-02-01T00:00:00Z') });
  const act = actions.find(a => a.path === 'agents/old.md');
  expect(act?.kind).toBe('remove');
  expect(act?.backup).toContain('harness-2026-02-01');
  expect(existsSync(file)).toBe(false);
  expect(readFileSync(act!.backup!, 'utf8')).toBe('old agent');
  expect(drift(REPO, dir)).toEqual([]);
});

test('removed from repo but edited by hand: kept, and sync keeps reporting it', () => {
  const { dir, file } = staleSetup();
  writeFileSync(file, 'my edits');
  const actions = install(REPO, dir);
  expect(actions.find(a => a.path === 'agents/old.md')?.kind).toBe('kept-edited');
  expect(readFileSync(file, 'utf8')).toBe('my edits');
  expect(drift(REPO, dir)).toEqual([{ path: 'agents/old.md', state: 'removed-from-repo' }]);
});

test('dry run reports the removal and deletes nothing', () => {
  const { dir, file } = staleSetup();
  const actions = install(REPO, dir, { dryRun: true });
  expect(actions.find(a => a.path === 'agents/old.md')?.kind).toBe('remove');
  expect(existsSync(file)).toBe(true);
});

test('unreadable ledger: install still works and removes nothing', () => {
  const { dir, file } = staleSetup();
  writeFileSync(join(dir, 'harness', 'manifest.json'), '{not json');
  expect(() => install(REPO, dir)).not.toThrow();
  expect(existsSync(file)).toBe(true);
});

test('#6 sync --project reports hook copies in a project that differ from this repo', async () => {
  const { projectCopies } = await import('../sync.ts');
  const { copyFileSync } = await import('node:fs');
  const proj = fresh();
  mkdirSync(join(proj, '.claude', 'hooks'), { recursive: true });
  copyFileSync(join(REPO, 'hooks', 'guard-git.ts'), join(proj, '.claude', 'hooks', 'guard-git.ts'));
  writeFileSync(join(proj, '.claude', 'hooks', 'test-gate.ts'), '// old copy\n');
  writeFileSync(join(proj, '.claude', 'hooks', 'own-hook.ts'), '// project-only\n');
  expect(projectCopies(REPO, proj)).toEqual([
    { path: join('.claude', 'hooks', 'test-gate.ts'), state: 'project-copy-stale' },
  ]);
});

test('claudeDirs: CLAUDE_CONFIG_DIR wins; else ~/.claude plus every ~/.claude-* that already has the harness', () => {
  const home = fresh();
  for (const d of ['.claude-work', '.claude-empty'])
    mkdirSync(join(home, d, 'harness'), { recursive: true });
  writeFileSync(join(home, '.claude-work', 'harness', 'manifest.json'), '{}');
  expect(claudeDirs(home, undefined)).toEqual([join(home, '.claude'), join(home, '.claude-work')]);
  expect(claudeDirs(home, '/x/cfg')).toEqual(['/x/cfg']);
});

test('merging keeps hooks other tools added and drops stale harness ones', () => {
  const group = (command: string, matcher?: string) => ({
    ...(matcher ? { matcher } : {}),
    hooks: [{ type: 'command', command }],
  });
  const harness = { hooks: { PreToolUse: [group('bun "/c/harness/hooks/guard-git.ts"', 'Bash')] } };
  const current = {
    hooks: {
      PreToolUse: [group('bun "/c/harness/hooks/old.ts"', 'Bash'), group('orca-hook', '*')],
      Stop: [group('orca-hook')],
      SessionEnd: [group('bun "/c/harness/hooks/gone.ts"')],
    },
  };
  const merged = mergeSettings(current, harness);
  expect(merged.hooks).toEqual({
    PreToolUse: [...harness.hooks.PreToolUse, group('orca-hook', '*')],
    Stop: [group('orca-hook')],
  });
  expect(mergeSettings(merged, harness)).toEqual(merged);
});
