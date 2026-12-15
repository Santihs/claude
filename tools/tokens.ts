// Token meter: sums Claude Code transcript usage per model and, with --events, per /card phase.
// Usage: bun tools/tokens.ts <transcript.jsonl|dir…> [--events <events.jsonl>] [--json]
// Spec: docs/specs/2026-12-15-tokens.md
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export type Usage = {
  calls: number;
  input: number;
  cacheWrite: number;
  cacheRead: number;
  output: number;
};
export type Call = { id: string; ts: number; model: string; usage: Usage };
export type Window = { phase: string; start: number; end: number };
export type Summary = { byModel: Record<string, Usage>; byPhase: Record<string, Usage> };

function jsonlFiles(path: string): string[] {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path).flatMap(name => {
    const p = join(path, name);
    if (statSync(p).isDirectory()) return jsonlFiles(p);
    return name.endsWith('.jsonl') ? [p] : [];
  });
}

function lines(file: string): unknown[] {
  return readFileSync(file, 'utf8')
    .split('\n')
    .flatMap(l => {
      try {
        return l.trim() ? [JSON.parse(l) as unknown] : [];
      } catch {
        return [];
      }
    });
}

const num = (v: unknown): number => (typeof v === 'number' ? v : 0);

export function loadCalls(paths: string[]): Call[] {
  const seen = new Map<string, Call>();
  for (const file of paths.flatMap(jsonlFiles)) {
    for (const raw of lines(file)) {
      const e = raw as { type?: string; timestamp?: string; message?: Record<string, unknown> };
      const u = e.message?.usage as Record<string, unknown> | undefined;
      const id = e.message?.id;
      if (e.type !== 'assistant' || !u || typeof id !== 'string' || seen.has(id)) continue;
      seen.set(id, {
        id,
        ts: Date.parse(e.timestamp ?? '') || 0,
        model: String(e.message?.model ?? 'unknown'),
        usage: {
          calls: 1,
          input: num(u.input_tokens),
          cacheWrite: num(u.cache_creation_input_tokens),
          cacheRead: num(u.cache_read_input_tokens),
          output: num(u.output_tokens),
        },
      });
    }
  }
  return [...seen.values()];
}

export function loadPhases(eventsFile: string): Window[] {
  const out: Window[] = [];
  const open = new Map<string, number>();
  for (const raw of lines(eventsFile)) {
    const e = raw as { ts?: string; event?: string; data?: { phase?: string; state?: string } };
    const phase = e.data?.phase;
    const ts = Date.parse(e.ts ?? '');
    if (e.event !== 'phase' || !phase || Number.isNaN(ts)) continue;
    if (e.data?.state === 'start') open.set(phase, ts);
    else if (e.data?.state === 'end' && open.has(phase)) {
      out.push({ phase, start: open.get(phase) ?? ts, end: ts });
      open.delete(phase);
    }
  }
  for (const [phase, start] of open) out.push({ phase, start, end: Number.POSITIVE_INFINITY });
  return out;
}

function add(into: Record<string, Usage>, key: string, u: Usage): void {
  const t = (into[key] ??= { calls: 0, input: 0, cacheWrite: 0, cacheRead: 0, output: 0 });
  t.calls += u.calls;
  t.input += u.input;
  t.cacheWrite += u.cacheWrite;
  t.cacheRead += u.cacheRead;
  t.output += u.output;
}

export function summarize(calls: Call[], windows: Window[]): Summary {
  const s: Summary = { byModel: {}, byPhase: {} };
  for (const c of calls) {
    add(s.byModel, c.model, c.usage);
    if (windows.length === 0) continue;
    const w = windows.find(x => c.ts >= x.start && c.ts <= x.end);
    add(s.byPhase, w?.phase ?? 'other', c.usage);
  }
  return s;
}

function table(title: string, rows: Record<string, Usage>): string {
  const head = `${title.padEnd(22)}${['calls', 'input', 'cacheW', 'cacheR', 'output'].map(h => h.padStart(11)).join('')}`;
  const body = Object.entries(rows).map(
    ([k, u]) =>
      `${k.padEnd(22)}${[u.calls, u.input, u.cacheWrite, u.cacheRead, u.output].map(n => String(n).padStart(11)).join('')}`,
  );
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
        : 'usage: tokens.ts <path…> [--events f] [--json]',
    );
    process.exit(1);
  }
  const s = summarize(loadCalls(paths), events ? loadPhases(events) : []);
  if (json) console.log(JSON.stringify(s, null, 2));
  else {
    console.log(table('model', s.byModel));
    if (Object.keys(s.byPhase).length) console.log(`\n${table('phase', s.byPhase)}`);
  }
}
