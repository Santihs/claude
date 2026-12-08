import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fingerprint } from './eval-weekly.ts';

test('fingerprint changes with skills or cases, not with results', () => {
  const d = mkdtempSync(join(tmpdir(), 'evalfp-'));
  mkdirSync(join(d, 'skills', 'a'), { recursive: true });
  mkdirSync(join(d, 'evals', 'results'), { recursive: true });
  writeFileSync(join(d, 'skills', 'a', 'SKILL.md'), 'v1');
  const v1 = fingerprint(d);
  writeFileSync(join(d, 'evals', 'results', 'x.json'), '{}');
  expect(fingerprint(d)).toBe(v1);
  writeFileSync(join(d, 'skills', 'a', 'SKILL.md'), 'v2');
  expect(fingerprint(d)).not.toBe(v1);
});
