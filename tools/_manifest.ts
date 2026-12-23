// What the harness installs and where. Shared by install.ts and sync.ts.
// Target = Claude config dirs: $CLAUDE_CONFIG_DIR, else ~/.claude plus harness-installed ~/.claude-* (claudeDirs).
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, sep } from 'node:path';

export const claudeDir = (): string => process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude');
export const LEDGER = join('harness', 'manifest.json');
/**
 * Config dirs to install into: $CLAUDE_CONFIG_DIR alone when set; else ~/.claude plus every ~/.claude-*
 * the harness was already installed in (e.g. ~/.claude-work), so a second account never falls behind.
 */
export function claudeDirs(home = homedir(), env = process.env.CLAUDE_CONFIG_DIR): string[] {
  if (env) return [env];
  const extra = readdirSync(home)
    .filter(d => d.startsWith('.claude-') && existsSync(join(home, d, LEDGER)))
    .sort()
    .map(d => join(home, d));
  return [join(home, '.claude'), ...extra];
}
/** settings.json keys the harness owns (objects merged, arrays unioned). */
export const SETTINGS_KEYS = [
  'hooks',
  'statusLine',
  'permissions',
  'enabledPlugins',
  'extraKnownMarketplaces',
  'outputStyle',
  'modelSettings',
];

export type Entry = { src: string; dst: string }; // src relative to repo, dst relative to claude dir

const toPosix = (p: string) => p.split(sep).join('/');

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const isTest = (f: string) => /\.test\.ts$|_fixtures\.ts$/.test(f);

/** Every file copied by install (settings.json is merged separately, not listed). */
export function entries(repo: string): Entry[] {
  const rel = (p: string) => toPosix(relative(repo, p));
  const out: Entry[] = [];
  for (const f of walk(join(repo, 'hooks')).filter(p => !isTest(p)))
    out.push({ src: rel(f), dst: `harness/${rel(f)}` });
  for (const f of walk(join(repo, 'statusline')).filter(p => !isTest(p)))
    out.push({ src: rel(f), dst: `harness/${rel(f)}` });
  for (const f of walk(join(repo, 'skills'))) out.push({ src: rel(f), dst: rel(f) });
  for (const f of walk(join(repo, 'agents'))) out.push({ src: rel(f), dst: rel(f) });
  if (existsSync(join(repo, 'global', 'CLAUDE.md')))
    out.push({ src: 'global/CLAUDE.md', dst: 'CLAUDE.md' });
  return out.sort((a, b) => a.dst.localeCompare(b.dst));
}

export const hash = (file: string): string | null =>
  existsSync(file)
    ? createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 16)
    : null;

/** {{CLAUDE_DIR}} in settings → absolute claude dir with forward slashes (works in sh and on Windows). */
export const expand = (text: string, dir: string): string =>
  text.replaceAll('{{CLAUDE_DIR}}', toPosix(dir));

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

type HookGroup = { hooks: { command?: string }[] } & Json;
type Hooks = Record<string, HookGroup[]>;

/** Harness hooks are replaced (so removed ones disappear); hooks added by other tools stay. */
function mergeHooks(current: Hooks = {}, harness: Hooks): Hooks {
  const out: Hooks = {};
  for (const event of new Set([...Object.keys(harness), ...Object.keys(current)])) {
    const foreign = (current[event] ?? []).flatMap(group => {
      const hooks = group.hooks.filter(h => !h.command?.includes('/harness/hooks/'));
      return hooks.length ? [{ ...group, hooks }] : [];
    });
    const groups = [...(harness[event] ?? []), ...foreign];
    if (groups.length) out[event] = groups;
  }
  return out;
}

/** Merge harness keys into the user's settings: objects deep-merged, arrays unioned, rest of the file kept. */
export function mergeSettings(current: Json, harness: Json): Json {
  const merge = (a: unknown, b: unknown): unknown => {
    if (Array.isArray(a) && Array.isArray(b)) {
      const seen = new Set(a.map(x => JSON.stringify(x)));
      return [...a, ...b.filter(x => !seen.has(JSON.stringify(x)))];
    }
    if (isObj(a) && isObj(b)) {
      const out: Json = { ...a };
      for (const [k, v] of Object.entries(b)) out[k] = k in a ? merge(a[k], v) : v;
      return out;
    }
    return b;
  };
  const out: Json = { ...current };
  for (const k of SETTINGS_KEYS)
    if (k in harness)
      out[k] =
        k === 'hooks'
          ? mergeHooks(current[k] as Hooks | undefined, harness[k] as Hooks)
          : k === 'statusLine'
            ? harness[k]
            : merge(current[k], harness[k]);
  return out;
}
