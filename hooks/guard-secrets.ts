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
  /^credentials\.json$/i,
  /^secrets?\.(json|ya?ml|toml)$/i,
  /\.(pem|key|p12|pfx|jks|keystore)$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)$/i,
  /^\.(netrc|pgpass|npmrc)$/i,
];

/** True when a path (any OS separator, quotes stripped) names a secret file. */
export function isSecretPath(p: string): boolean {
  const name = basename(p.replace(/^['"]|['"]$/g, '').replace(/\\/g, '/'));
  if (!name || SAFE_ENV.test(name)) return false;
  // a bare word "credentials" is prose; as a path (~/.aws/credentials) it is the AWS secrets file
  if (name.toLowerCase() === 'credentials') return /[\\/]/.test(p);
  return SECRET_NAMES.some(re => re.test(name));
}

// Heredoc body (header line kept: `cat > .env <<EOF` still names .env).
const HEREDOC = /(<<-?\s*(['"]?)(\w+)\2[^\n]*\n)[\s\S]*?\n\s*\3[ \t]*(?=\n|$)/g;
// Quoted text with whitespace is prose (commit messages, echo text), not a path...
const QUOTED_PROSE = /"(?:[^"\\]|\\.)*\s(?:[^"\\]|\\.)*"|'[^']*\s[^']*'/g;
// ...unless it is code that runs: `sh -c "…"`, `eval "…"`, or a double quote holding $( ) or backticks.
const RUNS_CODE = /(?:\b(?:ba|z|da)?sh\s+-\w*c\s*|\beval\s+)$/;

/** Removes heredoc bodies and quoted prose so only real arguments are checked. */
export function stripProse(command: string): string {
  const noHeredoc = command.replace(HEREDOC, '$1');
  return noHeredoc.replace(QUOTED_PROSE, (m, offset: number) => {
    const before = noHeredoc.slice(0, offset);
    if (RUNS_CODE.test(before) || (m.startsWith('"') && /\$\(|`/.test(m))) return m;
    return '""';
  });
}

/** Reason to block a Bash command, or null. */
export function bashReason(command: string): string | null {
  for (const seg of stripProse(command).split(/&&|\|\||;|\||\n/)) {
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
