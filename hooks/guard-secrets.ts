// PreToolUse hook (Read, Edit, Write, Grep, Glob, Bash): the agent never reads or prints secrets.
// Blocks paths to .env files (not .env.example/.sample/.template), credentials, private keys and certificates,
// and `printenv` / bare `env`. Exit 2 = block; stderr is shown to Claude. Bun or Node ≥ 22.18, no deps.
import { basename } from 'node:path';
import { readStdin } from './_events.ts';

const SAFE_ENV = /^\.env\.(example|sample|template|dist)$/i;
const SECRET_NAMES: RegExp[] = [
  /^\.env$/i,
  /^\.env\..+$/i,
  /\.env$/i,
  /^\.credentials\.json$/i,
  /^credentials(\.json)?$/i,
  /^secrets?\.(json|ya?ml|toml)$/i,
  /\.(pem|key|p12|pfx|jks|keystore)$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)$/i,
  /^\.(netrc|pgpass|npmrc)$/i,
];

/** True when a path (any OS separator, quotes stripped) names a secret file. */
export function isSecretPath(p: string): boolean {
  const name = basename(p.replace(/^['"]|['"]$/g, '').replace(/\\/g, '/'));
  if (!name || SAFE_ENV.test(name)) return false;
  return SECRET_NAMES.some(re => re.test(name));
}

/** Reason to block a Bash command, or null. */
export function bashReason(command: string): string | null {
  for (const seg of command.split(/&&|\|\||;|\||\n/)) {
    const tokens = seg.trim().split(/\s+/).filter(Boolean);
    if (tokens[0] === 'printenv' || (tokens[0] === 'env' && tokens.length === 1))
      return 'printing environment variables';
    for (const t of tokens) {
      for (const part of t.split(/[=<>()$`"']/))
        if (isSecretPath(part)) return `touches secret file ${part}`;
    }
  }
  return null;
}

type Input = { tool_name?: string; tool_input?: Record<string, unknown> };

export function reason(input: Input): string | null {
  const ti = input.tool_input ?? {};
  if (input.tool_name === 'Bash') return bashReason(String(ti.command ?? ''));
  for (const key of ['file_path', 'path', 'pattern', 'notebook_path']) {
    const v = ti[key];
    if (typeof v === 'string' && isSecretPath(v)) return `${input.tool_name} on secret file ${v}`;
  }
  return null;
}

if (import.meta.main) {
  readStdin(raw => {
    let input: Input = {};
    try {
      input = JSON.parse(raw);
    } catch {
      process.exit(0);
    }
    const why = reason(input);
    if (why) {
      process.stderr.write(
        `Blocked by guard-secrets: ${why}. Secrets are never read or printed; use .env.example or ask the human.\n`,
      );
      process.exit(2);
    }
    process.exit(0);
  });
}
