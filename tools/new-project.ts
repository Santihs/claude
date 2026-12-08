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
import { basename, dirname, join, relative, resolve } from 'node:path';

const TEMPLATE = resolve(import.meta.dir, '..', 'templates', 'project');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

export function scaffold(
  target: string,
  name = basename(resolve(target)),
): { created: string[]; kept: string[] } {
  const created: string[] = [];
  const kept: string[] = [];
  for (const src of walk(TEMPLATE)) {
    const rel = relative(TEMPLATE, src);
    const dst = join(target, rel);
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
  return { created, kept };
}

if (import.meta.main) {
  const target = process.argv[2];
  if (!target) {
    console.error('usage: bun tools/new-project.ts <repo-dir> [--name <name>]');
    process.exit(1);
  }
  const i = process.argv.indexOf('--name');
  const { created, kept } = scaffold(target, i > 0 ? process.argv[i + 1] : undefined);
  for (const c of created) console.log(`created ${c}`);
  for (const k of kept) console.log(`kept    ${k} (exists)`);
  console.log('next: git config core.hooksPath .githooks && fill the {{...}} placeholders');
}
