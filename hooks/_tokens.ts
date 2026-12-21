// Token usage of Claude Code transcripts: per model, per /card phase, and in USD at list prices.
// Shared by hooks/token-meter.ts (SessionEnd) and tools/tokens.ts (CLI). Spec: docs/specs/2026-12-15-tokens.md
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export type Usage = {
  calls: number;
  input: number;
  cacheWrite: number; // all cache writes (5m + 1h)
  cacheWrite1h: number; // part of cacheWrite written to the 1-hour cache
  cacheRead: number;
  output: number;
};
export type Call = { id: string; ts: number; model: string; usage: Usage };
export type Window = { phase: string; start: number; end: number };
export type Summary = { byModel: Record<string, Usage>; byPhase: Record<string, Usage> };

// USD per million tokens, from platform.claude.com/docs/en/about-claude/pricing (checked 2026-12-21).
// Haiku 5.5 uses the ≤100k-prompt rates; longer prompts cost 5x, so Haiku cost is a lower bound.
type Price = { input: number; write5m: number; write1h: number; read: number; output: number };
const PRICES: [RegExp, Price][] = [
  [/opus-5-[56]/, { input: 4, write5m: 5, write1h: 8, read: 0.2, output: 20 }],
  [/sonnet-5-[56]/, { input: 2, write5m: 2.5, write1h: 4, read: 0.1, output: 10 }],
  [/haiku-5-5/, { input: 0.1, write5m: 0.125, write1h: 0.2, read: 0.01, output: 0.5 }],
];

export const emptyUsage = (): Usage => ({
  calls: 0,
  input: 0,
  cacheWrite: 0,
  cacheWrite1h: 0,
  cacheRead: 0,
  output: 0,
});

/** List-price USD of the usage, or null when the model has no known price. */
export function usd(model: string, u: Usage): number | null {
  const p = PRICES.find(([re]) => re.test(model))?.[1];
  if (!p) return null;
  const w5 = u.cacheWrite - u.cacheWrite1h;
  return (
    (u.input * p.input +
      w5 * p.write5m +
      u.cacheWrite1h * p.write1h +
      u.cacheRead * p.read +
      u.output * p.output) /
    1e6
  );
}

function jsonlFiles(path: string): string[] {
  let st;
  try {
    st = statSync(path);
  } catch {
    return [];
  }
  if (!st.isDirectory()) return path.endsWith('.jsonl') ? [path] : [];
  return readdirSync(path).flatMap(name => jsonlFiles(join(path, name)));
}

const num = (v: unknown): number => (typeof v === 'number' ? v : 0);

function parse(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

/** Assistant API calls in the transcripts, once per message id (one entry per content block in the log). */
export function loadCalls(paths: string[]): Call[] {
  const seen = new Map<string, Call>();
  for (const file of paths.flatMap(jsonlFiles)) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line.includes('"usage"')) continue; // cheap skip: most lines are not API calls
      const e = parse(line) as {
        type?: string;
        timestamp?: string;
        message?: Record<string, unknown>;
      } | null;
      const u = e?.message?.usage as Record<string, unknown> | undefined;
      const id = e?.message?.id;
      if (e?.type !== 'assistant' || !u || typeof id !== 'string' || seen.has(id)) continue;
      const model = String(e.message?.model ?? 'unknown');
      if (model === '<synthetic>') continue; // client-made message, no API call
      const cc = u.cache_creation as Record<string, unknown> | undefined;
      seen.set(id, {
        id,
        ts: Date.parse(e.timestamp ?? '') || 0,
        model,
        usage: {
          calls: 1,
          input: num(u.input_tokens),
          cacheWrite: num(u.cache_creation_input_tokens),
          cacheWrite1h: num(cc?.ephemeral_1h_input_tokens),
          cacheRead: num(u.cache_read_input_tokens),
          output: num(u.output_tokens),
        },
      });
    }
  }
  return [...seen.values()].sort((a, b) => a.ts - b.ts);
}

/** Phase windows from log-event `phase start|end` lines; an unended phase runs to the end. */
export function loadPhases(eventsFile: string, card?: string | null): Window[] {
  const out: Window[] = [];
  const open = new Map<string, number>();
  for (const line of readFileSync(eventsFile, 'utf8').split('\n')) {
    const e = parse(line) as {
      ts?: string;
      event?: string;
      data?: { pbi?: string; phase?: string; state?: string };
    } | null;
    // parallel sessions share the log: another card's markers are not ours
    if (card && e?.data?.pbi && String(e.data.pbi) !== card) continue;
    const phase = e?.data?.phase;
    const ts = Date.parse(e?.ts ?? '');
    if (e?.event !== 'phase' || !phase || Number.isNaN(ts)) continue;
    if (e.data?.state === 'start') open.set(phase, ts);
    else if (e.data?.state === 'end' && open.has(phase)) {
      out.push({ phase, start: open.get(phase) ?? ts, end: ts });
      open.delete(phase);
    }
  }
  for (const [phase, start] of open) out.push({ phase, start, end: Number.POSITIVE_INFINITY });
  return out;
}

export function add(into: Record<string, Usage>, key: string, u: Usage): void {
  const t = (into[key] ??= emptyUsage());
  t.calls += u.calls;
  t.input += u.input;
  t.cacheWrite += u.cacheWrite;
  t.cacheWrite1h += u.cacheWrite1h;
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

/** USD of a by-model summary; unpriced models are listed, not guessed. */
export function totalUsd(byModel: Record<string, Usage>): { usd: number; unpriced: string[] } {
  let total = 0;
  const unpriced: string[] = [];
  for (const [m, u] of Object.entries(byModel)) {
    const v = usd(m, u);
    if (v === null) unpriced.push(m);
    else total += v;
  }
  return { usd: total, unpriced };
}

/** Context size of the first call: the fixed tax (system prompt, tools, skills, CLAUDE.md) of a session. */
export const firstContext = (calls: Call[]): number => {
  const u = calls[0]?.usage;
  return u ? u.input + u.cacheWrite + u.cacheRead : 0;
};
