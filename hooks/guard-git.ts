// PreToolUse hook (Bash): stop Claude from touching protected branches or rewriting remote history.
// Rules: ~/.claude/CLAUDE.md (git rules); protected branches from .claude/harness.json. Exit code 2 = block the command; stderr is shown to Claude.
// Runs with Node >= 22.18 (native type stripping) or Bun. No dependencies, works on Linux/macOS/Windows.
//
// Blocks:
//   - any force push (--force, -f, --force-with-lease, --force-if-includes, +refspec)
//   - pushing to / deleting main or dev, `push --all` / `--mirror`, `push <remote> HEAD` while on main or dev
//   - plain `git push` while the current branch is main or dev
//   - git commit / merge / cherry-pick / revert while on main or dev
//   - git pull while on main or dev, except `git pull --ff-only [<remote> <same branch>]` (only fast-forwards)
//   - merging in any form (#66, docs/team/agents.md): gh pr merge (any flags/prefix), writes to the merge endpoints
//     (pulls/<n>/merge, repos/…/merges) via gh api / curl / wget, GraphQL merge mutations or a query from a file
//
// "Current branch" is read from the directory the git command really runs in (#64, worktrees):
// hook input `cwd` → each `cd <dir>` segment → `git -C <dir>` / `--git-dir` / `--work-tree`.
// Fail closed: a directory that cannot be known statically (`cd $X`, `cd -`, quoted spaces) or that is not a
// repo makes the branch UNKNOWN, and every branch-dependent write (commit, merge, plain push…) is blocked.

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { gitOut, mainCheckout, staticPath, walkSegments } from './_dirs.ts';
import { DEFAULTS, loadConfig } from './_config.ts';

// Protected branches come from the .claude/harness.json of the repo the git command runs in (not the
// session's project): `cd other-repo && git commit` uses other-repo's rules. Unknown dir → defaults.
let PROTECTED: string[] = DEFAULTS.protectedBranches;
const protectedFor = (dir: string | null): string[] =>
  dir === null
    ? DEFAULTS.protectedBranches
    : loadConfig(mainCheckout(dir) ?? dir).protectedBranches;
const RULES =
  'Harness rule: agents never merge or write to protected branches; ask the human to run it.';

type HookInput = { cwd?: string; tool_input?: { command?: string } };

function deny(reason: string): never {
  process.stderr.write(`Blocked by .claude/hooks/guard-git.ts: ${reason}\n${RULES}\n`);
  process.exit(2);
}

const UNKNOWN = '<unknown>';
const branchCache = new Map<string, string>();
let unknownWhy = ''; // why the last branch-dependent command's branch is UNKNOWN, for the message

// Branch of the repo at `dir`, honoring --git-dir / --work-tree. `-c` is never forwarded: config can run code.
// "" = detached HEAD (allowed, as before); UNKNOWN = unknown dir, missing dir or not a repo.
function currentBranch(dir: string | null, repoOpts: string[]): string {
  if (dir === null) {
    unknownWhy =
      'its directory cannot be known statically (`cd $X`, `cd -`, quoted spaces): use a literal path';
    return UNKNOWN;
  }
  if (!existsSync(dir)) {
    unknownWhy = `${dir} does not exist`;
    return UNKNOWN;
  }
  const key = JSON.stringify([dir, repoOpts]);
  if (!branchCache.has(key)) {
    const branch = gitOut(dir, [...repoOpts, 'symbolic-ref', '--quiet', '--short', 'HEAD']);
    const isRepo = branch !== null || gitOut(dir, [...repoOpts, 'rev-parse', '--git-dir']) !== null;
    branchCache.set(key, branch ?? (isRepo ? '' : UNKNOWN));
  }
  const b = branchCache.get(key)!;
  if (b === UNKNOWN) unknownWhy = `${dir} is not a git repo (git rev-parse failed there)`;
  return b;
}

