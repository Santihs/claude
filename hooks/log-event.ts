// Metrics hook: records what happens while working a card, for the retro in docs/metrics/cards/<n>.md.
// Wired in .claude/settings.json for PostToolUse / PostToolUseFailure (all tools), UserPromptSubmit and Stop.
// Non-Bash tools are logged by name + target only (file, action, ids), never their content. Never blocks (exit 0).
// CLI phase markers (used by the /pbi skill):
//   node .claude/hooks/log-event.ts phase <pbi> <phase> start|end
import { worktreeTree } from './_dirs.ts';
import { logEvent, parseTestSummary, projectDir, readStdin } from './_events.ts';

// Words that usually mean the user is correcting Claude (es/en). A flag, not a verdict: reviewed in the retro.
const CORRECTION =
  /\b(no+|ojo|mal|error|equivoc|por ?qu[eé]|porq|deber[ií]as|te olvidaste|olvidaste|falt[aó]|wrong|should|why|don'?t|stop)\b/i;

type Payload = {
  hook_event_name?: string;
  session_id?: string;
  cwd?: string;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
  tool_response?: { stdout?: string; stderr?: string; interrupted?: boolean };
  prompt?: string;
  error?: string;
};

// Small identifying fields of a tool call (no bodies, no file contents).
const TARGET_KEYS = [
  'file_path',
  'path',
  'action',
  'cardId',
  'cardIdOrUrl',
  'listId',
  'skill',
  'query',
  'url',
  'subagent_type',
];

function target(input: Record<string, unknown> = {}): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of TARGET_KEYS) {
    if (typeof input[k] === 'string')
      out[k === 'file_path' || k === 'path' ? 'file' : k] = (input[k] as string).slice(0, 200);
  }
  return out;
}

function handle(p: Payload): void {
  const sid = p.session_id ?? '';
  switch (p.hook_event_name) {
    case 'PostToolUseFailure': {
      const command =
        typeof p.tool_input?.command === 'string' ? p.tool_input.command.slice(0, 500) : undefined;
      logEvent(
        'failure',
        {
          tool: p.tool_name,
          ...(command ? { command } : target(p.tool_input)),
          error: String(p.error ?? '').slice(0, 500),
        },
        sid,
      );
      return;
    }
    case 'PostToolUse': {
      if (p.tool_name !== 'Bash') {
        logEvent('tool', { tool: p.tool_name, ...target(p.tool_input) }, sid);
        return;
      }
      const command = String(p.tool_input?.command ?? '');
      const out = `${p.tool_response?.stdout ?? ''}\n${p.tool_response?.stderr ?? ''}`;
      logEvent(
        'bash',
        { command: command.slice(0, 500), interrupted: !!p.tool_response?.interrupted },
        sid,
      );
      if (
        /artisan test|test-worktree|node --test|\b(bun|pnpm|npm|yarn) (run )?test\b|vitest|jest|pytest|dotnet test|go test/.test(
          command,
        )
      ) {
        const summary = parseTestSummary(out);
        // A green run records the working-tree fingerprint: test-gate reuses it if nothing changed since.
        const tree =
          summary && summary.failed === 0 && summary.passed > 0
            ? worktreeTree(p.cwd || projectDir())
            : null;
        if (summary)
          logEvent(
            'tests',
            { command: command.slice(0, 200), ...summary, ...(tree ? { tree } : {}) },
            sid,
          );
      }
      return;
    }
    case 'UserPromptSubmit': {
      const prompt = p.prompt ?? '';
      logEvent('prompt', { text: prompt.slice(0, 2000), correction: CORRECTION.test(prompt) }, sid);
      return;
    }
    case 'Stop':
      logEvent('stop', {}, sid);
      return;
  }
}

const [, , cmd, pbi, phase, state] = process.argv;
if (cmd === 'phase') {
  logEvent('phase', { pbi, phase, state });
  process.exit(0);
}

readStdin(raw => {
  try {
    handle(JSON.parse(raw) as Payload);
  } catch {
    // not our payload
  }
  process.exit(0);
});
