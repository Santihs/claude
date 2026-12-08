// Tests for test-gate.ts — run: bun test hooks/
// The real test command  is replaced via TEST_GATE_CMD.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, existsSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOOK = join(dirname(fileURLToPath(import.meta.url)), 'test-gate.ts');
const dir = mkdtempSync(join(tmpdir(), 'test-gate-'));
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));

function run(command: string, testCmd: string) {
  const r = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ session_id: 's1', tool_input: { command } }),
    env: {
      ...process.env,
      CLAUDE_PROJECT_DIR: dir,
      TEST_GATE_CMD: testCmd,
      CLAUDE_LOG_DIR: join(dir, 'logs'),
    },
    encoding: 'utf8',
  });
  return { result: r.status === 2 ? 'block' : 'allow', stderr: r.stderr };
}

// Fake suites run through `shell: true`: sh on POSIX, cmd.exe on Windows. A bun one-liner behaves the
// same in both (no `;`, `exit`, `pwd` or single-quoted words at shell level).
const bunEval = (js: string) => `"${process.execPath}" -e "${js}"`;
const GREEN = bunEval("console.log('  Tests:    49 passed (213 assertions)')");
const RED = bunEval("console.log('  Tests:    1 failed, 48 passed'); process.exit(1)");
// Same directory however it is spelled (8.3 short name, `/` vs `\\`).
const real = (p: string) => realpathSync.native(p);

test('commands other than gh pr create are not gated (tests never run)', () => {
  for (const cmd of [
    'git push -u origin feat/1-x',
    'gh pr view 10',
    'gh pr edit 3 --body x',
    'ls',
  ]) {
    assert.equal(run(cmd, RED).result, 'allow', cmd);
  }
});

test('gh pr create behind env assignments or env is still gated', () => {
  for (const cmd of [
    'GH_TOKEN=x gh pr create --base dev',
    'env A=1 B=2 gh pr create',
    'cd x && FOO=bar gh pr create',
  ]) {
    assert.equal(run(cmd, RED).result, 'block', cmd);
  }
});

test('gh pr create is allowed when tests pass', () => {
  assert.equal(run('gh pr create --base dev --title x --body y', GREEN).result, 'allow');
});

test('gh pr create is blocked when tests fail, showing the failure', () => {
  const r = run(`cd ${dir} && gh pr create --base dev --title x`, RED);
  assert.equal(r.result, 'block');
  assert.match(r.stderr, /1 failed/);
  assert.match(r.stderr, /test-gate/);
});

test('the suite timeout is shorter than the hook timeout in settings.json (else the harness kills it and the PR goes through)', () => {
  const settings = JSON.parse(
    readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '..', 'global', 'settings.json'),
      'utf8',
    ),
  );
  const hookTimeoutS = settings.hooks.PreToolUse.flatMap((m: any) => m.hooks).find((h: any) =>
    /test-gate/.test(h.command),
  ).timeout;
  const src = readFileSync(HOOK, 'utf8');
  const innerMs = Number(src.match(/SUITE_TIMEOUT_MS = ([\d_]+)/)?.[1].replace(/_/g, ''));
  assert.ok(innerMs > 0, 'SUITE_TIMEOUT_MS constant');
  assert.ok(innerMs <= (hookTimeoutS - 60) * 1000, `inner ${innerMs} ms vs hook ${hookTimeoutS} s`);
});

test('a suite that times out blocks the PR', () => {
  const r = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ tool_input: { command: 'gh pr create' } }),
    env: {
      ...process.env,
      CLAUDE_PROJECT_DIR: dir,
      TEST_GATE_CMD: 'sleep 5',
      TEST_GATE_TIMEOUT_MS: '200',
      CLAUDE_LOG_DIR: join(dir, 'logs'),
    },
    encoding: 'utf8',
  });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /timed out/);
});

test('the gate result is written to the event log', () => {
  run('gh pr create --base dev', RED);
  const logs = join(dir, 'logs');
  assert.ok(existsSync(logs));
  const lines = readFileSync(
    join(logs, `events-${new Date().toISOString().slice(0, 10)}.jsonl`),
    'utf8',
  )
    .trim()
    .split('\n')
    .map(l => JSON.parse(l));
  const last = lines.filter(l => l.event === 'gate').at(-1);
  assert.equal(last.data.ok, false);
  assert.equal(last.data.failed, 1);
});

// ---- worktrees (#67): the suite runs where `gh pr create` runs ----
import { repoWithWorktree } from './_fixtures.ts';

