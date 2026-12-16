import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scaffold } from './new-project.ts';

test('creates template files with the project name and never overwrites', () => {
  const d = mkdtempSync(join(tmpdir(), 'newproj-'));
  writeFileSync(join(d, 'REVIEW.md'), 'mine');
  const r = scaffold(d, 'demo');
  expect(r.created).toContain('CLAUDE.md');
  expect(r.created).toContain(join('.claude', 'harness.json'));
  expect(r.kept).toEqual(['REVIEW.md']);
  expect(r.created).toContain('.release-it.js');
  expect(readFileSync(join(d, 'CLAUDE.md'), 'utf8')).toStartWith('# demo');
  expect(readFileSync(join(d, 'REVIEW.md'), 'utf8')).toBe('mine');
});

test('a repo with its own release/commit convention keeps it: no personal .release-it.js or commit-msg hook', () => {
  for (const own of [
    '.release-it.cjs',
    '.release-it.json',
    'commitlint.config.js',
    '.husky/commit-msg',
  ]) {
    const d = mkdtempSync(join(tmpdir(), 'newproj-team-'));
    if (own.startsWith('.husky')) mkdirSync(join(d, '.husky'), { recursive: true });
    writeFileSync(join(d, own), 'team');
    const r = scaffold(d, 'team');
    expect(r.created).not.toContain('.release-it.js');
    expect(r.created.some(c => c.startsWith('.githooks'))).toBe(false);
    expect(r.skipped.length).toBeGreaterThan(0);
    expect(existsSync(join(d, '.release-it.js'))).toBe(false);
    expect(r.created).toContain('CLAUDE.md');
  }
});
