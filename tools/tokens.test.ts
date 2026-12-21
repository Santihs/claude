import { usd } from '../hooks/_tokens.ts';
import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { byCard, byPhase, bySession, loadCalls, loadPhases, summarize } from './tokens.ts';

const call = (id: string, ts: string, model: string, input: number, output: number, read = 0) =>
  JSON.stringify({
    type: 'assistant',
    timestamp: ts,
    message: {
      id,
      model,
      usage: {
        input_tokens: input,
        output_tokens: output,
        cache_read_input_tokens: read,
        cache_creation_input_tokens: 10,
      },
    },
  });

function fixture(): string {
  const d = mkdtempSync(join(tmpdir(), 'tokens-'));
  mkdirSync(join(d, 's1', 'subagents'), { recursive: true });
  writeFileSync(
    join(d, 's1.jsonl'),
    [
      call('m1', '2026-12-01T10:01:00Z', 'opus', 5, 100, 1000),
      call('m1', '2026-12-01T10:01:00Z', 'opus', 5, 100, 1000), // same call, second content block
      JSON.stringify({ type: 'user', timestamp: '2026-12-01T10:02:00Z', message: {} }),
      'not json',
      JSON.stringify({
        type: 'assistant',
        timestamp: '2026-12-01T10:03:00Z',
        message: { id: 'x' },
      }),
      call('m2', '2026-12-01T10:20:00Z', 'sonnet', 3, 50),
      call('syn', '2026-12-01T10:21:00Z', '<synthetic>', 0, 0),
    ].join('\n'),
  );
  writeFileSync(
    join(d, 's1', 'subagents', 'a.jsonl'),
    call('m3', '2026-12-01T10:40:00Z', 'sonnet', 1, 20),
  );
  return d;
}

const phase = (ts: string, p: string, state: string) =>
  JSON.stringify({ ts, event: 'phase', data: { phase: p, state } });

test('dedupes by message id and sums per model across nested files', () => {
  const s = summarize(loadCalls([fixture()]), []);
  expect(s.byModel.opus).toEqual({
    calls: 1,
    input: 5,
    cacheWrite: 10,
    cacheWrite1h: 0,
    cacheRead: 1000,
    output: 100,
  });
  expect(s.byModel.sonnet).toEqual({
    calls: 2,
    input: 4,
    cacheWrite: 20,
    cacheWrite1h: 0,
    cacheRead: 0,
    output: 70,
  });
  expect(s.byModel['<synthetic>']).toBeUndefined();
  expect(s.byPhase).toEqual({});
});

test('assigns calls to phase windows by timestamp, open window runs to the end', () => {
  const d = fixture();
  const ev = join(d, 'events.jsonl');
  writeFileSync(
    ev,
    [
      phase('2026-12-01T10:00:00Z', 'plan', 'start'),
      phase('2026-12-01T10:10:00Z', 'plan', 'end'),
      phase('2026-12-01T10:30:00Z', 'review', 'start'),
      'bad',
    ].join('\n'),
  );
  const s = summarize(loadCalls([d]), loadPhases(ev));
  expect(s.byPhase.plan?.output).toBe(100);
  expect(s.byPhase.other?.output).toBe(50);
  expect(s.byPhase.review?.output).toBe(20);
});

test('missing path exits 1', () => {
  const r = Bun.spawnSync(['bun', join(import.meta.dir, 'tokens.ts'), join(tmpdir(), 'nope-xyz')]);
  expect(r.exitCode).toBe(1);
});

test('by session: one row per transcript, subagents folded in, most expensive first', () => {
  const root = mkdtempSync(join(tmpdir(), 'tokens-bys-'));
  const proj = join(root, 'C--repo');
  mkdirSync(join(proj, 'cheap', 'subagents'), { recursive: true });
  writeFileSync(
    join(proj, 'cheap.jsonl'),
    call('c1', '2026-12-01T09:00:00Z', 'claude-haiku-5-5', 1, 10),
  );
  writeFileSync(
    join(proj, 'cheap', 'subagents', 'a.jsonl'),
    call('c2', '2026-12-01T09:01:00Z', 'claude-haiku-5-5', 1, 10),
  );
  writeFileSync(
    join(proj, 'dear.jsonl'),
    call('d1', '2026-12-02T09:00:00Z', 'claude-opus-5-5', 1, 1000),
  );
  const rows = bySession([root]);
  expect(rows.map(r => r.session)).toEqual(['dear', 'cheap']);
  expect(rows[1]).toMatchObject({
    project: 'C--repo',
    calls: 2,
    models: ['haiku-5-5'],
    start: '2026-12-01 09:00',
  });
  expect(rows[0].usd).toBeGreaterThan(rows[1].usd);
});

