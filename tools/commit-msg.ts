// commit-msg check: `[@santihs]: <type>: <description>` (types match .release-it.js sections).
// Run by .githooks/commit-msg; exported for tests.
import { readFileSync } from 'node:fs';

export const TYPES = ['feat', 'fix', 'ui', 'infra', 'refactor', 'perf', 'chore', 'docs', 'test'];
const HEADER = new RegExp(`^\\[@\\w+\\]:\\s(${TYPES.join('|')}):\\s\\S.*$`);

/** null = valid; otherwise the reason. Merge/revert/fixup messages are left to git. */
export function checkMessage(msg: string): string | null {
  const header = msg.split('\n').find(l => l.trim() && !l.startsWith('#')) ?? '';
  if (/^(Merge|Revert|fixup!|squash!)/.test(header)) return null;
  return HEADER.test(header)
    ? null
    : `bad commit header: "${header}"\nexpected: [@santihs]: <${TYPES.join('|')}>: <description>`;
}

if (import.meta.main) {
  const why = checkMessage(readFileSync(process.argv[2], 'utf8'));
  if (why) {
    console.error(why);
    process.exit(1);
  }
}