const isProtected = (name: string): boolean => PROTECTED.includes(name) || name === UNKNOWN;
const label = (b: string): string =>
  b === UNKNOWN ? `a branch the hook cannot resolve (${unknownWhy})` : `'${b}'`;

type GitCall = { args: string[]; dir: string | null; repoOpts: string[] };

// Parse git's global options so the subcommand is always args[0]; -C is cumulative like in git.
function parseGit(tokens: string[], baseDir: string | null): GitCall | null {
  if (tokens[0] !== 'git') return null;
  let dir = baseDir;
  const repoOpts: string[] = [];
  let i = 1;
  while (i < tokens.length && tokens[i].startsWith('-')) {
    const t = tokens[i];
    if (t === '-C') {
      const p = staticPath(tokens[i + 1]);
      dir = p === null || dir === null ? null : resolve(dir, p);
      i += 2;
    } else if (
      t === '-c' ||
      t === '--git-dir' ||
      t === '--work-tree' ||
      t === '--namespace' ||
      t === '--config-env'
    ) {
      if (t === '--git-dir' || t === '--work-tree') repoOpts.push(t, tokens[i + 1] ?? '');
      i += 2;
    } else {
      if (t.startsWith('--git-dir=') || t.startsWith('--work-tree=')) repoOpts.push(t);
      i += 1; // --no-pager, -P, --bare, --exec-path=…, -c<…> etc.
    }
  }
  return { args: tokens.slice(i), dir, repoOpts };
}

