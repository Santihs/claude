// Tests for test-gate.ts — run: bun test hooks/
// The real test command  is replaced via TEST_GATE_CMD.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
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

// ---- 2026-12-13 parallel cards (docs/specs/2026-12-13-parallel-cards.md) ----

const setHarness = (main: string, cfg: object) =>
  writeFileSync(join(main, '.claude', 'harness.json'), JSON.stringify(cfg));

test('#1 worktree without worktreeTestCommand uses scripts/test-worktree.sh <n> when the repo has it', async () => {
  const { suiteCommand } = await import('./_dirs.ts');
  const { main, wt } = repoWithWorktree('test-gate-runner-');
  setHarness(main, { testCommand: 'php artisan test' });
  mkdirSync(join(wt, 'scripts'));
  writeFileSync(join(wt, 'scripts', 'test-worktree.sh'), 'echo ok\n');
  assert.equal(suiteCommand(wt), 'sh scripts/test-worktree.sh 67');
  assert.equal(suiteCommand(main), 'php artisan test', 'main checkout keeps testCommand');
});

test('#1 a suite command missing on this host blocks with a message naming worktreeTestCommand', () => {
  const { main, wt } = repoWithWorktree('test-gate-missing-');
  setHarness(main, { testCommand: 'no-such-runner-xyz artisan test' });
  const r = gate('gh pr create', wt, '');
  assert.equal(r.result, 'block');
  assert.match(r.stderr, /not found on this host/);
  assert.match(r.stderr, /worktreeTestCommand/);
});

test('#1 a recent green run on the same working tree is reused; a changed tree runs the suite', async () => {
  const { worktreeTree } = await import('./_dirs.ts');
  const { wt } = repoWithWorktree('test-gate-reuse-');
  const logs = join(dir, 'reuse-logs');
  mkdirSync(logs, { recursive: true });
  const tree = worktreeTree(wt);
  assert.ok(tree, 'fingerprint of the worktree');
  const ev = (ts: string, data: object) =>
    JSON.stringify({ ts, session_id: 'x', branch: 'infra/67-x', event: 'tests', data }) + '\n';
  writeFileSync(
    join(logs, `events-${new Date().toISOString().slice(0, 10)}.jsonl`),
    ev(new Date().toISOString(), { passed: 49, failed: 0, tree }),
  );
  const call = () =>
    spawnSync(process.execPath, [HOOK], {
      input: JSON.stringify({ cwd: wt, tool_input: { command: 'gh pr create' } }),
      env: { ...process.env, CLAUDE_PROJECT_DIR: wt, TEST_GATE_CMD: RED, CLAUDE_LOG_DIR: logs },
      encoding: 'utf8',
    });
  assert.equal(call().status, 0, 'reused green run');
  writeFileSync(join(wt, 'changed.txt'), 'x');
  assert.equal(call().status, 2, 'tree changed → suite runs → red blocks');
});

test('#1 an old green run is not reused', async () => {
  const { worktreeTree } = await import('./_dirs.ts');
  const { wt } = repoWithWorktree('test-gate-old-');
  const logs = join(dir, 'old-logs');
  mkdirSync(logs, { recursive: true });
  const old = new Date(Date.now() - 3 * 3600_000).toISOString();
  writeFileSync(
    join(logs, `events-${old.slice(0, 10)}.jsonl`),
    JSON.stringify({
      ts: old,
      event: 'tests',
      data: { passed: 3, failed: 0, tree: worktreeTree(wt) },
    }) + '\n',
  );
  const r = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ cwd: wt, tool_input: { command: 'gh pr create' } }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: wt, TEST_GATE_CMD: RED, CLAUDE_LOG_DIR: logs },
    encoding: 'utf8',
  });
  assert.equal(r.status, 2);
});

test('#2 branches in skipGateBranches skip the gate; others without a card number still block', () => {
  const { main, wt } = repoWithWorktree('test-gate-skip-', 'sync/main-into-dev-1213');
  setHarness(main, { ...HARNESS_CFG, skipGateBranches: ['sync/*', 'hotfix/*'] });
  assert.equal(gate('gh pr create', wt, '').result, 'allow', 'sync/* skipped');
  const other = repoWithWorktree('test-gate-noskip-', 'spike-x');
  const r = gate('gh pr create', other.wt, '');
  assert.equal(r.result, 'block');
  assert.match(r.stderr, /skipGateBranches/);
});

const HARNESS_CFG = {
  protectedBranches: ['main', 'dev'],
  testCommand: 'echo main-suite',
  worktreeTestCommand: 'sh scripts/test-worktree.sh {n}',
};

// ---- the repo has its own test-gate (backend_gastro): only one gate runs ----

const registerRepoGate = (root: string) => {
  mkdirSync(join(root, '.claude'), { recursive: true });
  writeFileSync(
    join(root, '.claude', 'settings.json'),
    JSON.stringify({
      hooks: {
        PreToolUse: [
          {
            matcher: 'Bash',
            hooks: [
              { type: 'command', command: 'node "$CLAUDE_PROJECT_DIR"/.claude/hooks/test-gate.ts' },
            ],
          },
        ],
      },
    }),
  );
};

test('a repo that registers its own test-gate: the global copy steps aside (no parallel suites)', () => {
  const { wt } = repoWithWorktree('test-gate-own-');
  registerRepoGate(wt);
  const r = gate('gh pr create', wt, RED);
  assert.equal(r.result, 'allow', r.stderr);
  const lines = readFileSync(
    join(dir, 'logs', `events-${new Date().toISOString().slice(0, 10)}.jsonl`),
    'utf8',
  )
    .trim()
    .split('\n')
    .map(l => JSON.parse(l));
  assert.equal(lines.filter(l => l.event === 'gate').at(-1).data.skipped, 'repo test-gate');
});

test('the in-repo copy of the gate still gates (a repo that copies this code keeps a gate)', () => {
  const { wt } = repoWithWorktree('test-gate-copy-');
  registerRepoGate(wt);
  const hooksDir = join(wt, '.claude', 'hooks');
  mkdirSync(hooksDir, { recursive: true });
  for (const f of ['test-gate.ts', '_config.ts', '_dirs.ts', '_events.ts', 'secret-keys.json'])
    writeFileSync(join(hooksDir, f), readFileSync(join(dirname(HOOK), f)));
  const r = spawnSync(process.execPath, [join(hooksDir, 'test-gate.ts')], {
    input: JSON.stringify({ cwd: wt, tool_input: { command: 'gh pr create' } }),
    env: {
      ...process.env,
      CLAUDE_PROJECT_DIR: wt,
      TEST_GATE_CMD: RED,
      CLAUDE_LOG_DIR: join(dir, 'logs'),
    },
    encoding: 'utf8',
  });
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /1 failed/);
});

test('--repo/-R naming another repo than the checkout blocks before running its suite', () => {
  const { wt } = repoWithWorktree('test-gate-repo-');
  spawnSync('git', ['-C', wt, 'remote', 'add', 'origin', 'https://github.com/team/frontend_x.git']);
  for (const cmd of [
    'gh pr create --repo team/backend_x --base dev',
    'gh pr create -R team/backend_x',
    'gh pr create --repo=team/backend_x',
  ]) {
    const r = gate(cmd, wt, GREEN);
    assert.equal(r.result, 'block', cmd);
    assert.match(r.stderr, /team\/backend_x/, cmd);
  }
  for (const cmd of ['gh pr create --repo team/frontend_x', 'gh pr create -R TEAM/Frontend_X'])
    assert.equal(gate(cmd, wt, GREEN).result, 'allow', cmd);
});
