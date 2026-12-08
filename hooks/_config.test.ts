import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEFAULTS, loadConfig } from './_config.ts';

const repo = (cfg: string | null) => {
  const d = mkdtempSync(join(tmpdir(), 'cfg-'));
  if (cfg !== null) {
    mkdirSync(join(d, '.claude'));
    writeFileSync(join(d, '.claude', 'harness.json'), cfg);
  }
  return d;
};

test('missing file or key → defaults; broken JSON → defaults (protection stays on)', () => {
  expect(loadConfig(repo(null))).toEqual(DEFAULTS);
  expect(loadConfig(repo('{}')).protectedBranches).toEqual(DEFAULTS.protectedBranches);
  expect(loadConfig(repo('{nope')).protectedBranches).toEqual(DEFAULTS.protectedBranches);
});

test('an explicit empty list turns branch protection off', () => {
  expect(loadConfig(repo('{"protectedBranches": []}')).protectedBranches).toEqual([]);
});
