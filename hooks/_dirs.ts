// Shared directory resolver for the hooks (#64, #67): where a shell command really runs, and which checkout
// (main or linked worktree) a directory belongs to. Used by guard-git.ts, test-gate.ts and _events.ts.
// Static only: a directory that needs a shell to be known (`cd $X`, `cd -`, quoted spaces) is null.
import { loadConfig } from './_config.ts';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';

export const gitOut = (dir: string, args: string[]): string | null => {
  try {
    return execFileSync('git', args, {
      cwd: dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
};

// A path we can resolve without a shell: no expansions, no `cd -`. Bash expands `~` only at the start
// of a word, so `~`/`~/x` is HOME, `~user` needs a shell, and a mid-word `~` (Windows 8.3 short
// names like RUNNER~1) is literal.
export function staticPath(p: string | undefined): string | null {
  if (!p || p === '-' || /[$`*?{}]/.test(p) || /^~(?!\/|$)/.test(p)) return null;
  if (p === '~' || p.startsWith('~/')) return homedir() + p.slice(1);
  return p;
}

// Target of `cd …` (null = unknowable). Bare `cd` = HOME; flags -L/-P/-e/-- are skipped; more than one
// operand means a quoted path with spaces, which this tokenizer cannot rebuild.
export function cdTarget(tokens: string[], dir: string | null): string | null {
  const operands = tokens
    .slice(1)
    .filter(
      (t, i, a) => !(/^-[LPe]+$|^--$/.test(t) && a.slice(0, i).every(x => x.startsWith('-'))),
    );
  if (operands.length === 0) return homedir();
  if (operands.length > 1 || dir === null) return null;
  const p = staticPath(operands[0]);
  return p === null ? null : resolve(dir, p);
}

export function tokenize(segment: string): string[] {
  return segment
    .trim()
    .replace(/^\(+|\)+$/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .map(t => t.replace(/^['"]|['"]$/g, ''));
}

/**
 * Calls `visit` for every simple command of `command` with the directory it runs in, following `cd <dir>`
 * segments and restoring the directory when a `( … )` subshell closes.
 * `&` (background) separates commands too; `2>&1`, `&>` and `>&` are redirections, not separators.
 */
export function walkSegments(
  command: string,
  baseDir: string | null,
  visit: (tokens: string[], raw: string, dir: string | null) => void,
): void {
  let dir = baseDir;
  const subshells: (string | null)[] = []; // dir to restore when a `( … )` closes
  for (const segment of command.split(/&&|\|\||(?<![<>&])&(?![>&])|;|\||\n/)) {
    const raw = segment.trim();
    for (const _ of raw.match(/^\(+/)?.[0] ?? '') subshells.push(dir);
    const closes = raw.match(/\)+$/)?.[0].length ?? 0;
    const tokens = tokenize(segment);

    if (tokens[0] === 'cd') dir = cdTarget(tokens, dir);
    visit(tokens, raw, dir);

    for (let i = 0; i < closes && subshells.length > 0; i++) dir = subshells.pop()!;
  }
}

/** Root of the main checkout that owns `dir` (itself, or the one a linked worktree belongs to); null = not a repo. */
export function mainCheckout(dir: string): string | null {
  const common = gitOut(dir, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  return common === null ? null : dirname(common);
}

/** True when `dir` is inside a linked worktree (its git dir is not the common one). */
export function isWorktree(dir: string): boolean {
  const out = gitOut(dir, ['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir']);
  if (out === null) return false;
  const [gitDir, common] = out.split('\n');
  return gitDir !== common;
}

/**
 * Test command for the code in `dir`, from .claude/harness.json of its main checkout.
 * Main checkout → testCommand. Linked worktree → worktreeTestCommand ({n} = card number from
 * `<type>/<n>-<slug>`), else testCommand. undefined = no test command configured (gate off);
 * null = worktreeTestCommand needs {n} but the branch has no card number.
 */
export function suiteCommand(dir: string): string | null | undefined {
  const cfg = loadConfig(mainCheckout(dir) ?? dir);
  if (!isWorktree(dir) || !cfg.worktreeTestCommand) return cfg.testCommand ?? undefined;
  if (!cfg.worktreeTestCommand.includes('{n}')) return cfg.worktreeTestCommand;
  const branch = gitOut(dir, ['symbolic-ref', '--quiet', '--short', 'HEAD']) ?? '';
  const n = branch.match(/^[a-z]+\/(\d+)-/)?.[1];
  return n ? cfg.worktreeTestCommand.replaceAll('{n}', n) : null;
}
