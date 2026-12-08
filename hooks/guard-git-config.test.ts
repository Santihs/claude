// Protected branches follow the repo the command runs in, not the session's project.
import { expect, test } from 'bun:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const HOOK = join(import.meta.dir, 'guard-git.ts');

function repo(config: string | null): string {
  const d = realpathSync(mkdtempSync(join(tmpdir(), 'gg-cfg-')));
  execFileSync('git', ['init', '-q', '-b', 'main', d]);
  if (config !== null) {
    mkdirSync(join(d, '.claude'));
    writeFileSync(join(d, '.claude', 'harness.json'), config);
  }
  return d;
}

const run = (command: string, project: string) =>
  spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ cwd: project, tool_input: { command } }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: project },
    encoding: 'utf8',
  }).status === 2
    ? 'block'
    : 'allow';

test('repo with protectedBranches [] may commit on main', () => {
  const vault = repo('{"protectedBranches": []}');
  expect(run('git commit -m x', vault)).toBe('allow');
});

test('session in an opt-out repo still protects main of another repo it cd-s into', () => {
  const vault = repo('{"protectedBranches": []}');
  const other = repo(null);
  expect(run(`cd ${other} && git commit -m x`, vault)).toBe('block');
  expect(run(`git -C ${other} commit -m x`, vault)).toBe('block');
});

test('session in a protected repo may commit in an opt-out repo', () => {
  const vault = repo('{"protectedBranches": []}');
  const other = repo(null);
  expect(run(`cd ${vault} && git commit -m x`, other)).toBe('allow');
});
