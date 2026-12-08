import { expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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
  expect(readFileSync(join(d, 'CLAUDE.md'), 'utf8')).toStartWith('# demo');
  expect(readFileSync(join(d, 'REVIEW.md'), 'utf8')).toBe('mine');
});
