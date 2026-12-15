import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadCalls, loadPhases, summarize } from './tokens.ts';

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
    cacheRead: 1000,
    output: 100,
  });
  expect(s.byModel.sonnet).toEqual({
    calls: 2,
    input: 4,
    cacheWrite: 20,
    cacheRead: 0,
    output: 70,
  });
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
