// Tests for guard-git.ts — run: node --test .claude/hooks/guard-git.test.ts  (or: bun test ./.claude/hooks/guard-git.test.ts)
// Uses a throwaway git repo so "current branch" checks are real.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOOK = join(dirname(fileURLToPath(import.meta.url)), 'guard-git.ts');

const repo = mkdtempSync(join(tmpdir(), 'guard-git-'));
const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, stdio: 'ignore' });
git('init', '-q', '-b', 'main');
git(
  '-c',
  'user.email=t@t',
  '-c',
  'user.name=t',
  'commit',
  '-q',
  '--allow-empty',
  '-m',
  'chore: init',
);

process.on('exit', () => rmSync(repo, { recursive: true, force: true }));

function run(command: string): 'allow' | 'block' {
  const r = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ tool_input: { command } }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: repo },
    encoding: 'utf8',
  });
  return r.status === 2 ? 'block' : 'allow';
}

const onWorkBranch: ['allow' | 'block', string][] = [
  ['allow', 'git push -u origin feat/1-x'],
  ['allow', 'git status && git log --oneline -3'],
  ['allow', "git commit -m 'feat: x'"],
  ['allow', 'git push origin feat/1-main-fix'],
  ['allow', 'git log -f'],
  ['allow', 'ls -la'],
  ['block', 'git push --force origin feat/1-x'],
  ['block', 'git push -f'],
  ['block', 'git push origin feat/1-x --force-with-lease'],
  ['block', 'git push --force-if-includes origin feat/1-x'],
  ['block', 'git push origin +feat/1-x'],
  ['block', 'git push origin main'],
  ['block', 'git push origin feat/1-x:main'],
  ['block', 'git push origin HEAD:refs/heads/dev'],
  ['block', 'git push origin --delete dev'],
  ['block', 'gh pr merge 1 --rebase'],
  ['block', 'cd x && git push -f origin y'],
  ['block', 'git -C /some/repo push --force'],
];

const onProtectedBranch: ['allow' | 'block', string][] = [
  ['block', "git commit -m 'feat: x'"],
  ['block', 'git merge feat/1-x'],
  ['block', 'git push'],
  ['block', 'git push origin'],
  ['allow', 'git log main..dev'],
];

test('on a work branch', () => {
  git('switch', '-q', '-c', 'feat/1-x');
  for (const [want, cmd] of onWorkBranch) assert.equal(run(cmd), want, cmd);
});

test('on a protected branch (main)', () => {
  git('switch', '-q', 'main');
  for (const [want, cmd] of onProtectedBranch) assert.equal(run(cmd), want, cmd);
});

// --- #64: worktrees. The main checkout sits on `dev`; the branch must come from the command's directory. ---
const main = mkdtempSync(join(tmpdir(), 'guard-git-main-'));
const wtParent = mkdtempSync(join(tmpdir(), 'guard-git-wt-'));
const wt = join(wtParent, 'wt-feat');
const wtMain = join(wtParent, 'wt-main');
process.on('exit', () => {
  rmSync(main, { recursive: true, force: true });
  rmSync(wtParent, { recursive: true, force: true });
});
const gitIn = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, stdio: 'ignore' });
gitIn(main, 'init', '-q', '-b', 'main');
gitIn(
  main,
  '-c',
  'user.email=t@t',
  '-c',
  'user.name=t',
  'commit',
  '-q',
  '--allow-empty',
  '-m',
  'chore: init',
);
gitIn(main, 'switch', '-q', '-c', 'dev');
gitIn(main, 'worktree', 'add', '-q', '-b', 'feat/9-wt', wt);
gitIn(main, 'worktree', 'add', '-q', wtMain, 'main');

function runIn(command: string, cwd?: string): 'allow' | 'block' {
  const r = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ ...(cwd ? { cwd } : {}), tool_input: { command } }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: main },
    encoding: 'utf8',
  });
  return r.status === 2 ? 'block' : 'allow';
}

test('worktree on a work branch while the main checkout is on dev', () => {
  const cases: ['allow' | 'block', string, string?][] = [
    ['allow', `cd ${wt} && git commit -m 'fix: x'`],
    ['allow', `git -C ${wt} commit -m 'fix: x'`],
    ['allow', "git commit -m 'fix: x'", wt],
    ['allow', `cd ${wt} && git push -u origin feat/9-wt`],
    ['allow', `cd ${wt} && git push`],
    ['allow', `git -C ${wtParent} -C wt-feat commit -m x`], // -C is cumulative
    ['allow', 'cd wt-feat && git commit -m x', wtParent], // relative cd from the hook cwd
    ['block', `cd ${wt} && git push --force`],
    ['block', `cd ${wt} && git push origin dev`],
  ];
  for (const [want, cmd, cwd] of cases)
    assert.equal(runIn(cmd, cwd), want, `${cmd} (cwd=${cwd ?? '-'})`);
});

