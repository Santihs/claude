// Tests for pbi-audit.ts — run: node --test .claude/hooks/pbi-audit.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const AUDIT = join(dirname(fileURLToPath(import.meta.url)), 'pbi-audit.ts');
const dir = mkdtempSync(join(tmpdir(), 'pbi-audit-'));
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));

const t = (s: number) => new Date(Date.UTC(2026, 11, 2, 3, 0, s)).toISOString();
const phase = (s: number, p: string, state: string, pbi = '31') => ({
  ts: t(s),
  event: 'phase',
  data: { pbi, phase: p, state },
});
const bash = (s: number, command: string) => ({ ts: t(s), event: 'bash', data: { command } });
const tool = (s: number, name: string, extra = {}) => ({
  ts: t(s),
  event: 'tool',
  data: { tool: name, ...extra },
});

function audit(events: object[]): { violations: string[]; phases: Record<string, number> } {
  const log = join(dir, `${Math.random()}.jsonl`);
  writeFileSync(log, events.map(e => JSON.stringify(e)).join('\n') + '\n');
  const r = spawnSync(process.execPath, [AUDIT, '31', '--json', '--log', log], {
    encoding: 'utf8',
  });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

const clean = [
  phase(0, 'gate', 'start'),
  phase(5, 'gate', 'end'),
  phase(5, 'plan', 'start'),
  tool(10, 'EnterPlanMode'),
  tool(20, 'Write', { file: '/home/x/.claude-work/plans/p.md' }),
  tool(140, 'ExitPlanMode'),
  phase(141, 'plan', 'end'),
  phase(141, 'test-first', 'start'),
  bash(142, 'git fetch -q && git switch -c test/31-x origin/dev'),
];

test('a run in the right order has no violations and reports phase durations', () => {
  const r = audit(clean);
  assert.deepEqual(r.violations, []);
  assert.equal(r.phases.gate, 5);
  assert.equal(r.phases.plan, 136);
});

test('branch created before the plan is approved is a violation', () => {
  const r = audit([
    phase(0, 'gate', 'start'),
    bash(2, 'git switch -c test/31-x origin/dev'),
    ...clean.slice(1, -1),
  ]);
  assert.ok(
    r.violations.some(v => /branch created before plan approval/.test(v)),
    r.violations.join('\n'),
  );
});

test('plan approved within seconds of being shown is flagged', () => {
  const r = audit([
    phase(0, 'gate', 'start'),
    phase(1, 'plan', 'start'),
    tool(3, 'Write', { file: '/home/x/.claude-work/plans/p.md' }),
    tool(8, 'ExitPlanMode'),
    phase(8, 'plan', 'end'),
  ]);
  assert.ok(
    r.violations.some(v => /plan approved 5 s after/.test(v)),
    r.violations.join('\n'),
  );
});

test('a skipped mandatory phase is a violation', () => {
  const r = audit([
    phase(0, 'gate', 'start'),
    phase(1, 'gate', 'end'),
    phase(1, 'implement', 'start'),
  ]);
  assert.ok(
    r.violations.some(v => /phase plan never started/.test(v)),
    r.violations.join('\n'),
  );
});

test('only the last run counts; earlier unfinished runs are reported as abandoned', () => {
  const shifted = clean.map((e: any) => ({
    ...e,
    ts: new Date(Date.parse(e.ts) + 300_000).toISOString(),
  }));
  const r: any = audit([
    phase(0, 'gate', 'start'),
    phase(1, 'plan', 'start'),
    bash(2, 'git switch -c old'),
    ...shifted,
  ]);
  assert.deepEqual(r.violations, []);
  assert.equal(r.abandoned, 1);
});

const tests = (s: number, passed: number, failed: number) => ({
  ts: t(s),
  event: 'tests',
  data: { passed, failed },
});

test('recording a baseline before the suite is green is a violation', () => {
  const r = audit([
    ...clean,
    bash(155, 'UPDATE_BASELINE=1 docker compose exec -T app php artisan test --filter=X'),
    tests(155, 3, 6),
  ]);
  assert.ok(
    r.violations.some(v => /baseline recorded while tests were red/.test(v)),
    r.violations.join('\n'),
  );
});

test("recording a baseline from a green run is fine, even after a 'No baseline' red", () => {
  const r = audit([
    ...clean,
    tests(150, 8, 1),
    bash(155, 'UPDATE_BASELINE=1 docker compose exec -T app php artisan test --filter=X'),
    tests(155, 9, 0),
  ]);
  assert.deepEqual(r.violations, []);
});

test('committing before the review phase ends is a violation', () => {
  const r = audit([
    ...clean,
    phase(150, 'review', 'start'),
    bash(155, "git add . && git commit -m 'feat: x'"),
    phase(170, 'review', 'end'),
  ]);
  assert.ok(
    r.violations.some(v => /commit before the review finished/.test(v)),
    r.violations.join('\n'),
  );
});

test('committing after the review ends is fine', () => {
  const r = audit([
    ...clean,
    phase(150, 'review', 'start'),
    phase(170, 'review', 'end'),
    bash(175, "git commit -m 'feat: x'"),
  ]);
  assert.deepEqual(r.violations, []);
});

test('without --log it reads every daily file in the log dir, in date order (plus legacy events.jsonl)', () => {
  const logDir = join(dir, 'daily');
  mkdirSync(logDir);
  const lines = (evs: object[]) => evs.map(e => JSON.stringify(e)).join('\n') + '\n';
  // the run starts on day 1 and is approved on day 2 (crossing midnight UTC)
  writeFileSync(join(logDir, 'events.jsonl'), '');
  writeFileSync(join(logDir, 'events-2026-12-01.jsonl'), lines(clean.slice(0, 5)));
  writeFileSync(join(logDir, 'events-2026-12-02.jsonl'), lines(clean.slice(5)));
  const r = spawnSync(process.execPath, [AUDIT, '31', '--json'], {
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_LOG_DIR: logDir },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).violations, []);
  assert.equal(JSON.parse(r.stdout).phases.plan, 136);
});

