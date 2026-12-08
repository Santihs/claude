// Per-repo harness config: <main checkout>/.claude/harness.json. Missing file or keys → defaults.
// {
//   "protectedBranches": ["main", "dev"],        // agents never commit/push/merge here
//   "testCommand": "pnpm test",                  // test-gate runs it before `gh pr create`; absent → gate off
//   "worktreeTestCommand": "sh scripts/t.sh {n}" // optional; {n} = card number from <type>/<n>-<slug>
// }
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type HarnessConfig = {
  protectedBranches: string[];
  testCommand: string | null;
  worktreeTestCommand: string | null;
};

export const DEFAULTS: HarnessConfig = {
  protectedBranches: ['main', 'master', 'dev', 'develop'],
  testCommand: null,
  worktreeTestCommand: null,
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
    };
  } catch {
    return { ...DEFAULTS };
  }
}
