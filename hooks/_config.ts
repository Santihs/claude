// Per-repo harness config: <main checkout>/.claude/harness.json. Missing file or keys → defaults.
// {
//   "protectedBranches": ["main", "dev"],        // agents never commit/push/merge here
//   "testCommand": "pnpm test",                  // test-gate runs it before `gh pr create`; absent → gate off
//   "worktreeTestCommand": "sh scripts/t.sh {n}", // optional; {n} = card number from <type>/<n>-<slug>
//                                                 // absent + scripts/test-worktree.sh in the repo → that script
//   "skipGateBranches": ["sync/*", "hotfix/*"],  // test-gate skips these branches (globs, * = any chars)
//   "greenRunMaxAgeMinutes": 120                 // test-gate reuses a green run of the same tree this recent
// }
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type HarnessConfig = {
  protectedBranches: string[];
  testCommand: string | null;
  worktreeTestCommand: string | null;
  skipGateBranches: string[];
  greenRunMaxAgeMinutes: number;
};

export const DEFAULTS: HarnessConfig = {
  protectedBranches: ['main', 'master', 'dev', 'develop'],
  testCommand: null,
  worktreeTestCommand: null,
  skipGateBranches: [],
  greenRunMaxAgeMinutes: 120,
};

/** Reads `<root>/.claude/harness.json`. A broken file falls back to defaults (protection still on). */
export function loadConfig(root: string | null): HarnessConfig {
  const file = root ? join(root, '.claude', 'harness.json') : '';
  if (!file || !existsSync(file)) return { ...DEFAULTS };
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<HarnessConfig>;
    return {
      // [] is a deliberate choice (personal repo that commits to main); only a missing key uses defaults
      protectedBranches: Array.isArray(raw.protectedBranches)
        ? raw.protectedBranches
        : DEFAULTS.protectedBranches,
      testCommand: typeof raw.testCommand === 'string' ? raw.testCommand : null,
      worktreeTestCommand:
        typeof raw.worktreeTestCommand === 'string' ? raw.worktreeTestCommand : null,
      skipGateBranches: Array.isArray(raw.skipGateBranches)
        ? raw.skipGateBranches.filter((b): b is string => typeof b === 'string')
        : [],
      greenRunMaxAgeMinutes:
        typeof raw.greenRunMaxAgeMinutes === 'number' && raw.greenRunMaxAgeMinutes >= 0
          ? raw.greenRunMaxAgeMinutes
          : DEFAULTS.greenRunMaxAgeMinutes,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

/** `sync/*` → matches `sync/main-into-dev-1213`. Only `*` is special. */
export const matchesBranch = (branch: string, globs: string[]): boolean =>
  globs.some(g =>
    new RegExp(
      `^${g
        .split('*')
        .map(x => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
        .join('.*')}$`,
    ).test(branch),
  );