test('--by-card: sessions grouped by their first /pbi or /card (restarts summed; no card → "-")', () => {
  const root = mkdtempSync(join(tmpdir(), 'tokens-card-'));
  const p = join(root, 'proj');
  mkdirSync(p);
  const user = (content: string) =>
    JSON.stringify({ type: 'user', message: { role: 'user', content } });
  const m = 'claude-sonnet-5-5';
  const files: Record<string, string[]> = {
    a: [user('C:/Program Files/Git/pbi 69'), call('a1', '2026-12-15T10:00:00Z', m, 100, 10)],
    b: [
      user(
        '<command-message>pbi</command-message>\n<command-name>/pbi</command-name>\n<command-args>69 https://trello.com/c/x</command-args>',
      ),
      call('b1', '2026-12-15T11:00:00Z', m, 100, 10),
    ],
    c: [user('/card #12'), user('/pbi 99'), call('c1', '2026-12-15T12:00:00Z', m, 100, 10)],
    e: [
      user('You are a worker started by Orca'),
      JSON.stringify({
        type: 'assistant',
        message: {
          content: [
            {
              type: 'tool_use',
              name: 'Skill',
              input: { skill: 'card-gate', args: 'start 107 https://x' },
            },
          ],
        },
      }),
      call('e1', '2026-12-15T14:00:00Z', m, 100, 10),
    ],
    d: [user('status report please'), call('d1', '2026-12-15T13:00:00Z', m, 100, 10)],
  };
  for (const [k, lines] of Object.entries(files))
    writeFileSync(join(p, `${k}.jsonl`), lines.join('\n'));
  const rows = byCard(bySession([root]));
  const by = Object.fromEntries(rows.map(r => [r.card, r]));
  expect(Object.keys(by).sort()).toEqual(['-', '107', '12', '69']);
  expect(by['69']!.sessions).toBe(2);
  expect(by['69']!.calls).toBe(2);
  expect(by['12']!.sessions).toBe(1);
  expect(by['-']!.sessions).toBe(1);
});

test('5.6 models are priced like the official table', () => {
  const u = {
    calls: 1,
    input: 1e6,
    cacheWrite: 2e6,
    cacheWrite1h: 1e6,
    cacheRead: 1e6,
    output: 1e6,
  };
  expect(usd('claude-opus-5-6', u)).toBeCloseTo(4 + 5 + 8 + 0.2 + 20);
  expect(usd('claude-sonnet-5-6', u)).toBeCloseTo(2 + 2.5 + 4 + 0.1 + 10);
});

test('parallel cards sharing one events log keep their own phases', () => {
  const d = mkdtempSync(join(tmpdir(), 'tokens-par-'));
  const session = (card: string, id: string, ts: string, output: number) =>
    writeFileSync(
      join(d, `s${card}.jsonl`),
      [
        JSON.stringify({ type: 'user', message: { role: 'user', content: `/pbi ${card}` } }),
        call(id, ts, 'opus', 1, output),
      ].join('\n'),
    );
  session('1', 'a', '2026-12-01T10:05:00Z', 100);
  session('2', 'b', '2026-12-01T10:06:00Z', 7);
  const ev = join(d, 'events.log');
  const mark = (ts: string, pbi: string, p: string) =>
    JSON.stringify({ ts, event: 'phase', data: { pbi, phase: p, state: 'start' } });
  writeFileSync(
    ev,
    [mark('2026-12-01T10:00:00Z', '1', 'plan'), mark('2026-12-01T10:01:00Z', '2', 'review')].join(
      '\n',
    ),
  );
  mkdirSync(join(d, 's1', 'subagents'), { recursive: true });
  writeFileSync(
    join(d, 's1', 'subagents', 'x.jsonl'),
    call('c', '2026-12-01T10:07:00Z', 'opus', 1, 3),
  );
  const cli = Bun.spawnSync([
    'bun',
    join(import.meta.dir, 'tokens.ts'),
    join(d, 's1.jsonl'),
    '--json',
  ]);
  expect(JSON.parse(cli.stdout.toString()).byModel.opus.output).toBe(103);
  const s = byPhase([d], ev);
  expect(s.plan?.output).toBe(103);
  expect(s.review?.output).toBe(7);
});
