// Context budget: instruction files the model loads every session must stay small.
// Usage: bun tools/context-budget.ts [root]   → exit 1 if any file is over its limit.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export const LIMITS: Array<{ test: RegExp; maxLines: number }> = [
  { test: /(^|\/)CLAUDE\.md$/, maxLines: 120 },
  { test: /(^|\/)SKILL\.md$/, maxLines: 250 },
  { test: /(^|\/)agents\/[^/]+\.md$/, maxLines: 120 },
];

const SKIP = new Set(["node_modules", ".git", "templates", "evals"]);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    if (SKIP.has(n)) return [];
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

export function check(root: string): Array<{ file: string; lines: number; max: number }> {
  if (!existsSync(root)) return [];
  const over = [];
  for (const f of walk(root)) {
    const rel = relative(root, f).split("\\").join("/");
    const rule = LIMITS.find((l) => l.test.test(rel));
    if (!rule) continue;
    const lines = readFileSync(f, "utf8").split("\n").length;
    if (lines > rule.maxLines) over.push({ file: rel, lines, max: rule.maxLines });
  }
  return over;
}

if (import.meta.main) {
  const over = check(process.argv[2] ?? process.cwd());
  for (const o of over) console.error(`over budget: ${o.file} ${o.lines} lines (max ${o.max})`);
  console.log(over.length ? `${over.length} file(s) over budget` : "context budget ok");
  process.exit(over.length ? 1 : 0);
}
