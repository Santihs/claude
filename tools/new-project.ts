// Scaffold the harness project template into a repo. Never overwrites an existing file.
// Usage: bun tools/new-project.ts <repo-dir> [--name <name>]
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';

const TEMPLATE = resolve(import.meta.dir, '..', 'templates', 'project');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

// Personal release/commit convention ([@santihs] format). A repo that already has its own is a team repo:
// adding these would make two conflicting commit formats (parttime backend_gastro, 2026-12-15).
const CONVENTION = (rel: string) =>
  rel === '.release-it.js' || rel.startsWith(`.githooks${sep}`) || rel.startsWith('.githooks/');
const OWN_CONVENTION =
  /^(\.release-it\.(c|m)?(js|ts|json|ya?ml|toml)|\.release-it|commitlint\.config\.\w+|\.commitlintrc(\.\w+)?|\.czrc|\.husky|\.githooks)$/;

export function hasOwnConvention(target: string): boolean {
  return existsSync(target) && readdirSync(target).some(n => OWN_CONVENTION.test(n));
}

const WORKFLOWS = join('.github', 'workflows');
const REVIEW_WORKFLOW = join(WORKFLOWS, 'claude-review.yml');
// A `uses:` step, not a mention: commented-out lines do not count.
const CLAUDE_ACTION = /^\s*(-\s+)?uses:\s*["']?anthropics\/claude-code-action[@/]/m;

/** True when any workflow already runs claude-code-action: a second one would review each PR twice. */
export function hasClaudeAction(target: string): boolean {
  const dir = join(target, WORKFLOWS);
  return (
    existsSync(dir) &&
    readdirSync(dir, { withFileTypes: true }).some(
      f =>
        !f.isDirectory() &&
        /\.ya?ml$/.test(f.name) &&
        CLAUDE_ACTION.test(readFileSync(join(dir, f.name), 'utf8')),
    )
  );
}

export function scaffold(
  target: string,
  name = basename(resolve(target)),
): { created: string[]; kept: string[]; skipped: string[] } {
  const created: string[] = [];
  const kept: string[] = [];
  const skipped: string[] = [];
  const own = hasOwnConvention(target);
  const reviews = hasClaudeAction(target);
  for (const src of walk(TEMPLATE)) {
    const rel = relative(TEMPLATE, src);
    const dst = join(target, rel);
    if (own && CONVENTION(rel)) {
      skipped.push(rel);
      continue;
    }
    if (existsSync(dst)) {
      kept.push(rel);
      continue;
    }
    if (reviews && rel === REVIEW_WORKFLOW) {
      skipped.push(rel);
      continue;
    }
    mkdirSync(dirname(dst), { recursive: true });
    if (rel.endsWith('.md'))
      writeFileSync(dst, readFileSync(src, 'utf8').replaceAll('{{NAME}}', name));
    else copyFileSync(src, dst);
    created.push(rel);
  }
  return { created, kept, skipped };
}

if (import.meta.main) {
  const target = process.argv[2];
  if (!target) {
    console.error('usage: bun tools/new-project.ts <repo-dir> [--name <name>]');
    process.exit(1);
  }
  const i = process.argv.indexOf('--name');
  const { created, kept, skipped } = scaffold(target, i > 0 ? process.argv[i + 1] : undefined);
  for (const c of created) console.log(`created ${c}`);
  for (const k of kept) console.log(`kept    ${k} (exists)`);
  for (const k of skipped) {
    const why =
      k === REVIEW_WORKFLOW
        ? 'a workflow already uses claude-code-action'
        : 'repo has its own release/commit convention';
    console.log(`skipped ${k} (${why})`);
  }
  if (created.includes(REVIEW_WORKFLOW))
    console.log('next: add the CLAUDE_CODE_OAUTH_TOKEN secret for the review workflow');
  console.log('next: git config core.hooksPath .githooks && fill the {{...}} placeholders');
}
