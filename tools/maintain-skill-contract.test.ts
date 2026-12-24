import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Contract of the /maintain skill text: it runs unattended from a routine, so its limits must be written down.
const skill = readFileSync(
  join(import.meta.dir, '..', 'skills', 'maintain', 'SKILL.md'),
  'utf8',
).replace(/\r\n/g, '\n');

const section = (heading: string): string => {
  const start = skill.indexOf(`\n## ${heading}`);
  expect(start).toBeGreaterThan(-1);
  const end = skill.indexOf('\n## ', start + 1);
  return skill.slice(start, end === -1 ? undefined : end);
};

test('the description says when to use it and the file stays short', () => {
  const description = skill.match(/^description: (.*)$/m)?.[1] ?? '';
  expect(description).toContain('"/maintain"');
  expect(description).toContain('"weekly maintenance"');
  expect(skill.trimEnd().split('\n').length).toBeLessThan(60);
});

test('only four kinds of work, each with proof', () => {
  const pick = section('Pick');
  expect(pick).toMatch(/flaky tests[^\n]*CI history[^\n]*never guess/i);
  expect(pick).toMatch(/stale docs/i);
  expect(pick).toMatch(/dead code[^\n]*proven unused/i);
  expect(pick).toMatch(/CI speed-ups[^\n]*no new dependency/i);
});

test('project rules win, the root cause is fixed, the scope is small and CI runs locally', () => {
  expect(skill).toMatch(/`CLAUDE\.md`[^.]*wins?\b/i);
  const work = section('Work');
  expect(work).toMatch(/root cause/i);
  expect(work).toMatch(/small scope/i);
  expect(work).toContain('`.github/workflows/');
  expect(work).toMatch(/new branch/i);
});

test('one PR with changes, evidence and skips; no change means no PR', () => {
  const deliver = section('Deliver');
  expect(deliver).toMatch(/one PR/i);
  expect(deliver).toMatch(/what changed[^.]*evidence[^.]*skipped/i);
  expect(deliver).toMatch(/nothing worth changing[^.]*no PR/i);
});

test('never merges or pushes to protected branches', () => {
  expect(section('Limits')).toMatch(/never merge/i);
  expect(section('Limits')).toMatch(/never[^.]*push[^.]*protected branch/i);
});

test('unattended runs do not ask, do not read secrets and add no dependency', () => {
  const limits = section('Limits');
  expect(limits).toMatch(/unattended[^.]*never ask/i);
  expect(limits).toMatch(/blockers[^.]*report/i);
  expect(limits).toMatch(/never read[^.]*`\.env\*?`[^.]*credentials/i);
  expect(limits).toMatch(/add no dependency/i);
});
