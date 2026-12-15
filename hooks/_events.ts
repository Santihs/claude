// Shared event writer for the metrics log: one file per UTC day, .claude/logs/events-YYYY-MM-DD.jsonl
// (gitignored; ISO date so sorting by name = sorting by date).
// One JSON object per line: { ts, session_id, branch, event, data }. Never throws.
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { mainCheckout } from './_dirs.ts';

export const projectDir = (): string => process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
// One log for every checkout (#67): a session in a linked worktree writes to the main checkout's .claude/logs,
// so pbi-audit and the retro see the whole run. Not a repo → the project dir, as before.
export const logDir = (): string =>
  process.env.CLAUDE_LOG_DIR ?? join(mainCheckout(projectDir()) ?? projectDir(), '.claude', 'logs');

/** All log files in date order: legacy events.jsonl first, then events-YYYY-MM-DD.jsonl. */
export function logFiles(dir = logDir()): string[] {
  if (!existsSync(dir)) return [];
  const daily = readdirSync(dir)
    .filter(f => /^events-\d{4}-\d{2}-\d{2}\.jsonl$/.test(f))
    .sort();
  return [...(existsSync(join(dir, 'events.jsonl')) ? ['events.jsonl'] : []), ...daily].map(f =>
    join(dir, f),
  );
}

function branch(): string {
  try {
    return execFileSync('git', ['symbolic-ref', '--quiet', '--short', 'HEAD'], {
      cwd: projectDir(),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

// ---- secret redaction (keys in secret-keys.json; add new ones there) ----
const SECRETS = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'secret-keys.json'), 'utf8'),
) as {
  keys: string[];
  headers: string[];
};
const esc = (k: string) => k.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
const NAME = `[A-Za-z0-9_.-]*(?:${SECRETS.keys.map(esc).join('|')})[A-Za-z0-9_.-]*`;
const RULES: [RegExp, string][] = [
  [new RegExp(`\\b(${SECRETS.headers.map(esc).join('|')})\\s*:\\s*[^'"\\n]+`, 'gi'), '$1: ***'], // Authorization: Bearer x
  [new RegExp(`("${NAME}"\\s*:\\s*")[^"]*(")`, 'gi'), '$1***$2'], // "api_key":"x"
  [new RegExp(`(--${NAME})(\\s+)(?!-)[^\\s'"]+`, 'gi'), '$1$2***'], // --password x
  [new RegExp(`\\b(${NAME})(\\s*[=:]\\s*)[^\\s'"&;|,}]+`, 'gi'), '$1$2***'], // KEY=x, KEY: x
];

/** Replaces secret values with *** before anything is written to the log. */
export function redact(text: string): string {
  return RULES.reduce((t, [re, to]) => t.replace(re, to), text);
}

export function logEvent(event: string, data: Record<string, unknown>, sessionId = ''): void {
  try {
    const dir = logDir();
    mkdirSync(dir, { recursive: true });
    // Keep the metrics out of git in every repo, whatever its own .gitignore says.
    const ignore = join(dir, '.gitignore');
    if (!existsSync(ignore)) writeFileSync(ignore, '*\n');
    const ts = new Date().toISOString();
    const line = {
      ts,
      session_id: sessionId,
      branch: branch(),
      event,
      data: JSON.parse(redact(JSON.stringify(data))),
    };
    appendFileSync(join(dir, `events-${ts.slice(0, 10)}.jsonl`), JSON.stringify(line) + '\n');
  } catch {
    // metrics must never break the session
  }
}

/** "Tests:    2 failed, 47 passed (200 assertions)" → { passed: 47, failed: 2 } */
export function parseTestSummary(output: string): { passed: number; failed: number } | null {
  const line = output
    .split('\n')
    .reverse()
    .find(l => /Tests:\s/.test(l));
  if (!line) return null;
  const n = (word: string) => Number(line.match(new RegExp(`(\\d+) ${word}`))?.[1] ?? 0);
  return { passed: n('passed'), failed: n('failed') };
}

export function readStdin(cb: (raw: string) => void): void {
  let input = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', c => (input += c));
  process.stdin.on('end', () => cb(input));
}
