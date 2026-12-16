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

export function scaffold(
  target: string,
  name = basename(resolve(target)),
): { created: string[]; kept: string[]; skipped: string[] } {
  const created: string[] = [];
  const kept: string[] = [];
  const skipped: string[] = [];
  const own = hasOwnConvention(target);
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
  for (const k of skipped) console.log(`skipped ${k} (repo has its own release/commit convention)`);
  console.log('next: git config core.hooksPath .githooks && fill the {{...}} placeholders');
}
