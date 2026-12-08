// Claude Code status line (port of statusline-command.sh): user:dir/ (branch*) · model · ctx% · 5h% · wk%
// Reads the status JSON on stdin. Bun, no deps, Linux/macOS/Windows.
import { spawnSync } from 'node:child_process';
import { basename } from 'node:path';
import { userInfo } from 'node:os';

type Status = {
  cwd?: string;
  workspace?: { current_dir?: string };
  model?: { display_name?: string; id?: string };
  context_window?: { used_percentage?: number };
  rate_limits?: {
    five_hour?: { used_percentage?: number };
    seven_day?: { used_percentage?: number };
  };
};

const E = '\x1b[';
const c = (code: string, s: string) => `${E}${code}m${s}${E}0m`;
const dot = c('2', '·');
const pctColor = (p: number) => (p >= 80 ? '38;5;203' : p >= 50 ? '38;5;179' : '38;5;108');
const pct = (v: number | undefined, unit: string) =>
  v === undefined || v === null
    ? ''
    : ` ${dot} ${c(pctColor(Math.round(v)), `${Math.round(v)}%${unit}`)}`;

function git(cwd: string, args: string[]): { ok: boolean; out: string } {
  const r = spawnSync('git', ['-C', cwd, '--no-optional-locks', ...args], { encoding: 'utf8' });
  return { ok: r.status === 0, out: (r.stdout ?? '').trim() };
}

export function branchPart(cwd: string): string {
  const b = git(cwd, ['branch', '--show-current']);
  if (!b.ok || !b.out) return '';
  const dirty =
    !git(cwd, ['diff', '--quiet']).ok || !git(cwd, ['diff', '--cached', '--quiet']).ok ? '*' : '';
  return ` ${c('38;5;136', `(${b.out}${dirty})`)}`;
}

export function render(s: Status, user = userInfo().username): string {
  const cwd = s.workspace?.current_dir ?? s.cwd ?? process.cwd();
  const model = (s.model?.display_name ?? s.model?.id ?? 'model').replace(/^Claude /, '');
  return (
    `${c('38;5;70', user)}${c('38;5;110', `:${basename(cwd)}/`)}${branchPart(cwd)}${c('2', ' ·')} ${c('2', model)}` +
    pct(s.context_window?.used_percentage, 'ctx') +
    pct(s.rate_limits?.five_hour?.used_percentage, '5h') +
    pct(s.rate_limits?.seven_day?.used_percentage, 'wk')
  );
}

if (import.meta.main) {
  let input: Status = {};
  try {
    input = JSON.parse(await Bun.stdin.text());
  } catch {
    /* empty or bad input: defaults */
  }
  console.log(render(input));
}
