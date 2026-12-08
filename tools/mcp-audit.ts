// Audit MCP servers and plugins: what runs, from where, and what looks risky.
// Sources: ~/.claude.json (user + per-project mcpServers), ./.mcp.json, ~/.claude/settings.json (plugins, marketplaces).
// Usage: bun tools/mcp-audit.ts   → exit 1 when there are findings.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

type Server = { type?: string; command?: string; args?: string[]; url?: string };
export type Finding = { name: string; issue: string };

export const TRUSTED_MARKETPLACE_OWNERS = [
  'anthropics',
  'AgriciDaniel',
  'JuliusBrussee',
  'warpdotdev',
];

const RUNNERS = new Set(['npx', 'bunx', 'uvx', 'pnpx', 'pnpm', 'yarn']);

/** Package spec without a version (`foo`, `@scope/foo`) or with @latest. */
const unpinned = (spec: string): boolean => {
  const at = spec.lastIndexOf('@');
  return at <= 0 || spec.endsWith('@latest');
};

export function auditServer(name: string, s: Server): Finding[] {
  const out: Finding[] = [];
  if (s.url) {
    if (!s.url.startsWith('https://') && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(s.url))
      out.push({ name, issue: `remote server over plain http: ${s.url}` });
    return out;
  }
  const cmd = s.command ?? '';
  if (RUNNERS.has(cmd)) {
    const pkg = (s.args ?? []).find(a => !a.startsWith('-'));
    if (pkg && unpinned(pkg))
      out.push({ name, issue: `${cmd} ${pkg} is not pinned to a version (supply-chain risk)` });
  }
  const env = JSON.stringify(s).match(/(token|key|secret|password)["']?\s*:\s*["'][^"'$]{8,}/i);
  if (env) out.push({ name, issue: 'literal secret in config; use an env var reference' });
  return out;
}

export function auditMarketplaces(m: Record<string, { source?: { repo?: string } }>): Finding[] {
  return Object.entries(m)
    .filter(([, v]) => !TRUSTED_MARKETPLACE_OWNERS.includes((v.source?.repo ?? '').split('/')[0]))
    .map(([k, v]) => ({
      name: k,
      issue: `marketplace from untrusted owner: ${v.source?.repo ?? '?'}`,
    }));
}

const readJson = (f: string): Record<string, any> =>
  existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {};

if (import.meta.main) {
  const user = readJson(join(homedir(), '.claude.json'));
  const servers: [string, Server][] = [
    ...Object.entries<Server>(user.mcpServers ?? {}),
    ...Object.entries<Record<string, any>>(user.projects ?? {}).flatMap(([p, v]) =>
      Object.entries<Server>(v.mcpServers ?? {}).map(
        ([n, s]) => [`${n} (${p})`, s] as [string, Server],
      ),
    ),
    ...Object.entries<Server>(readJson('.mcp.json').mcpServers ?? {}),
  ];
  const settings = readJson(
    join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'settings.json'),
  );
  for (const [n, s] of servers)
    console.log(`mcp  ${n}: ${s.url ?? [s.command, ...(s.args ?? [])].join(' ')}`);
  for (const p of Object.keys(settings.enabledPlugins ?? {})) console.log(`plugin  ${p}`);
  const findings = [
    ...servers.flatMap(([n, s]) => auditServer(n, s)),
    ...auditMarketplaces(settings.extraKnownMarketplaces ?? {}),
  ];
  for (const f of findings) console.error(`! ${f.name}: ${f.issue}`);
  console.log(findings.length ? `${findings.length} finding(s)` : 'no findings');
  process.exit(findings.length ? 1 : 0);
}
