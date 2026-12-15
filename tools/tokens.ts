// Token meter CLI: usage and list-price USD per model and, with --events, per /card phase.
// Usage: bun tools/tokens.ts <transcript.jsonl|dir…> [--events <events.jsonl>] [--by-session] [--json]
// Spec: docs/specs/2026-12-15-tokens.md · logic in hooks/_tokens.ts (shared with the SessionEnd hook).
import { existsSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { loadCalls, loadPhases, summarize, totalUsd, usd, type Usage } from '../hooks/_tokens.ts';

export { loadCalls, loadPhases, summarize } from '../hooks/_tokens.ts';

export type SessionRow = {
  project: string;
  session: string;
  start: string;
  calls: number;
  usd: number;
  models: string[];
};

/** Session transcripts under the paths: <project>/<sid>.jsonl (its <sid>/subagents are folded in by loadCalls). */
function sessionFiles(path: string): string[] {
  if (!statSync(path).isDirectory()) return path.endsWith('.jsonl') ? [path] : [];
  return readdirSync(path).flatMap(n => {
    const p = join(path, n);
    if (statSync(p).isDirectory()) return n === 'subagents' ? [] : sessionFiles(p);
    return n.endsWith('.jsonl') && basename(dirname(p)) !== 'subagents' ? [p] : [];
  });
}

/** One row per session, most expensive first. Subagent transcripts count toward their session. */
export function bySession(paths: string[]): SessionRow[] {
  return paths
    .flatMap(sessionFiles)
    .map(f => {
      const sid = basename(f, '.jsonl');
      const sub = join(dirname(f), sid, 'subagents');
      const calls = loadCalls(existsSync(sub) ? [f, sub] : [f]);
      const s = summarize(calls, []);
      return {
        project: basename(dirname(f)),
        session: sid,
        start: calls[0] ? new Date(calls[0].ts).toISOString().slice(0, 16).replace('T', ' ') : '',
        calls: calls.length,
        usd: totalUsd(s.byModel).usd,
        models: Object.keys(s.byModel).map(m => m.replace(/^claude-/, '')),
      };
    })
    .filter(r => r.calls > 0)
    .sort((a, b) => b.usd - a.usd);
}

const COLS = ['calls', 'input', 'cacheW', 'cacheR', 'output', 'usd'];

function table(
  title: string,
  rows: Record<string, Usage>,
  price: (k: string, u: Usage) => number | null,
): string {
  const head = `${title.padEnd(22)}${COLS.map(h => h.padStart(11)).join('')}`;
  const body = Object.entries(rows).map(([k, u]) => {
    const v = price(k, u);
    const cells = [u.calls, u.input, u.cacheWrite, u.cacheRead, u.output].map(String);
    cells.push(v === null ? '?' : v.toFixed(2));
    return `${k.padEnd(22)}${cells.map(c => c.padStart(11)).join('')}`;
  });
  return [head, ...body].join('\n');
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const ei = args.indexOf('--events');
  const events = ei >= 0 ? args[ei + 1] : undefined;
  const json = args.includes('--json');
  const paths = args.filter((a, i) => !a.startsWith('--') && (ei < 0 || i !== ei + 1));
  const missing = [...paths, ...(events ? [events] : [])].filter(p => !existsSync(p));
  if (paths.length === 0 || missing.length > 0) {
    console.error(
      missing.length
        ? `not found: ${missing.join(', ')}`
        : 'usage: tokens.ts <path…> [--events f] [--by-session] [--json]',
    );
    process.exit(1);
  }
  if (args.includes('--by-session')) {
    const rows = bySession(paths);
    if (json) console.log(JSON.stringify(rows, null, 2));
    else {
      console.log(
        `${'start (UTC)'.padEnd(18)}${'usd'.padStart(9)}${'calls'.padStart(7)}  project · session · models`,
      );
      for (const r of rows)
        console.log(
          `${r.start.padEnd(18)}${r.usd.toFixed(2).padStart(9)}${String(r.calls).padStart(7)}  ${r.project} · ${r.session.slice(0, 8)} · ${r.models.join(', ')}`,
        );
    }
    process.exit(0);
  }
  const s = summarize(loadCalls(paths), events ? loadPhases(events) : []);
  const total = totalUsd(s.byModel);
  if (json) console.log(JSON.stringify({ ...s, ...total }, null, 2));
  else {
    console.log(table('model', s.byModel, usd));
    // Phases mix models, so their USD is not priced per row.
    if (Object.keys(s.byPhase).length) console.log(`\n${table('phase', s.byPhase, () => null)}`);
    const extra = total.unpriced.length ? ` (no price: ${total.unpriced.join(', ')})` : '';
    console.log(`\ntotal list-price USD: ${total.usd.toFixed(2)}${extra}`);
  }
}