test('worktree on a protected branch stays blocked', () => {
  const cases: ['allow' | 'block', string, string?][] = [
    ['block', `cd ${wtMain} && git commit -m x`],
    ['block', `git -C ${wtMain} commit -m x`],
    ['block', 'git commit -m x', wtMain],
    ['block', `cd ${wtMain} && git push`],
    ['block', `cd ${wt} && cd ${main} && git commit -m x`],
    ['block', `cd ${wt} ; cd ${wtMain} && git merge feat/9-wt`],
    ['block', 'cd $SOMEWHERE && git commit -m x'],
    ['block', 'git commit -m x'],
  ];
  for (const [want, cmd, cwd] of cases)
    assert.equal(runIn(cmd, cwd), want, `${cmd} (cwd=${cwd ?? '-'})`);
});

test('#36: HEAD, --all and git -c cannot reach a protected branch', () => {
  const cases: ['allow' | 'block', string, string?][] = [
    ['block', 'git push origin HEAD'],
    ['block', 'git push --all'],
    ['block', `cd ${wt} && git push --all origin`],
    ['block', 'git push --mirror origin'],
    ['block', 'git -c push.default=current push'],
    ['block', 'git -c user.name=x commit -m x'],
    ['block', 'git --no-pager -c a=b -C . commit -m x'],
    ['allow', `cd ${wt} && git push origin HEAD`],
    ['allow', `git -c user.name=x -C ${wt} commit -m x`],
  ];
  for (const [want, cmd, cwd] of cases)
    assert.equal(runIn(cmd, cwd), want, `${cmd} (cwd=${cwd ?? '-'})`);
});

// Windows 8.3 short paths (C:\Users\RUNNER~1\...) carry a `~` mid-word: bash only expands `~` at the
// start of a word, so such a path is static and must resolve like any other.
test('a `~` inside a path is literal, not a home expansion', () => {
  const short = join(wtParent, 'RUNNER~1');
  gitIn(main, 'worktree', 'add', '-q', '-b', 'feat/10-short', short);
  const cases: ['allow' | 'block', string, string?][] = [
    ['allow', `cd ${short} && git commit -m x`],
    ['allow', `git -C ${short} commit -m x`],
    ['allow', 'cd RUNNER~1 && git commit -m x', wtParent],
    ['block', 'cd ~other/repo && git commit -m x', wt], // ~user still needs a shell
  ];
  for (const [want, cmd, cwd] of cases)
    assert.equal(runIn(cmd, cwd), want, `${cmd} (cwd=${cwd ?? '-'})`);
});

test('review of #64: unknown or temporary directories fail closed', () => {
  const cases: ['allow' | 'block', string, string?][] = [
    ['block', `(cd ${wt} && true) && git commit -m x`], // subshell cd does not leak
    ['allow', `(cd ${wt} && git commit -m x)`],
    ['block', `cd -P ${main} && git commit -m x`], // cd flags are skipped
    ['allow', `cd -P ${wt} && git commit -m x`],
    ['block', 'cd /nonexistent-64 || git commit -m x'], // not a repo → unknown
    ['block', `cd $MAIN && git commit -m x`, wt], // unknowable cd from a work worktree
    ['block', `cd "${main} x" && git commit -m x`, wt], // quoted path with spaces
    ['block', `git -C $X commit -m x`, wt],
    ['block', 'true & git commit -m x'], // & separates commands
    ['allow', `cd ${wt} && git commit -m x 2>&1`],
    ['block', `cd ${wt} && git push origin :`], // matching refspec
    ['block', `cd ${wt} && git push origin 'refs/heads/*:refs/heads/*'`],
  ];
  for (const [want, cmd, cwd] of cases)
    assert.equal(runIn(cmd, cwd), want, `${cmd} (cwd=${cwd ?? '-'})`);
});

