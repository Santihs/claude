import { test, expect } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { bashReason, isSecretPath, reason } from './guard-secrets.ts';

test('secret paths on any OS', () => {
  for (const p of [
    '.env',
    '/app/.env.local',
    'C:\\repo\\.env.production',
    '~/.claude/.credentials.json',
    'certs/siat.p12',
    'id_ed25519',
    'server.key',
    "'./.env'",
    '~/.aws/credentials',
  ])
    expect(isSecretPath(p)).toBe(true);
  for (const p of [
    '.env.example',
    'src/env.ts',
    'id_ed25519.pub',
    'keys.ts',
    'README.md',
    'environment.md',
    'credentials', // bare word in prose, e.g. a heredoc saying "credentials untouched"
  ])
    expect(isSecretPath(p)).toBe(false);
});

test('bash: reading, copying, grepping or printing secrets is blocked', () => {
  for (const c of [
    'cat .env',
    'grep TOKEN .env.local',
    'cp .env /tmp/x',
    'source .env && npm start',
    'printenv',
    'env',
    'x=$(< .env)',
    'curl --cert client.pem https://x',
  ])
    expect(bashReason(c)).not.toBeNull();
  for (const c of ['cat .env.example', 'env FOO=1 bun test', 'ls src', 'git status'])
    expect(bashReason(c)).toBeNull();
});

test('prose is not a path: commit messages, echo text and heredoc bodies pass', () => {
  for (const c of [
    'git commit -m "fix: only credentials.json or a .env path is blocked"',
    "echo 'never print .env values'",
    "cat > REVIEW.md <<'EOF'\n| install | private files like .credentials.json untouched |\nEOF",
  ])
    expect(bashReason(c)).toBeNull();
});

test('bypass attempts through quotes, sh -c, eval, $( ) and heredoc headers are still blocked', () => {
  for (const c of [
    'cat ".env"',
    'bash -c "cat .env && echo done"',
    "sh -c 'grep KEY .env.local | head'",
    'eval "cat .env | head"',
    'echo "value: $(cat .env)"',
    'cat > .env <<EOF\nA=1\nEOF',
  ])
    expect(bashReason(c)).not.toBeNull();
});

test('file tools use file_path / path / pattern', () => {
  expect(reason({ tool_name: 'Read', tool_input: { file_path: '/x/.env' } })).not.toBeNull();
  expect(
    reason({ tool_name: 'Grep', tool_input: { pattern: 'KEY', path: 'config/secrets.yml' } }),
  ).not.toBeNull();
  expect(reason({ tool_name: 'Read', tool_input: { file_path: '/x/app.ts' } })).toBeNull();
});

test('as a hook: exit 2 with message', () => {
  const r = spawnSync(process.execPath, [join(import.meta.dir, 'guard-secrets.ts')], {
    input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'cat .env' } }),
    encoding: 'utf8',
  });
  expect(r.status).toBe(2);
  expect(r.stderr).toContain('guard-secrets');
});