function refTarget(refspec: string, branch: string): string {
  // "src:dst" → dst ; "HEAD:refs/heads/dev" → dev ; "main" → main ; "HEAD" → current branch
  const dst = refspec.includes(':') ? refspec.slice(refspec.lastIndexOf(':') + 1) : refspec;
  const name = dst.replace(/^refs\/heads\//, '');
  return name === 'HEAD' || name === '@' ? branch : name;
}

function checkPush(args: string[], branch: string): void {
  const opts = args.filter(a => a.startsWith('-'));
  const positional = args.filter(a => !a.startsWith('-'));

  const isForceFlag = (o: string) =>
    /^--force(-with-lease|-if-includes)?(=.*)?$/.test(o) || /^-[a-zA-Z]*f[a-zA-Z]*$/.test(o);
  if (opts.some(isForceFlag))
    deny('force push — history rewrites on the remote are done by a human, by hand.');
  if (opts.some(o => o === '--all' || o === '--mirror' || o === '--branches')) {
    deny('push --all / --mirror — it includes the protected branches; push your branch by name.');
  }

  // positional[0] = "push", [1] = remote, [2..] = refspecs
  const refspecs = positional.slice(2);
  if (refspecs.some(r => r.startsWith('+'))) deny('force push via +refspec.');
  // ":" pushes every matching branch; globs can include main/dev.
  if (refspecs.some(r => r === ':' || r.includes('*')))
    deny('matching / glob refspec — push your branch by name.');

  const deleting = opts.includes('--delete') || opts.includes('-d');
  for (const r of refspecs) {
    if (isProtected(refTarget(r, branch)))
      deny(deleting ? 'deleting a protected branch.' : 'push to a protected branch.');
  }

  if (refspecs.length === 0 && isProtected(branch))
    deny(`push while on ${label(branch)} (protected or unknown).`);
}

// #66: agents never merge, in any form. Checked per command segment, on the client call itself, so a PR body
// or a grep that only *mentions* a merge is not blocked.
const MERGE_MUTATION = /\b(mergePullRequest|enablePullRequestAutoMerge|mergeBranch)\b/;
const PR_MERGE_URL = /pulls\/[^\s/'"]+\/merge(?![\w-])/;
const MERGES_URL = /repos\/[^\s'"]+?\/merges(?![\w-])/;
const GH_VALUE_FLAGS = [
  '-R',
  '--repo',
  '-H',
  '--header',
  '-X',
  '--method',
  '-f',
  '-F',
  '--field',
  '--raw-field',
  '--input',
  '-q',
  '--jq',
  '-t',
  '--template',
  '-p',
  '--preview',
  '--hostname',
  '--cache',
];
const base = (t: string): string => t.slice(t.lastIndexOf('/') + 1);

function checkGitHubMerge(tokens: string[], segment: string): void {
  const client = tokens.findIndex(t => ['gh', 'curl', 'wget'].includes(base(t)));
  if (client === -1) return;
  if (base(tokens[client]) !== 'gh') {
    if (PR_MERGE_URL.test(segment) || MERGES_URL.test(segment))
      deny('merge through the GitHub API (curl/wget) — agents never merge.');
    return;
  }
  const args = tokens.slice(client + 1);
  const positional = args.filter(
    (a, i) => !a.startsWith('-') && !(i > 0 && GH_VALUE_FLAGS.includes(args[i - 1])),
  );
  if (positional[0] === 'pr' && positional[1] === 'merge')
    deny('gh pr merge — PRs are merged by a human reviewer.');
  if (positional[0] !== 'api') return;
  if (positional[1] === 'graphql') {
    // The query may come from a file the hook cannot read: fail closed.
    if (MERGE_MUTATION.test(segment) || args.some(a => /^query=@|^--input(=|$)/.test(a))) {
      deny('merge mutation through gh api graphql (or a query from a file) — agents never merge.');
    }
    return;
  }
  const endpoint = positional[1] ?? '';
  const method = args.flatMap((a, i) =>
    a === '-X' || a === '--method'
      ? [args[i + 1] ?? '']
      : (/^(-X|--method=)(.+)/.exec(a)?.slice(2) ?? []),
  );
  const writes =
    method.some(m => m.toUpperCase() !== 'GET') ||
    args.some(a => /^(-f|-F|--field|--raw-field|--input)(=|$)/.test(a));
  if (MERGES_URL.test(endpoint) || (PR_MERGE_URL.test(endpoint) && writes)) {
    deny('merge through gh api — agents never merge, in any form.');
  }
}

// On main/dev a pull may only fast-forward from the branch's own upstream: `git pull [-q|-v] --ff-only [<remote> [<branch>]]`.
function checkPull(args: string[], branch: string): void {
  if (!isProtected(branch)) return;
  const opts = args.slice(1).filter(a => a.startsWith('-'));
  const refspecs = args
    .slice(1)
    .filter(a => !a.startsWith('-'))
    .slice(1);
  const onlyFf =
    opts.includes('--ff-only') &&
    opts.every(o => ['--ff-only', '-q', '--quiet', '-v', '--verbose'].includes(o));
  if (!onlyFf || refspecs.some(r => r.includes(':') || refTarget(r, branch) !== branch)) {
    deny(
      `git pull on ${label(branch)} — only 'git pull --ff-only [<remote> ${branch}]' may update it; anything else can merge.`,
    );
  }
}

function main(raw: string): void {
  let input: HookInput;
  try {
    input = JSON.parse(raw) as HookInput;
  } catch {
    return; // not our payload
  }
  const command = input.tool_input?.command ?? '';
  if (!command) return;

  const startDir = input.cwd || process.env.CLAUDE_PROJECT_DIR || process.cwd();
  walkSegments(command, startDir, (tokens, segment, dir) => {
    checkGitHubMerge(tokens, segment);

    const call = parseGit(tokens, dir);
    const sub = call?.args[0] ?? '';
    if (
      call &&
      (sub === 'push' || ['commit', 'merge', 'cherry-pick', 'revert', 'pull'].includes(sub))
    ) {
      const branch = currentBranch(call.dir, call.repoOpts);
      PROTECTED = protectedFor(call.dir);
      if (sub === 'push') checkPush(call.args, branch);
      else if (sub === 'pull') checkPull(call.args, branch);
      else if (isProtected(branch))
        deny(`git ${sub} on ${label(branch)} — work on a branch and open a PR.`);
    }
  });
}

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', c => (input += c));
process.stdin.on('end', () => {
  main(input);
  process.exit(0);
});
