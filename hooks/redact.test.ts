// Tests for redact() in _events.ts — run: node --test .claude/hooks/redact.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { redact } from './_events.ts';

// Fake values built at runtime so secret scanners (GitGuardian) don't flag test fixtures.
const V = ['fake', 'value'].join('-');

const cases: [string, string][] = [
  [`DB_PASSWORD=${V} php artisan migrate`, 'DB_PASSWORD=*** php artisan migrate'],
  [`export GH_TOKEN=${V} && gh pr list`, 'export GH_TOKEN=*** && gh pr list'],
  [`curl -H 'Authorization: Bearer ${V}' https://api`, "curl -H 'Authorization: ***' https://api"],
  [`curl -H "authorization: Basic ${V}" x`, 'curl -H "authorization: ***" x'],
  [`mysql --password=${V} -u root`, 'mysql --password=*** -u root'],
  [`psql --password ${V} -U x`, 'psql --password *** -U x'],
  [`{"api_key":"${V}","name":"x"}`, '{"api_key":"***","name":"x"}'],
  [`ANTHROPIC_API_KEY=${V} claude`, 'ANTHROPIC_API_KEY=*** claude'],
  [`JWT_SECRET: ${V}`, 'JWT_SECRET: ***'],
  ['git status && ls -la', 'git status && ls -la'],
  ['passwordless login docs', 'passwordless login docs'],
];

for (const [input, expected] of cases) {
  test(`redacts: ${input.slice(0, 40)}`, () => assert.equal(redact(input), expected));
}

test('the key list lives in secret-keys.json so new keys are added there, not in code', () => {
  const list = JSON.parse(
    readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'secret-keys.json'), 'utf8'),
  );
  assert.ok(
    Array.isArray(list.keys) && list.keys.includes('password') && list.keys.includes('token'),
  );
});
