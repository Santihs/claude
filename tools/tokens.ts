// Token meter CLI: usage and list-price USD per model and, with --events, per /card phase.
// Usage: bun tools/tokens.ts <transcript.jsonl|dir…> [--events <events.jsonl>] [--by-session|--by-card] [--json]
// Spec: docs/specs/2026-12-15-tokens.md · logic in hooks/_tokens.ts (shared with the SessionEnd hook).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import {
  add,
  loadCalls,
  loadPhases,
  summarize,
  totalUsd,
  usd,
  type Usage,
} from '../hooks/_tokens.ts';

export { loadCalls, loadPhases, summarize } from '../hooks/_tokens.ts';

export type SessionRow = {
  project: string;
  card: string | null;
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
// First card a session works: its Skill call (pbi/card/card-gate), `/pbi 69` typed or pasted
// (also as `<command-args>` or Git Bash's `C:/…/Git/pbi 69`).
const CARD_RE = [
  /"name":"Skill","input":\{"skill":"(?:pbi|card|card-gate)","args":"(?:start |finish )?#?(\d+)/,
  /<command-name>\/?(?:pbi|card)<\/command-name>(?:\\n|\s)*<command-args>#?(\d+)/,
  /"type":"user","message":\{"role":"user","content":"(?:[^"/]*\/)*(?:pbi|card) #?(\d+)/,
  /(?:^|\\n)\/(?:pbi|card) #?(\d+)/m,
];

export function cardOf(file: string): string | null {
  const text = readFileSync(file, 'utf8');
  const hits = CARD_RE.map(r => r.exec(text)).filter(m => m !== null);
  hits.sort((a, b) => a.index - b.index);
  return hits[0]?.[1] ?? null;
}

export type CardRow = {
  card: string;
  sessions: number;
  calls: number;
  usd: number;
  models: string[];
};

/** Spend per card: every session that started `/pbi n` or `/card n` (restarts included); the rest under '-'. */
export function byCard(rows: SessionRow[]): CardRow[] {
  const m = new Map<string, CardRow>();
  for (const r of rows) {
    const k = r.card ?? '-';
    const c = m.get(k) ?? { card: k, sessions: 0, calls: 0, usd: 0, models: [] };
    c.sessions++;
    c.calls += r.calls;
    c.usd += r.usd;
    c.models = [...new Set([...c.models, ...r.models])];
    m.set(k, c);
  }
  return [...m.values()].sort((a, b) => b.usd - a.usd);
}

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
        card: cardOf(f),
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

/** A session file brings its <sid>/subagents along. */
const withSubagents = (paths: string[]): string[] =>
  paths.flatMap(p => {
    const sub = join(p.replace(/\.jsonl$/, ''), 'subagents');
    return p.endsWith('.jsonl') && existsSync(sub) ? [p, sub] : [p];
  });

/** Usage per phase, each session matched only against its own card's markers. */
export function byPhase(paths: string[], events: string): Record<string, Usage> {
  const out: Record<string, Usage> = {};
  for (const f of paths.flatMap(sessionFiles)) {
    const sub = join(dirname(f), basename(f, '.jsonl'), 'subagents');
    const calls = loadCalls(existsSync(sub) ? [f, sub] : [f]);
    const s = summarize(calls, loadPhases(events, cardOf(f)));
    for (const [phase, u] of Object.entries(s.byPhase)) add(out, phase, u);
  }
  return out;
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
        : 'usage: tokens.ts <path…> [--events f] [--by-session|--by-card] [--json]',
    );
    process.exit(1);
  }
  if (args.includes('--by-card')) {
    const rows = byCard(bySession(paths));
    if (json) console.log(JSON.stringify(rows, null, 2));
    else {
      console.log(
        `${'card'.padEnd(6)}${'usd'.padStart(9)}${'sess'.padStart(6)}${'calls'.padStart(7)}  models`,
      );
      for (const r of rows)
        console.log(
          `${r.card.padEnd(6)}${r.usd.toFixed(2).padStart(9)}${String(r.sessions).padStart(6)}${String(r.calls).padStart(7)}  ${r.models.join(', ')}`,
        );
    }
    process.exit(0);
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
          `${r.start.padEnd(18)}${r.usd.toFixed(2).padStart(9)}${String(r.calls).padStart(7)}  ${r.project} · ${r.session.slice(0, 8)} · #${r.card ?? '-'} · ${r.models.join(', ')}`,
        );
    }
    process.exit(0);
  }
  const s = summarize(loadCalls(withSubagents(paths)), []);
  if (events) s.byPhase = byPhase(paths, events);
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
