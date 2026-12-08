// PreToolUse hook (Bash): no PR without green tests. Rule: no PR with red tests.
// On `gh pr create` it runs the suite; any failure blocks the command (exit 2, stderr shown to Claude).
// The suite runs where `gh pr create` runs (#67): hook input cwd → `cd <dir>` segments (same resolver as guard-git).
// Test command: .claude/harness.json (testCommand / worktreeTestCommand). None configured → gate off.
// TEST_GATE_CMD overrides the command only (used by tests); it still runs in the resolved directory.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { gitOut, suiteCommand, walkSegments } from './_dirs.ts';
import { logEvent, parseTestSummary, projectDir, readStdin } from './_events.ts';
// Must stay well below the hook timeout in settings.json (600 s): if the harness kills the hook, the
// command runs anyway. A suite that times out here blocks the PR instead.
const SUITE_TIMEOUT_MS = 540_000;

// `gh pr create` after optional `VAR=x …` assignments and `env [options] [VAR=x …]` (env -C <dir> included)
const isPrCreate = (command: string): boolean =>
  command
    .split(/&&|\|\||;|\||\n/)
    .some(s =>
      /^\s*(env(\s+(-C|--chdir|-u|--unset)\s+\S+|\s+-\S+)*\s+)?(\w+=\S*\s+)*gh\s+pr\s+create\b/.test(
        s,
      ),
    );

readStdin(raw => {
  let command = '';
  let sid = '';
  let cwd = '';
  try {
    const p = JSON.parse(raw) as {
      session_id?: string;
      cwd?: string;
      tool_input?: { command?: string };
    };
    command = p.tool_input?.command ?? '';
    sid = p.session_id ?? '';
    cwd = p.cwd ?? '';
  } catch {
    process.exit(0);
  }
  if (!isPrCreate(command)) process.exit(0);

  // directory of the first `gh pr create` segment; undefined = not found, null = unknowable
  // pushd, `bash -c "cd …"`, `env -C` change directory in ways the walker cannot follow: unknowable
  let prDir: string | null | undefined;
  let lost = false;
  walkSegments(command, cwd || projectDir(), (tokens, segment, dir) => {
    if (prDir !== undefined) return;
    if (
      /^(pushd|popd)$/.test(tokens[0] ?? '') ||
      (/^(ba|z|da)?sh$/.test(tokens[0] ?? '') && tokens.includes('-c')) ||
      (tokens[0] === 'env' && tokens.some(t => /^(-C|--chdir)/.test(t)))
    )
      lost = true;
    if (/\bgh\s+pr\s+create\b/.test(segment)) prDir = lost ? null : dir;
  });
  const block = (why: string): never => {
    logEvent('gate', { ok: false, reason: why }, sid);
    process.stderr.write(`Blocked by .claude/hooks/test-gate.ts: ${why}\n`);
    process.exit(2);
  };
  if (prDir === null)
    block(
      'cannot tell which checkout to test (`cd $X`, `cd -`?): use a literal path, e.g. `cd /path/to/worktree && gh pr create …`.',
    );
  const base = prDir ?? (cwd || projectDir());
  if (!existsSync(base))
    block(`${base} does not exist: cannot tell which checkout \`gh pr create\` runs in.`);
  // git prints `C:/x` on Windows; resolve() gives the OS form used in logs and messages.
  const dir = resolve(gitOut(base, ['rev-parse', '--show-toplevel']) ?? base);
  const branch = gitOut(dir, ['symbolic-ref', '--quiet', '--short', 'HEAD']) ?? '';
  const configured = suiteCommand(dir);
  if (configured === null)
    block(
      `the worktree at ${dir} is not on a <type>/<n>-<slug> branch: worktreeTestCommand needs a card number.`,
    );
  const suite = process.env.TEST_GATE_CMD || configured;
  if (!suite) {
    logEvent('gate', { ok: true, skipped: 'no testCommand in .claude/harness.json' }, sid);
    process.exit(0);
  }

  const r = spawnSync(suite, {
    shell: true,
    cwd: dir,
    encoding: 'utf8',
    timeout: Number(process.env.TEST_GATE_TIMEOUT_MS ?? SUITE_TIMEOUT_MS),
  });
  const output = `${r.stdout ?? ''}\n${r.stderr ?? ''}`;
  const timedOut =
    (r.error?.name === 'Error' && /ETIMEDOUT/.test(String(r.error))) || r.signal === 'SIGTERM';
  const passed = r.status === 0 && !timedOut;
  logEvent('gate', { ok: passed, dir, branch, ...(parseTestSummary(output) ?? {}) }, sid);

  if (!passed) {
    const tail = output.trim().split('\n').slice(-30).join('\n');
    const why = timedOut ? 'the test suite timed out' : 'tests are not green';
    process.stderr.write(
      `Blocked by .claude/hooks/test-gate.ts: ${why}, fix it before opening the PR.\n${tail}\n`,
    );
    process.exit(2);
  }
  process.exit(0);
});
