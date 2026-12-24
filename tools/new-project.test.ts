import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { scaffold } from './new-project.ts';

test('creates template files with the project name and never overwrites', () => {
  const d = mkdtempSync(join(tmpdir(), 'newproj-'));
  writeFileSync(join(d, 'REVIEW.md'), 'mine');
  const r = scaffold(d, 'demo');
  expect(r.created).toContain('CLAUDE.md');
  expect(r.created).toContain(join('.claude', 'harness.json'));
  expect(r.kept).toEqual(['REVIEW.md']);
  expect(r.created).toContain('.release-it.js');
  expect(readFileSync(join(d, 'CLAUDE.md'), 'utf8')).toStartWith('# demo');
  expect(readFileSync(join(d, 'REVIEW.md'), 'utf8')).toBe('mine');
});

test('a repo with its own release/commit convention keeps it: no personal .release-it.js or commit-msg hook', () => {
  for (const own of [
    '.release-it.cjs',
    '.release-it.json',
    'commitlint.config.js',
    '.husky/commit-msg',
  ]) {
    const d = mkdtempSync(join(tmpdir(), 'newproj-team-'));
    if (own.startsWith('.husky')) mkdirSync(join(d, '.husky'), { recursive: true });
    writeFileSync(join(d, own), 'team');
    const r = scaffold(d, 'team');
    expect(r.created).not.toContain('.release-it.js');
    expect(r.created.some(c => c.startsWith('.githooks'))).toBe(false);
    expect(r.skipped.length).toBeGreaterThan(0);
    expect(existsSync(join(d, '.release-it.js'))).toBe(false);
    expect(r.created).toContain('CLAUDE.md');
  }
});

const REVIEW_YML = join('.github', 'workflows', 'claude-review.yml');
const SECURITY_MD = join('docs', 'SECURITY.md');
const repo = () => mkdtempSync(join(tmpdir(), 'newproj-sec-'));
const put = (d: string, rel: string, text: string) => {
  mkdirSync(dirname(join(d, rel)), { recursive: true });
  writeFileSync(join(d, rel), text);
};
const read = (d: string, rel: string) => readFileSync(join(d, rel), 'utf8');

test('adds a short threat-model template with the project name and placeholders', () => {
  const d = repo();
  expect(scaffold(d, 'demo').created).toContain(SECURITY_MD);
  const doc = read(d, SECURITY_MD);
  expect(doc).toStartWith('# demo');
  for (const section of ['What we protect', 'Trust boundaries', 'Who can do what', 'Out of scope'])
    expect(doc).toContain(`## ${section}`);
  expect(doc).toContain('{{');
  expect(doc.trimEnd().split('\n').length).toBeLessThan(30);
});

test('adds the Claude review workflow: generic, documented secret, same permissions and pinning', () => {
  const d = repo();
  expect(scaffold(d, 'demo').created).toContain(REVIEW_YML);
  const yml = read(d, REVIEW_YML);
  const own = readFileSync(join(import.meta.dir, '..', REVIEW_YML), 'utf8');
  const permissions = (s: string) =>
    /\n {4}permissions:\r?\n((?: {6}.*\r?\n)+)/.exec(s)?.[1]?.replaceAll('\r', '');
  const uses = (s: string) => [...s.matchAll(/uses: (\S+)/g)].map(m => m[1]);
  expect(permissions(yml)).toBeDefined();
  expect(permissions(yml)).toBe(permissions(own));
  expect(uses(yml)).toEqual(uses(own));
  expect(yml).toMatch(/^#.*CLAUDE_CODE_OAUTH_TOKEN/m);
  expect(yml).not.toMatch(/agents\/reviewer\.md|global\/CLAUDE\.md|harness/);
});

test('keeps an existing SECURITY.md and review workflow, also on a second run', () => {
  const d = repo();
  put(d, SECURITY_MD, 'mine');
  put(d, REVIEW_YML, 'mine');
  const r = scaffold(d, 'demo');
  expect(r.kept).toContain(SECURITY_MD);
  expect(r.kept).toContain(REVIEW_YML);
  expect(read(d, SECURITY_MD)).toBe('mine');
  expect(read(d, REVIEW_YML)).toBe('mine');

  const fresh = repo();
  scaffold(fresh, 'demo');
  const again = scaffold(fresh, 'demo');
  expect(again.created).toEqual([]);
  expect(again.kept).toContain(REVIEW_YML);
});

test('a repo that already runs claude-code-action in any workflow gets no review workflow', () => {
  for (const [file, uses] of [
    ['claude.yml', '      - uses: anthropics/claude-code-action@v1'],
    ['ai.yaml', '        uses: "anthropics/claude-code-action@0123abc" # pinned'],
  ] as const) {
    const d = repo();
    put(d, join('.github', 'workflows', file), `jobs:\n  a:\n    steps:\n${uses}\n`);
    const r = scaffold(d, 'demo');
    expect(r.skipped).toContain(REVIEW_YML);
    expect(existsSync(join(d, REVIEW_YML))).toBe(false);
    expect(r.created).toContain(SECURITY_MD);
  }
});

test('other workflows and a commented-out claude-code-action step do not block the review workflow', () => {
  const d = repo();
  put(d, join('.github', 'workflows', 'ci.yml'), '# uses: anthropics/claude-code-action@v1\n');
  mkdirSync(join(d, '.github', 'workflows', 'dir.yml'));
  expect(scaffold(d, 'demo').created).toContain(REVIEW_YML);
});
