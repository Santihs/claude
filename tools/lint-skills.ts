// L1 eval: static checks for skills and agents. Fails CI on broken instructions.
// - frontmatter has name (== folder for skills) and a description of 40–1024 chars
// - every harness path a skill names exists: `$HOME/.claude/harness/<p>` → repo <p>
// - every skill-local path (./x, references/, scripts/, assets/) exists next to SKILL.md
// - --project <repo>: lint <repo>/.claude/skills and agents, and every backticked repo path (a/b.ext) must exist
// Usage: bun tools/lint-skills.ts [repo] | bun tools/lint-skills.ts --project <repo>
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export type Issue = { file: string; problem: string };

export function frontmatter(text: string): Record<string, string> | null {
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return null;
  const out: Record<string, string> = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^(\w[\w-]*):\s*(.*)$/);
    if (kv) out[kv[1]] = kv[2].trim();
  }
  return out;
}

const HARNESS_PATH = /\$HOME\/\.claude\/harness\/([\w./-]+)/g;
const REPO_PATH = /`([\w.-]+\/[\w./-]*\.\w+)`/g;
const LOCAL_PATH = /`((?:\.\/|references\/|scripts\/|assets\/)[\w./-]+)`/g;

function checkMd(
  file: string,
  kind: 'skill' | 'agent',
  repo: string,
  folder?: string,
  projectRoot?: string,
): Issue[] {
  const issues: Issue[] = [];
  const text = readFileSync(file, 'utf8');
  const fm = frontmatter(text);
  if (!fm) return [{ file, problem: 'missing frontmatter' }];
  if (!fm.name) issues.push({ file, problem: 'frontmatter has no name' });
  if (kind === 'skill' && folder && fm.name !== folder)
    issues.push({ file, problem: `name "${fm.name}" does not match folder "${folder}"` });
  const d = fm.description ?? '';
  if (d.length < 40 || d.length > 1024)
    issues.push({
      file,
      problem: `description length ${d.length} (want 40–1024, say what and when)`,
    });
  for (const [, p] of text.matchAll(HARNESS_PATH))
    if (!existsSync(join(repo, p)))
      issues.push({ file, problem: `harness path does not exist: ${p}` });
  if (kind === 'skill')
    for (const [, p] of text.matchAll(LOCAL_PATH))
      if (!existsSync(join(file, '..', p)))
        issues.push({ file, problem: `skill file does not exist: ${p}` });
  if (projectRoot)
    for (const [, p] of text.matchAll(REPO_PATH))
      if (!/^(references|scripts|assets)\//.test(p) && !existsSync(join(projectRoot, p)))
        issues.push({ file, problem: `repo path does not exist: ${p}` });
  return issues;
}

export function lint(repo: string, project = false): Issue[] {
  const issues: Issue[] = [];
  const base = project ? join(repo, '.claude') : repo;
  const root = project ? repo : undefined;
  const skills = join(base, 'skills');
  if (existsSync(skills))
    for (const name of readdirSync(skills)) {
      const f = join(skills, name, 'SKILL.md');
      if (!existsSync(f)) issues.push({ file: join(skills, name), problem: 'no SKILL.md' });
      else issues.push(...checkMd(f, 'skill', repo, name, root));
    }
  const agents = join(base, 'agents');
  if (existsSync(agents))
    for (const n of readdirSync(agents).filter(x => x.endsWith('.md')))
      issues.push(...checkMd(join(agents, n), 'agent', repo, undefined, root));
  return issues;
}

if (import.meta.main) {
  const project = process.argv.includes('--project');
  const repo = resolve(process.argv.filter(a => !a.startsWith('--'))[2] ?? '.');
  const issues = lint(repo, project);
  for (const i of issues) console.error(`${i.file}: ${i.problem}`);
  console.log(issues.length ? `${issues.length} issue(s)` : 'skills and agents ok');
  process.exit(issues.length ? 1 : 0);
}
