import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const HOOK = join(import.meta.dir, 'token-meter.ts');

const call = (id: string, model: string, output: number) =>
  JSON.stringify({
    type: 'assistant',
    timestamp: '2026-12-15T10:00:00Z',
    message: {
      id,
      model,
      usage: {
        input_tokens: 1,
        cache_creation_input_tokens: 100,
        cache_read_input_tokens: 0,
        output_tokens: output,
      },
    },
  });

function run(payload: unknown) {
  const dir = mkdtempSync(join(tmpdir(), 'token-meter-'));
  const logDir = join(dir, 'logs');
  const r = spawnSync(process.execPath, [HOOK], {
    input:
      typeof payload === 'function'
        ? (payload as (d: string) => string)(dir)
        : JSON.stringify(payload),
    env: { ...process.env, CLAUDE_PROJECT_DIR: dir, CLAUDE_LOG_DIR: logDir },
    encoding: 'utf8',
  });
  const files = (() => {
    try {
      return readdirSync(logDir).filter(f => f.endsWith('.jsonl'));
    } catch {
      return [];
    }
  })();
  const events = files.flatMap(f =>
    readFileSync(join(logDir, f), 'utf8')
      .trim()
      .split('\n')
      .map(l => JSON.parse(l)),
  );
  return { r, events };
}

test('logs a tokens event with USD, first context and subagent calls, prints nothing', () => {
  const { r, events } = run((dir: string) => {
    const t = join(dir, 's1.jsonl');
    writeFileSync(
      t,
      [call('m1', 'claude-sonnet-5-5', 1000), call('m1', 'claude-sonnet-5-5', 1000)].join('\n'),
    );
    mkdirSync(join(dir, 's1', 'subagents'), { recursive: true });
    writeFileSync(join(dir, 's1', 'subagents', 'a.jsonl'), call('m2', 'claude-haiku-5-5', 2000));
    return JSON.stringify({
      hook_event_name: 'SessionEnd',
      session_id: 's1',
      transcript_path: t,
      reason: 'exit',
    });
  });
  expect(r.status).toBe(0);
  expect(r.stdout).toBe('');
  const e = events.find(x => x.event === 'tokens');
  expect(e.session_id).toBe('s1');
  expect(e.data.byModel['claude-sonnet-5-5'].calls).toBe(1);
  expect(e.data.byModel['claude-haiku-5-5'].output).toBe(2000);
  expect(e.data.firstContext).toBe(101);
  expect(e.data.usd).toBeGreaterThan(0);
});

test('missing transcript or bad stdin: exit 0, no event', () => {
  expect(run({ session_id: 's', transcript_path: '/nope.jsonl' }).events).toEqual([]);
  const bad = run('not json');
  expect(bad.r.status).toBe(0);
  expect(bad.events).toEqual([]);
});

test('log dir gets a .gitignore so metrics never reach git', () => {
  const dir = mkdtempSync(join(tmpdir(), 'token-meter-ign-'));
  const logDir = join(dir, 'logs');
  const t = join(dir, 's.jsonl');
  writeFileSync(t, call('m1', 'claude-opus-5-5', 1));
  spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ session_id: 's', transcript_path: t }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: dir, CLAUDE_LOG_DIR: logDir },
    encoding: 'utf8',
  });
  expect(readFileSync(join(logDir, '.gitignore'), 'utf8')).toBe('*\n');
});
