// Test fixtures shared by the hook tests (not a test file itself: no `.test.ts`).
// A throwaway repo with one commit and a linked worktree, like ../repo-<n> next to the main checkout.
// The main checkout gets a .claude/harness.json (untracked) so suite resolution can be tested.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
    cwd,
    stdio: 'ignore',
  });

export const HARNESS = {
  protectedBranches: ['main', 'dev'],
  testCommand: 'echo main-suite',
  worktreeTestCommand: 'sh scripts/test-worktree.sh {n}',
};

/** main = main checkout on `dev`; wt = linked worktree on `worktreeBranch`. Paths are realpaths. */
export function repoWithWorktree(
  prefix: string,
  worktreeBranch = 'infra/67-x',
): { root: string; main: string; wt: string } {
  const root = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  const main = join(root, 'main');
  const wt = join(root, 'main-67');
  execFileSync('git', ['init', '-q', '-b', 'dev', main]);
  writeFileSync(join(main, 'README'), 'x\n');
  git(main, 'add', 'README');
  git(main, 'commit', '-q', '-m', 'init');
  git(main, 'worktree', 'add', '-q', '-b', worktreeBranch, wt);
  mkdirSync(join(main, '.claude'), { recursive: true });
  writeFileSync(join(main, '.claude', 'harness.json'), JSON.stringify(HARNESS));
  return { root, main, wt };
}
