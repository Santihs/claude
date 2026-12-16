// Drift check between this repo and the installed harness, using the ledger written by install.ts.
//   repo changed      → run `bun install.ts`
//   installed edited  → someone edited ~/.claude directly: `bun sync.ts --pull` copies it back into the repo
//   --project <dir>   → also reports <dir>/.claude/hooks/*.ts copies that differ from this repo's hooks/
//                       (fix: delete the copies and point the project's settings at ~/.claude/harness/hooks/)
// Exit 1 when there is drift (usable in scripts/CI).
import { copyFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { claudeDirs, entries, hash, LEDGER } from './tools/_manifest.ts';

export type Drift = {
  path: string;
  state:
    | 'repo-changed'
    | 'installed-edited'
    | 'both-changed'
    | 'not-installed'
    | 'removed-from-repo'
    | 'project-copy-stale';
};

/** Hook files a project copied into its own .claude/hooks/ that no longer match this repo's hooks/. */
export function projectCopies(repo: string, project: string): Drift[] {
  const dir = join(project, '.claude', 'hooks');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter(f => existsSync(join(repo, 'hooks', f)))
    .filter(f => hash(join(dir, f)) !== hash(join(repo, 'hooks', f)))
    .map(f => ({ path: join('.claude', 'hooks', f), state: 'project-copy-stale' as const }));
}

export function drift(repo: string, dir: string): Drift[] {
  const ledgerFile = join(dir, LEDGER);
  const ledger: Record<string, string> = existsSync(ledgerFile)
    ? JSON.parse(readFileSync(ledgerFile, 'utf8')).files
    : {};
  const out: Drift[] = [];
  const current = entries(repo);
  for (const e of current) {
    const was = ledger[e.dst];
    const r = hash(join(repo, e.src));
    const i = hash(join(dir, e.dst));
    if (!was || i === null) {
      out.push({ path: e.dst, state: 'not-installed' });
      continue;
    }
    const repoChanged = r !== was;
    const edited = i !== was;
    if (repoChanged && edited) out.push({ path: e.dst, state: 'both-changed' });
    else if (repoChanged) out.push({ path: e.dst, state: 'repo-changed' });
    else if (edited) out.push({ path: e.dst, state: 'installed-edited' });
  }
  const now = new Set(current.map(e => e.dst));
  for (const p of Object.keys(ledger))
    if (!now.has(p)) out.push({ path: p, state: 'removed-from-repo' });
  return out;
}

if (import.meta.main) {
  const repo = import.meta.dir;
  const pi = process.argv.indexOf('--project');
  let failed = false;
  for (const dir of claudeDirs()) {
    const found = [
      ...drift(repo, dir),
      ...(pi > 0 && process.argv[pi + 1] ? projectCopies(repo, process.argv[pi + 1]) : []),
    ];
    if (process.argv.includes('--pull')) {
      const map = new Map(entries(repo).map(e => [e.dst, e.src]));
      for (const d of found.filter(x => x.state === 'installed-edited')) {
        copyFileSync(join(dir, d.path), join(repo, map.get(d.path)!));
        console.log(`pulled ${d.path} → ${map.get(d.path)}`);
      }
    } else {
      for (const d of found) console.log(`${d.state.padEnd(18)} ${d.path}`);
      console.log(found.length ? `${found.length} drifted → ${dir}` : `no drift → ${dir}`);
    }
    if (found.length && !process.argv.includes('--pull')) failed = true;
  }
  process.exit(failed ? 1 : 0);
}
