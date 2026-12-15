// SessionEnd hook: logs what the session cost to the metrics log (.claude/logs/events-*.jsonl) as a `tokens` event,
// so tools/report.ts can show spend per repo, model and card. Reads the transcript once; prints nothing (0 model tokens);
// never blocks (exit 0).
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { logEvent, readStdin } from './_events.ts';
import { firstContext, loadCalls, summarize, totalUsd } from './_tokens.ts';

type Payload = { session_id?: string; transcript_path?: string; reason?: string };

function handle(p: Payload): void {
  const t = p.transcript_path;
  if (!t || !existsSync(t)) return;
  const sid = p.session_id ?? '';
  // Subagent transcripts live next to the session's: <dir>/<session_id>/subagents/*.jsonl
  const sub = join(dirname(t), sid, 'subagents');
  const calls = loadCalls(sid && existsSync(sub) ? [t, sub] : [t]);
  if (!calls.length) return;
  const { byModel } = summarize(calls, []);
  const { usd, unpriced } = totalUsd(byModel);
  logEvent(
    'tokens',
    {
      reason: p.reason ?? '',
      usd: Math.round(usd * 10000) / 10000,
      ...(unpriced.length ? { unpriced } : {}),
      firstContext: firstContext(calls),
      byModel,
    },
    sid,
  );
}

readStdin(raw => {
  try {
    handle(JSON.parse(raw || '{}') as Payload);
  } catch {
    // metrics must never break the session
  }
  process.exit(0);
});