test('events of other PBIs are ignored', () => {
  const r = audit([
    ...clean,
    phase(150, 'gate', 'start', '32'),
    bash(151, 'git switch -c test/32-x'),
  ]);
  assert.deepEqual(r.violations, []);
});

test("the audit run from a worktree reads the main checkout's log (#67)", async () => {
  const { repoWithWorktree } = await import('./_fixtures.ts');
  const { main, wt } = repoWithWorktree('pbi-audit-wt-');
  mkdirSync(join(main, '.claude', 'logs'), { recursive: true });
  writeFileSync(
    join(main, '.claude', 'logs', 'events-2026-12-02.jsonl'),
    clean.map(e => JSON.stringify(e)).join('\n') + '\n',
  );
  const env: Record<string, string | undefined> = { ...process.env, CLAUDE_PROJECT_DIR: wt };
  delete env.CLAUDE_LOG_DIR;
  const r = spawnSync(process.execPath, [AUDIT, '31', '--json'], {
    cwd: wt,
    env,
    encoding: 'utf8',
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).phases.plan, 136);
});

// ---- 2026-12-13: parallel sessions share one log ----
const sbash = (s: number, sid: string, command: string) => ({
  ts: t(s),
  session_id: sid,
  event: 'bash',
  data: { command },
});
const mark = (s: number, sid: string, n: string, p: string, st: string) => [
  phase(s, p, st, n),
  sbash(s, sid, `bun ~/.claude/harness/hooks/log-event.ts phase ${n} ${p} ${st}`),
];

test("#4 another session's card does not end the run or leak its events", () => {
  const r = audit([
    ...mark(0, 'A', '31', 'gate', 'start'),
    ...mark(5, 'A', '31', 'gate', 'end'),
    ...mark(6, 'B', '82', 'gate', 'start'), // parallel session
    ...mark(7, 'A', '31', 'plan', 'start'),
    sbash(8, 'B', 'git switch -c feat/82-x origin/dev'), // B's branch, before A's plan
    ...mark(150, 'A', '31', 'plan', 'end'),
    sbash(151, 'A', 'git switch -c test/31-x origin/dev'),
  ]);
  assert.deepEqual(r.violations, []);
  assert.equal(r.phases.gate, 5);
  assert.equal(r.phases.plan, 143);
});

test("#4 a new card's gate in the same session still ends the run", () => {
  const r = audit([
    ...mark(0, 'A', '31', 'gate', 'start'),
    ...mark(5, 'A', '31', 'gate', 'end'),
    ...mark(6, 'A', '40', 'gate', 'start'),
    sbash(8, 'A', 'git switch -c feat/40-x origin/dev'),
  ]);
  assert.deepEqual(r.violations, []);
});
