import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { lint } from './lint-skills.ts';

const desc = 'Does a thing end to end. Use when the user asks for the thing.';

test('flags name mismatch, short description and missing paths', () => {
  const d = mkdtempSync(join(tmpdir(), 'lintsk-'));
  mkdirSync(join(d, 'skills', 'good'), { recursive: true });
  mkdirSync(join(d, 'skills', 'bad'), { recursive: true });
  writeFileSync(
    join(d, 'skills', 'good', 'SKILL.md'),
    `---\nname: good\ndescription: ${desc}\n---\nbody`,
  );
  writeFileSync(
    join(d, 'skills', 'bad', 'SKILL.md'),
    '---\nname: other\ndescription: short\n---\nrun `references/x.md` and bun "$HOME/.claude/harness/hooks/nope.ts"',
  );
  const problems = lint(d).map(i => i.problem);
  expect(problems).toHaveLength(4);
  expect(problems.join('\n')).toContain('does not match folder');
  expect(problems.join('\n')).toContain('hooks/nope.ts');
  expect(problems.join('\n')).toContain('references/x.md');
});

test('this repo passes', () => {
  expect(lint(resolve(import.meta.dir, '..'))).toEqual([]);
});
