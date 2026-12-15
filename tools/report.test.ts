import { expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { load, render, summarize } from './report.ts';

const ev = (ts: string, event: string, data: object, session_id = 's1') =>
  JSON.stringify({ ts, session_id, branch: 'feat/1-x', event, data });

test('summarizes prompts, corrections, tools, tests, gate and phase minutes', () => {
  const d = mkdtempSync(join(tmpdir(), 'report-'));
  writeFileSync(
    join(d, 'events-2026-12-01.jsonl'),
    [
      ev('2026-12-01T10:00:00Z', 'prompt', { correction: false }),
      ev('2026-12-01T10:01:00Z', 'prompt', { correction: true }),
      ev('2026-12-01T10:02:00Z', 'phase', { card: 7, phase: 'plan', state: 'start' }),
      ev('2026-12-01T10:12:00Z', 'phase', { card: 7, phase: 'plan', state: 'end' }),
      ev('2026-12-01T10:13:00Z', 'tool', { tool: 'Edit' }),
      ev('2026-12-01T10:14:00Z', 'bash', { command: 'bun test' }),
      ev('2026-12-01T10:15:00Z', 'tests', { failed: 1 }),
      ev('2026-12-01T10:16:00Z', 'gate', { ok: false }, 's2'),
      'not json',
    ].join('\n'),
  );
  const s = summarize(load(d, 0));
  expect(s.sessions).toBe(2);
  expect(s.corrections).toBe(1);
  expect(s.tools).toEqual({ Edit: 1, Bash: 1 });
  expect(s.tests).toEqual({ runs: 1, red: 1 });
  expect(s.gate).toEqual({ runs: 1, blocked: 1 });
  expect(s.cards['7'].plan).toBe(10);
  expect(render(s, 7)).toContain('| Corrections (user said no/wrong/again) | 1 (50%) |');
});

test('tokens: total and per-model USD, fixed context, cost per card via its sessions', () => {
  const tok = (sid: string, usd: number, model: string, first: number) =>
    ev(
      '2026-12-01T11:00:00Z',
      'tokens',
      { usd, firstContext: first, byModel: { [model]: { calls: 2, output: 10 } } },
      sid,
    );
  const d = mkdtempSync(join(tmpdir(), 'report-tok-'));
  writeFileSync(
    join(d, 'events-2026-12-01.jsonl'),
    [
      ev('2026-12-01T10:02:00Z', 'phase', { card: 7, phase: 'plan', state: 'start' }, 'a'),
      ev('2026-12-01T10:03:00Z', 'phase', { card: 7, phase: 'implement', state: 'start' }, 'b'),
      tok('a', 1.5, 'claude-opus-5-5', 40000),
      tok('b', 0.5, 'claude-sonnet-5-5', 30000),
      tok('c', 2, 'claude-opus-5-5', 50000),
    ].join('\n'),
  );
  const s = summarize(load(d, 0));
  expect(s.tokens.usd).toBeCloseTo(4, 6);
  expect(s.tokens.sessions).toBe(3);
  expect(s.tokens.byModel['claude-opus-5-5']).toEqual({ calls: 4, output: 20 });
  expect(s.tokens.firstContext).toBe(40000);
  expect(s.tokens.cards['7']).toBeCloseTo(2, 6);
  const out = render(s, 7);
  expect(out).toContain('| Spend (list-price USD) | 4.00 |');
  expect(out).toContain('| 7 | 2.00 |');
});