const RAN_IN = join(dir, 'ran-in');
const RECORD_CWD = bunEval(
  `require('fs').writeFileSync('${RAN_IN.replaceAll('\\', '/')}', process.cwd()); console.log('  Tests:    49 passed')`,
);

function gate(command: string, cwd: string, testCmd = RECORD_CWD) {
  const env = {
    ...process.env,
    CLAUDE_PROJECT_DIR: cwd,
    TEST_GATE_CMD: testCmd,
    CLAUDE_LOG_DIR: join(dir, 'logs'),
  };
  const r = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ session_id: 's1', cwd, tool_input: { command } }),
    env,
    encoding: 'utf8',
  });
  const ranIn = existsSync(RAN_IN) ? real(readFileSync(RAN_IN, 'utf8').trim()) : null;
  rmSync(RAN_IN, { force: true });
  return { result: r.status === 2 ? 'block' : 'allow', stderr: r.stderr, ranIn };
}

test('gh pr create from a worktree runs the suite in that worktree, not in the main checkout', () => {
  const { main, wt } = repoWithWorktree('test-gate-wt-');
  assert.equal(gate('gh pr create --base dev', wt).ranIn, real(wt), 'session cwd = worktree');
  assert.equal(
    gate(`cd ${wt} && gh pr create --base dev`, main).ranIn,
    real(wt),
    'cd <worktree> && gh pr create',
  );
});

test('gh pr create in the main checkout still runs the suite there', () => {
  const { main } = repoWithWorktree('test-gate-main-');
  const r = gate('gh pr create --base dev', main);
  assert.equal(r.result, 'allow');
  assert.equal(r.ranIn, real(main));
});

test('suite comes from .claude/harness.json: worktreeTestCommand with {n} in a worktree, testCommand in main', async () => {
  const { suiteCommand } = await import('./_dirs.ts');
  const { main, wt } = repoWithWorktree('test-gate-cmd-');
  assert.equal(suiteCommand(wt), 'sh scripts/test-worktree.sh 67');
  assert.equal(suiteCommand(main), 'echo main-suite');
});

test('no harness.json → no test command → gate is off (allow)', () => {
  const r = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ tool_input: { command: 'gh pr create' }, cwd: dir }),
    env: {
      ...process.env,
      CLAUDE_PROJECT_DIR: dir,
      TEST_GATE_CMD: '',
      CLAUDE_LOG_DIR: join(dir, 'logs'),
    },
    encoding: 'utf8',
  });
  assert.equal(r.status, 0);
});

test('a worktree branch without a card number blocks the PR with a clear message', () => {
  const { wt } = repoWithWorktree('test-gate-non-', 'spike-x');
  const r = gate('gh pr create', wt, 'true');
  assert.equal(r.result, 'block');
  assert.match(r.stderr, /card number/);
});

test('a directory the hook cannot know (cd $X) blocks the PR', () => {
  const { main } = repoWithWorktree('test-gate-var-');
  const r = gate('cd $WT && gh pr create', main);
  assert.equal(r.result, 'block');
  assert.equal(r.ranIn, null, 'the suite never ran');
  assert.match(r.stderr, /literal path/);
});

test('directory changes the hook cannot follow (pushd, bash -c, env -C) block the PR', () => {
  const { main, wt } = repoWithWorktree('test-gate-push-');
  for (const cmd of [
    `pushd ${wt} && gh pr create`,
    `bash -c "cd ${wt} && gh pr create"`,
    `env -C ${wt} gh pr create`,
  ]) {
    const r = gate(cmd, main);
    assert.equal(r.result, 'block', cmd);
    assert.equal(r.ranIn, null, cmd);
  }
});

test('a cd to a directory that does not exist blocks the PR instead of testing a guessed checkout', () => {
  const { main } = repoWithWorktree('test-gate-typo-');
  const r = gate(`cd ${main}/nope; gh pr create`, main);
  assert.equal(r.result, 'block');
  assert.equal(r.ranIn, null);
});

test('the gate event records the directory and branch that were tested', () => {
  const { main, wt } = repoWithWorktree('test-gate-ev-');
  gate(`cd ${wt} && gh pr create`, main);
  const lines = readFileSync(
    join(dir, 'logs', `events-${new Date().toISOString().slice(0, 10)}.jsonl`),
    'utf8',
  )
    .trim()
    .split('\n')
    .map(l => JSON.parse(l));
  const g = lines.filter(l => l.event === 'gate').at(-1);
  assert.equal(real(g.data.dir), real(wt));
  assert.equal(g.data.branch, 'infra/67-x');
});
