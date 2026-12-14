// Tests for log-event.ts — run: node --test .claude/hooks/log-event.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOOK = join(dirname(fileURLToPath(import.meta.url)), 'log-event.ts');
const dir = mkdtempSync(join(tmpdir(), 'log-event-'));
const logDir = join(dir, 'logs');
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));

function hook(payload: unknown, args: string[] = []) {
  return spawnSync(process.execPath, [HOOK, ...args], {
    input: typeof payload === 'string' ? payload : JSON.stringify(payload),
    env: { ...process.env, CLAUDE_PROJECT_DIR: dir, CLAUDE_LOG_DIR: logDir },
    encoding: 'utf8',
  });
}

const today = () => new Date().toISOString().slice(0, 10);
const events = () =>
  readFileSync(join(logDir, `events-${today()}.jsonl`), 'utf8')
    .trim()
    .split('\n')
    .map(l => JSON.parse(l));
const last = (event: string) =>
  events()
    .filter(e => e.event === event)
    .at(-1);

test('bash command result is logged with exit code', () => {
  hook({
    hook_event_name: 'PostToolUse',
    session_id: 's1',
    tool_name: 'Bash',
    tool_input: { command: 'git status' },
    tool_response: { stdout: 'ok', exit_code: 0 },
  });
  const e = last('bash');
  assert.equal(e.session_id, 's1');
  assert.equal(e.data.command, 'git status');
  assert.ok(e.ts);
});

test('artisan test output is parsed into passed/failed counts', () => {
  hook({
    hook_event_name: 'PostToolUse',
    session_id: 's1',
    tool_name: 'Bash',
    tool_input: { command: 'docker compose exec -T app php artisan test' },
    tool_response: { stdout: '  Tests:    2 failed, 47 passed (200 assertions)\n' },
  });
  const e = last('tests');
  assert.deepEqual([e.data.passed, e.data.failed], [47, 2]);
});

test('user prompts are logged and likely corrections flagged', () => {
  hook({
    hook_event_name: 'UserPromptSubmit',
    session_id: 's1',
    prompt: 'ojo tienes q mover el PBI a in progress',
  });
  assert.equal(last('prompt').data.correction, true);
  hook({ hook_event_name: 'UserPromptSubmit', session_id: 's1', prompt: 'go crea el PR' });
  assert.equal(last('prompt').data.correction, false);
});

test('phase markers from the CLI are logged', () => {
  hook('', ['phase', '31', 'plan', 'start']);
  assert.deepEqual(last('phase').data, { pbi: '31', phase: 'plan', state: 'start' });
});

test('stop events are logged', () => {
  hook({ hook_event_name: 'Stop', session_id: 's1' });
  assert.equal(last('stop').session_id, 's1');
});

test('non-Bash tools are logged by name and target, without content', () => {
  hook({
    hook_event_name: 'PostToolUse',
    session_id: 's1',
    tool_name: 'mcp__claude_ai_Trello__trelloWriteCard',
    tool_input: {
      action: 'move',
      cardId: 'ari:card/1',
      listId: 'ari:list/2',
      desc: 'x'.repeat(5000),
    },
  });
  const t = last('tool');
  assert.equal(t.data.tool, 'mcp__claude_ai_Trello__trelloWriteCard');
  assert.equal(t.data.action, 'move');
  assert.ok(JSON.stringify(t).length < 1000, 'no large content in the log');

  hook({
    hook_event_name: 'PostToolUse',
    session_id: 's1',
    tool_name: 'Edit',
    tool_input: { file_path: '/repo/tests/X.php', old_string: 'a', new_string: 'b' },
  });
  assert.equal(last('tool').data.file, '/repo/tests/X.php');
});

test('failed tool calls are logged with the error', () => {
  hook({
    hook_event_name: 'PostToolUseFailure',
    session_id: 's1',
    tool_name: 'Bash',
    tool_input: { command: 'git push origin dev' },
    error: 'Blocked by guard-git',
  });
  const f = last('failure');
  assert.equal(f.data.tool, 'Bash');
  assert.equal(f.data.command, 'git push origin dev');
  assert.match(f.data.error, /guard-git/);
});

test('events go to one file per UTC day: events-YYYY-MM-DD.jsonl', () => {
  hook({ hook_event_name: 'Stop', session_id: 'day' });
  assert.equal(last('stop').session_id, 'day');
  assert.equal(last('stop').ts.slice(0, 10), today());
});

test('secrets in commands and prompts are redacted before writing', () => {
  const v = ['fake', 'value'].join('-'); // built at runtime: no literal secret for scanners
  hook({
    hook_event_name: 'PostToolUse',
    session_id: 's1',
    tool_name: 'Bash',
    tool_input: { command: `DB_PASSWORD=${v} php artisan migrate` },
    tool_response: { stdout: '' },
  });
  assert.equal(last('bash').data.command, 'DB_PASSWORD=*** php artisan migrate');
  hook({
    hook_event_name: 'UserPromptSubmit',
    session_id: 's1',
    prompt: `usa este token: GH_TOKEN=${v}`,
  });
  assert.ok(!JSON.stringify(last('prompt')).includes(v));
});

test('never blocks, even with garbage input', () => {
  assert.equal(hook('not json').status, 0);
});

test("an event logged from a worktree lands in the main checkout's log, not the worktree's (#67)", async () => {
  const { repoWithWorktree } = await import('./_fixtures.ts');
  const { existsSync } = await import('node:fs');
  const { main, wt } = repoWithWorktree('log-event-wt-');
  const env: Record<string, string | undefined> = { ...process.env, CLAUDE_PROJECT_DIR: wt };
  delete env.CLAUDE_LOG_DIR;
  const r = spawnSync(process.execPath, [HOOK, 'phase', '67', 'gate', 'start'], {
    cwd: wt,
    env,
    encoding: 'utf8',
  });
  assert.equal(r.status, 0, r.stderr);
  const file = join(main, '.claude', 'logs', `events-${today()}.jsonl`);
  assert.ok(existsSync(file), 'log written in the main checkout');
  assert.ok(!existsSync(join(wt, '.claude', 'logs')), 'no log in the worktree');
  const e = readFileSync(file, 'utf8')
    .trim()
    .split('\n')
    .map(l => JSON.parse(l))
    .at(-1);
  assert.equal(e.data.pbi, '67');
  assert.equal(e.branch, 'infra/67-x', "the branch is still the worktree's");
});

test('#1 a green test run records the working-tree fingerprint so test-gate can reuse it', async () => {
  const { repoWithWorktree } = await import('./_fixtures.ts');
  const { worktreeTree } = await import('./_dirs.ts');
  const { wt } = repoWithWorktree('log-event-tree-');
  spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({
      hook_event_name: 'PostToolUse',
      session_id: 's1',
      cwd: wt,
      tool_name: 'Bash',
      tool_input: { command: 'sh scripts/test-worktree.sh 67' },
      tool_response: { stdout: '  Tests:    5 passed (9 assertions)' },
    }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: wt, CLAUDE_LOG_DIR: logDir },
    encoding: 'utf8',
  });
  const e = last('tests');
  assert.equal(e.data.passed, 5);
  assert.equal(e.data.tree, worktreeTree(wt));
});
