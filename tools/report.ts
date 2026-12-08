// Telemetry report from the event logs written by hooks/log-event.ts (.claude/logs/events-*.jsonl).
// Usage: bun tools/report.ts [repo] [--days 7]   → markdown on stdout
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export type Ev = { ts: string; session_id: string; branch: string; event: string; data: any };

export function load(logDir: string, sinceMs: number): Ev[] {
  if (!existsSync(logDir)) return [];
  return readdirSync(logDir)
    .filter(f => f.endsWith('.jsonl'))
    .flatMap(f => readFileSync(join(logDir, f), 'utf8').split('\n'))
    .filter(Boolean)
    .flatMap(l => {
      try {
        return [JSON.parse(l) as Ev];
      } catch {
        return [];
      }
    })
    .filter(e => Date.parse(e.ts) >= sinceMs)
    .sort((a, b) => a.ts.localeCompare(b.ts));
}

const count = <T>(xs: T[], key: (x: T) => string) =>
  xs.reduce<Record<string, number>>((m, x) => ((m[key(x)] = (m[key(x)] ?? 0) + 1), m), {});
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : '—');

export type Summary = {
  sessions: number;
  prompts: number;
  corrections: number;
  tools: Record<string, number>;
  failures: number;
  tests: { runs: number; red: number };
  gate: { runs: number; blocked: number };
  cards: Record<string, Record<string, number>>; // card → phase → minutes
};

export function summarize(evs: Ev[]): Summary {
  const prompts = evs.filter(e => e.event === 'prompt');
  const tests = evs.filter(e => e.event === 'tests');
  const gate = evs.filter(e => e.event === 'gate');
  const cards: Summary['cards'] = {};
  const open: Record<string, number> = {};
  for (const e of evs.filter(x => x.event === 'phase')) {
    const key = `${e.data.card ?? e.data.pbi ?? e.data.n}:${e.data.phase}`;
    if (e.data.state === 'start') open[key] = Date.parse(e.ts);
    else if (e.data.state === 'end' && open[key] !== undefined) {
      const card = String(e.data.card ?? e.data.pbi ?? e.data.n);
      cards[card] ??= {};
      cards[card][e.data.phase] =
        (cards[card][e.data.phase] ?? 0) + (Date.parse(e.ts) - open[key]) / 60000;
      delete open[key];
    }
  }
  return {
    sessions: new Set(evs.map(e => e.session_id).filter(Boolean)).size,
    prompts: prompts.length,
    corrections: prompts.filter(e => e.data.correction).length,
    tools: count(
      evs.filter(e => e.event === 'tool' || e.event === 'bash'),
      e => (e.event === 'bash' ? 'Bash' : String(e.data.tool)),
    ),
    failures: evs.filter(e => e.event === 'failure').length,
    tests: { runs: tests.length, red: tests.filter(e => (e.data.failed ?? 0) > 0).length },
    gate: { runs: gate.length, blocked: gate.filter(e => e.data.ok === false).length },
    cards,
  };
}

export function render(s: Summary, days: number): string {
  const tools = Object.entries(s.tools)
    .sort((a, b) => b[1] - a[1])
    .map(([t, n]) => `| ${t} | ${n} |`)
    .join('\n');
  const cards = Object.entries(s.cards)
    .map(([c, ph]) => {
      const total = Object.values(ph).reduce((a, b) => a + b, 0);
      const parts = Object.entries(ph)
        .map(([p, m]) => `${p} ${m.toFixed(0)}m`)
        .join(', ');
      return `| ${c} | ${total.toFixed(0)} | ${parts} |`;
    })
    .join('\n');
  return [
    `# Harness report — last ${days} days`,
    '',
    `| Metric | Value |`,
    `|---|---|`,
    `| Sessions | ${s.sessions} |`,
    `| Prompts | ${s.prompts} |`,
    `| Corrections (user said no/wrong/again) | ${s.corrections} (${pct(s.corrections, s.prompts)}) |`,
    `| Failed tool calls | ${s.failures} |`,
    `| Test runs red | ${s.tests.red}/${s.tests.runs} |`,
    `| PR gate blocked | ${s.gate.blocked}/${s.gate.runs} |`,
    '',
    '## Tool calls',
    '| Tool | Calls |',
    '|---|---|',
    tools || '| — | 0 |',
    '',
    '## Cards (minutes per phase)',
    '| Card | Total | Phases |',
    '|---|---|---|',
    cards || '| — | 0 | |',
    '',
    'Watch: corrections rate (instructions unclear?), gate blocks (tests run too late?), long phases.',
  ].join('\n');
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--days');
  const days = i >= 0 ? Number(args[i + 1]) : 7;
  const repo = resolve(args.find((a, k) => !a.startsWith('--') && args[k - 1] !== '--days') ?? '.');
  console.log(
    render(summarize(load(join(repo, '.claude', 'logs'), Date.now() - days * 86400000)), days),
  );
}
