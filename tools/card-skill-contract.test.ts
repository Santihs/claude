import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Contract of the /card skill text: code is read by a Sonnet subagent, the plan stays on Opus.
const skill = readFileSync(
  join(import.meta.dir, '..', 'skills', 'card', 'SKILL.md'),
  'utf8',
).replace(/\r\n/g, '\n');

const section = (heading: string): string => {
  const start = skill.indexOf(`\n## ${heading}`);
  expect(start).toBeGreaterThan(-1);
  const end = skill.indexOf('\n## ', start + 1);
  return skill.slice(start, end === -1 ? undefined : end);
};

test('analyze explores with a sonnet subagent before plan mode and asks for file:line', () => {
  const analyze = section('Analyze');
  expect(analyze).toContain('`Explore` subagent with `model: sonnet`');
  expect(analyze).toContain('before `EnterPlanMode`');
  expect(analyze).toContain('`file:line`');
});

test('the session re-reads what it will touch, or reads the named files itself', () => {
  expect(section('Analyze')).toMatch(/re-read[^.]*will change or quote/i);
  expect(section('Analyze')).toContain('read those files yourself');
});

test('plan mode does not explore again and approval stays native', () => {
  const plan = section('Plan');
  expect(plan).toContain('do not explore again');
  expect(plan).toContain('ExitPlanMode');
});

test('done on a runnable app requires /verify, in the skill and the global rules', () => {
  const global = readFileSync(join(import.meta.dir, '..', 'global', 'CLAUDE.md'), 'utf8');
  const done = section('Done when');
  expect(done).toMatch(/runnable app[^.]*`\/verify`[^.]*result[^.]*reported/i);
  expect(done).toMatch(/cannot run[^.]*not verified/i);
  expect(done).toContain('`/run-skill-generator` once');
  expect(done).toMatch(/cannot invoke[^.]*ask the user/i);
  expect(global).toMatch(/cannot invoke[^\n]*ask the user/i);
  expect(global).toMatch(/runnable app[^\n]*`\/verify`[^\n]*before[^\n]*"done"[^\n]*not verified/i);
});
