// Weekly eval run for a scheduler (cron at night): runs the full suite only when skills, agents,
// global rules or eval cases changed since the last completed run. Uses your Claude subscription.
// Usage: bun tools/eval-weekly.ts [--force]   (local)
//        bun tools/eval-weekly.ts --fingerprint   (CI: print the hash; the workflow caches it)
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { claudeDir } from './_manifest.ts';

const REPO = resolve(import.meta.dir, '..');
const WATCHED = ['skills', 'agents', 'evals', join('global', 'CLAUDE.md')];

function files(p: string): string[] {
  if (!existsSync(p)) return [];
  if (!statSync(p).isDirectory()) return [p];
  return readdirSync(p)
    .filter(n => n !== 'results')
    .flatMap(n => files(join(p, n)));
}

/** Hash of everything that changes eval outcomes (results/ excluded). */
export function fingerprint(repo: string): string {
  const h = createHash('sha256');
  for (const f of WATCHED.flatMap(w => files(join(repo, w))).sort()) {
    h.update(relative(repo, f).split('\\').join('/'));
    h.update(readFileSync(f));
  }
  return h.digest('hex').slice(0, 16);
}

export const STATE = () => join(claudeDir(), 'harness', 'eval-state.json');

if (import.meta.main && process.argv.includes('--fingerprint')) {
  console.log(fingerprint(REPO));
} else if (import.meta.main) {
  const now = new Date().toISOString();
  const fp = fingerprint(REPO);
  const last = existsSync(STATE()) ? JSON.parse(readFileSync(STATE(), 'utf8')) : {};
  if (!process.argv.includes('--force') && last.fingerprint === fp) {
    console.log(`${now} skip: nothing changed since ${last.at}`);
    process.exit(0);
  }
  const out = join(REPO, 'evals', 'results', `weekly-${now.slice(0, 10)}.json`);
  mkdirSync(join(REPO, 'evals', 'results'), { recursive: true });
  const args = ['plugin', 'eval', '.', '--runs', '3', '--no-publish', '--trust-plugin'];
  const r = spawnSync('claude', [...args, '--max-cost-usd', '3', '--json', out], {
    cwd: REPO,
    stdio: 'inherit',
  });
  // exit 1 = a case below threshold (still a completed run); other codes = aborted, retry next week
  if (r.status === 0 || r.status === 1) {
    mkdirSync(join(claudeDir(), 'harness'), { recursive: true });
    writeFileSync(
      STATE(),
      JSON.stringify({ fingerprint: fp, at: now, exit: r.status, out }, null, 2),
    );
  }
  console.log(`${now} done: exit ${r.status}, results ${out}`);
  process.exit(r.status ?? 2);
}
