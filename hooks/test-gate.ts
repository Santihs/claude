// PreToolUse hook (Bash): no PR without green tests. Rule: no PR with red tests.
// On `gh pr create` it runs the suite; any failure blocks the command (exit 2, stderr shown to Claude).
// The suite runs where `gh pr create` runs (#67): hook input cwd → `cd <dir>` segments (same resolver as guard-git).
// Test command: .claude/harness.json (testCommand / worktreeTestCommand). None configured → gate off.
// TEST_GATE_CMD overrides the command only (used by tests); it still runs in the resolved directory.
// Skipped for branches in skipGateBranches; a green `tests` event on the same working tree (log-event.ts) that is
// at most greenRunMaxAgeMinutes old is reused instead of re-running the suite.
// A repo whose .claude/settings.json registers its own test-gate.ts is gated by that copy only.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, matchesBranch } from './_config.ts';
import { gitOut, mainCheckout, suiteCommand, walkSegments, worktreeTree } from './_dirs.ts';
import { logEvent, logFiles, parseTestSummary, projectDir, readStdin } from './_events.ts';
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
  // A repo that registers its own test-gate copy is gated by it. Hooks run in parallel, so a second suite on
  // the same tree would race it (one container name per card in scripts/test-worktree.sh) and block green PRs.
  if (repoHasOwnGate(dir)) {
    logEvent('gate', { ok: true, dir, branch, skipped: 'repo test-gate' }, sid);
    process.exit(0);
  }
  const cfg = loadConfig(mainCheckout(dir) ?? dir);
  if (branch && matchesBranch(branch, cfg.skipGateBranches)) {
    logEvent('gate', { ok: true, dir, branch, skipped: 'skipGateBranches' }, sid);
    process.exit(0);
  }
  const configured = suiteCommand(dir);
  if (configured === null)
    block(
      `the worktree at ${dir} is not on a <type>/<n>-<slug> branch: worktreeTestCommand needs a card number. ` +
        'Branches without a card (e.g. sync/*) can be listed in skipGateBranches in .claude/harness.json.',
    );
  const reused = recentGreenRun(dir, cfg.greenRunMaxAgeMinutes);
  if (reused) {
    logEvent('gate', { ok: true, dir, branch, reused: reused.ts }, sid);
    process.exit(0);
  }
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
    // 127 (sh) / 9009 (cmd.exe): the runner itself is missing here, e.g. `php` on a Windows host whose tests
    // run in Docker. Still a block (nothing was tested), but say what to configure instead of "tests are red".
    const missing =
      !timedOut &&
      (r.status === 127 ||
        r.status === 9009 ||
        /is not recognized as an internal or external command|command not found|: not found/.test(
          output,
        ));
    const why = timedOut
      ? 'the test suite timed out, fix it before opening the PR'
      : missing
        ? `\`${suite}\` was not found on this host, so nothing was tested. Set worktreeTestCommand ` +
          `(e.g. "sh scripts/test-worktree.sh {n}") or testCommand in .claude/harness.json to a runner that works here`
        : 'tests are not green, fix it before opening the PR';
    process.stderr.write(`Blocked by .claude/hooks/test-gate.ts: ${why}.\n${tail}\n`);
    process.exit(2);
  }
  process.exit(0);
});

/** True when this hook runs from outside `dir` and `dir`'s .claude/settings.json registers a test-gate hook. */
function repoHasOwnGate(dir: string): boolean {
  const self = resolve(fileURLToPath(import.meta.url)).toLowerCase();
  if (self.startsWith(resolve(dir).toLowerCase() + sep)) return false; // this IS the repo's copy
  const file = join(dir, '.claude', 'settings.json');
  if (!existsSync(file)) return false;
  try {
    return /(^|[\s"'\\/])\.claude[\\/]hooks[\\/]test-gate\.ts\b/.test(readFileSync(file, 'utf8'));
  } catch {
    return false;
  }
}

/** Newest green `tests` event for exactly this working tree, at most `maxAgeMin` old. */
function recentGreenRun(dir: string, maxAgeMin: number): { ts: string } | null {
  if (maxAgeMin <= 0) return null;
  const tree = worktreeTree(dir);
  if (!tree) return null;
  const since = Date.now() - maxAgeMin * 60_000;
  let found: { ts: string } | null = null;
  for (const f of logFiles()) {
    for (const line of readFileSync(f, 'utf8').split('\n')) {
      if (!line.includes(tree)) continue;
      try {
        const e = JSON.parse(line) as { ts: string; event: string; data: Record<string, unknown> };
        if (
          e.event === 'tests' &&
          e.data.tree === tree &&
          e.data.failed === 0 &&
          Number(e.data.passed) > 0 &&
          Date.parse(e.ts) >= since &&
          (!found || e.ts > found.ts)
        )
          found = { ts: e.ts };
      } catch {
        // skip broken lines
      }
    }
  }
  return found;
}
