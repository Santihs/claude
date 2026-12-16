// Install the harness into the Claude config dir (~/.claude). Idempotent; backs up anything it overwrites.
// Usage: bun install.ts [--dry-run]
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { claudeDirs, entries, expand, hash, LEDGER, mergeSettings } from './tools/_manifest.ts';

export type Action = {
  kind: 'copy' | 'skip' | 'settings' | 'remove' | 'kept-edited';
  path: string;
  backup?: string;
};

/** Files the previous install recorded; null when there is no readable ledger (then nothing is removed). */
function previousLedger(dir: string): Record<string, string> | null {
  try {
    const files = JSON.parse(readFileSync(join(dir, LEDGER), 'utf8')).files;
    return files && typeof files === 'object' ? files : null;
  } catch {
    return null;
  }
}

export function install(
  repo: string,
  dir: string,
  opts: { dryRun?: boolean; now?: Date } = {},
): Action[] {
  const stamp = (opts.now ?? new Date()).toISOString().replace(/[:.]/g, '-');
  const backupRoot = join(dir, 'backups', `harness-${stamp}`);
  const actions: Action[] = [];
  const ledger: Record<string, string> = {};
  const previous = previousLedger(dir);

  const backup = (rel: string): string | undefined => {
    const target = join(dir, rel);
    if (!existsSync(target)) return undefined;
    const to = join(backupRoot, rel);
    if (!opts.dryRun) {
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(target, to);
    }
    return to;
  };

  for (const e of entries(repo)) {
    const src = join(repo, e.src);
    const dst = join(dir, e.dst);
    ledger[e.dst] = hash(src)!;
    if (hash(dst) === ledger[e.dst]) {
      actions.push({ kind: 'skip', path: e.dst });
      continue;
    }
    const b = backup(e.dst);
    if (!opts.dryRun) {
      mkdirSync(dirname(dst), { recursive: true });
      copyFileSync(src, dst);
    }
    actions.push({ kind: 'copy', path: e.dst, backup: b });
  }

  // Files an earlier install put here that the repo no longer ships: delete them if untouched since
  // (backed up first); keep hand-edited ones and their ledger entry, so sync keeps reporting them.
  for (const [rel, was] of Object.entries(previous ?? {})) {
    if (rel in ledger) continue;
    const target = join(dir, rel);
    const now = hash(target);
    if (now === null) continue;
    if (now !== was) {
      ledger[rel] = was;
      actions.push({ kind: 'kept-edited', path: rel });
      continue;
    }
    const b = backup(rel);
    if (!opts.dryRun) rmSync(target);
    actions.push({ kind: 'remove', path: rel, backup: b });
  }

  const harnessSettings = join(repo, 'global', 'settings.json');
  if (existsSync(harnessSettings)) {
    const file = join(dir, 'settings.json');
    const current = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
    const merged = mergeSettings(
      current,
      JSON.parse(expand(readFileSync(harnessSettings, 'utf8'), dir)),
    );
    const text = JSON.stringify(merged, null, 2) + '\n';
    if (!existsSync(file) || readFileSync(file, 'utf8') !== text) {
      const b = backup('settings.json');
      if (!opts.dryRun) writeFileSync(file, text);
      actions.push({ kind: 'settings', path: 'settings.json', backup: b });
    } else actions.push({ kind: 'skip', path: 'settings.json' });
  }

  if (!opts.dryRun) {
    mkdirSync(join(dir, 'harness'), { recursive: true });
    writeFileSync(
      join(dir, LEDGER),
      JSON.stringify(
        { installed: (opts.now ?? new Date()).toISOString(), files: ledger },
        null,
        2,
      ) + '\n',
    );
  }
  return actions;
}

if (import.meta.main) {
  const dryRun = process.argv.includes('--dry-run');
  for (const dir of claudeDirs()) {
    const actions = install(import.meta.dir, dir, { dryRun });
    for (const act of actions.filter(x => x.kind !== 'skip'))
      console.log(
        `${dryRun ? 'would ' : ''}${act.kind} ${act.path}${act.backup ? `  (backup: ${act.backup})` : ''}`,
      );
    console.log(
      `${actions.filter(a => a.kind !== 'skip').length} changed, ${actions.filter(a => a.kind === 'skip').length} unchanged → ${dir}`,
    );
  }
}
