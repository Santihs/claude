import { test, expect } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { check } from "./context-budget.ts";

test("flags a CLAUDE.md over the limit, ignores other markdown", () => {
  const d = mkdtempSync(join(tmpdir(), "budget-"));
  writeFileSync(join(d, "CLAUDE.md"), "x\n".repeat(200));
  writeFileSync(join(d, "notes.md"), "x\n".repeat(999));
  mkdirSync(join(d, "skills", "a"), { recursive: true });
  writeFileSync(join(d, "skills", "a", "SKILL.md"), "ok\n");
  expect(check(d).map((o) => o.file)).toEqual(["CLAUDE.md"]);
});

test("this repo is within budget", () => {
  expect(check(resolve(import.meta.dir, ".."))).toEqual([]);
});