// --- #66: agents never merge, in any form (docs/team/agents.md). ---
test('#66: merging a PR or branch through the GitHub API is blocked', () => {
  const cases: ['allow' | 'block', string][] = [
    ['block', 'gh api repos/o/r/pulls/12/merge -X PUT'],
    ['block', 'gh api -X PUT /repos/o/r/pulls/12/merge'],
    ['block', 'gh api --method PUT repos/{owner}/{repo}/pulls/12/merge -f merge_method=squash'],
    ['block', 'gh api repos/o/r/merges -f base=dev -f head=feat/1-x'],
    [
      'block',
      'gh api graphql -f query=\'mutation{mergePullRequest(input:{pullRequestId:"x"}){clientMutationId}}\'',
    ],
    [
      'block',
      'gh api graphql -f query=\'mutation{enablePullRequestAutoMerge(input:{pullRequestId:"x"}){clientMutationId}}\'',
    ],
    [
      'block',
      'gh api graphql -f query=\'mutation{mergeBranch(input:{base:"dev"}){clientMutationId}}\'',
    ],
    ['block', 'gh -R o/r pr merge 1'],
    ['block', 'gh --repo o/r pr merge 1 --squash'],
    ['block', 'echo x && gh api repos/o/r/pulls/3/merge -X PUT'],
    [
      'block',
      "curl -X PUT -H 'Authorization: token x' https://api.github.com/repos/o/r/pulls/1/merge",
    ],
    ['block', 'curl -d \'{"base":"dev"}\' https://api.github.com/repos/o/r/merges'],
    ['allow', 'gh api repos/o/r/pulls/12'],
    ['allow', 'gh api repos/o/r/pulls/12/commits'],
    ['allow', "gh api repos/o/r/commits?per_page=5 --jq '.[].sha'"],
    ['allow', 'gh pr view 12 --json mergeable,mergeStateStatus'],
    ['allow', 'gh pr checks 12 --watch'],
    ['allow', "gh pr create --base dev --title 'fix: x'"],
    ['allow', 'git log --merges --oneline'],
    ['allow', 'grep -rn merge docs/team'],
    // review of #66: other spellings of the same merge
    ['block', 'GH_REPO=o/r gh pr merge 1'],
    ['block', 'env gh pr merge 1'],
    ['block', 'command gh pr merge 1'],
    ['block', 'gh pr -R o/r merge 1'],
    ['block', "bash -c 'gh pr merge 1'"],
    ['block', '/usr/bin/curl -X PUT https://api.github.com/repos/o/r/pulls/1/merge'],
    ['block', 'bash -c "gh api -X PUT repos/o/r/pulls/1/merge"'],
    ['block', 'gh api graphql -F query=@merge.graphql'],
    ['block', 'gh api graphql --input q.json'],
    // review of #66: mentioning a merge is not merging
    [
      'allow',
      "gh pr create --base dev --body 'guard-git blocks gh api …/merges and mergePullRequest'",
    ],
    ['allow', 'gh pr list && grep -rn mergeBranch src'],
    ['allow', 'gh api repos/o/r/pulls/12/merge'], // GET: is it merged? (204/404)
    ['allow', 'gh pr view 1 && gh pr checks 1'],
    [
      'allow',
      'gh api graphql -f query=\'query{repository(owner:"o",name:"r"){pullRequest(number:1){merged}}}\'',
    ],
  ];
  for (const [want, cmd] of cases) assert.equal(runIn(cmd, wt), want, cmd);
});

test('#66: git pull on a protected branch only as --ff-only', () => {
  const cases: ['allow' | 'block', string, string?][] = [
    ['block', 'git pull'], // main checkout is on dev
    ['block', 'git pull origin dev'],
    ['block', 'git pull --no-ff origin dev'],
    ['block', 'git pull --rebase=false'],
    ['block', `git -C ${wtMain} pull`],
    ['allow', 'git pull --ff-only'],
    ['allow', 'git pull --ff-only origin dev'],
    ['allow', `git -C ${wtMain} pull --ff-only`],
    ['allow', 'git pull', wt], // a work branch is the agent's own
    ['block', `git -C ${wtMain} merge --ff-only feat/9-wt`], // git merge on main/dev stays blocked in any form
    // review of #66: --ff-only must win, and only from the branch's own upstream
    ['block', 'git pull --ff-only --no-ff origin dev'],
    ['block', 'git pull --ff-only --rebase origin dev'],
    ['block', 'git pull --ff-only origin feat/9-wt'], // would fast-forward dev onto an unreviewed branch
    ['block', 'git pull --ff-only origin feat/9-wt:dev'],
    ['allow', 'git pull -q --ff-only origin dev'],
  ];
  for (const [want, cmd, cwd] of cases)
    assert.equal(runIn(cmd, cwd), want, `${cmd} (cwd=${cwd ?? '-'})`);
});

test('ignores payloads without a command', () => {
  const r = spawnSync(process.execPath, [HOOK], { input: '{}', encoding: 'utf8' });
  assert.equal(r.status, 0);
});

// --- 2026-12-13: Git Bash paths on Windows (/c/x) and saying why a branch is unknown ---
function runErr(command: string, cwd?: string) {
  return spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ ...(cwd ? { cwd } : {}), tool_input: { command } }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: main },
    encoding: 'utf8',
  });
}
const msys = (p: string) =>
  p.replace(/^([A-Za-z]):[\\/]/, (_, d) => `/${d.toLowerCase()}/`).replaceAll('\\', '/');

test(
  '#3 cd into a worktree with a Git Bash path (/c/…) resolves its branch on Windows',
  { skip: process.platform !== 'win32' },
  () => {
    assert.equal(runIn(`cd ${msys(wt)} && git merge dev`, main), 'allow');
    assert.equal(runIn(`git -C ${msys(wt)} commit -m x`, main), 'allow');
    assert.equal(runIn(`cd ${msys(wtMain)} && git commit -m x`, main), 'block', 'still protected');
  },
);

test('#3 an unresolved branch blocks and says why', () => {
  assert.match(runErr('cd /nonexistent-1213 && git commit -m x', main).stderr, /does not exist/);
  assert.match(runErr('cd $X && git commit -m x', main).stderr, /cannot be known statically/);
  assert.match(runErr(`cd ${wtParent} && git commit -m x`, main).stderr, /not a git repo/);
});
