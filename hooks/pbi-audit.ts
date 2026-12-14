// Audits a /pbi run against the skill's rules using the event log, so the retro does not depend
// on Claude noticing its own deviations. Used in /pbi phase 7.
//   node .claude/hooks/pbi-audit.ts <n> [--json] [--log <path>]
// Checks: plan skipped, branch before plan approval, plan approved < 30 s, baseline recorded while red,
// commit before the review finished.
// Scope: the LAST run of PBI <n> (from its last `gate start` until the same session starts another PBI's gate).
// Earlier runs of the same PBI are counted as abandoned.
// Parallel sessions share the log: the run keeps only PBI <n>'s phase events and the events of the sessions that
// logged them (their `log-event.ts phase <n> …` bash calls). A log without session ids is read as one session.
import { readFileSync } from 'node:fs';
import { logFiles } from './_events.ts';

type Event = { ts: string; session_id?: string; event: string; data: Record<string, any> };

const MIN_PLAN_REVIEW_S = 30; // a human cannot read a plan faster than this
const AFTER_PLAN = ['test-first', 'implement', 'review', 'deliver'];
const BRANCH_CREATE = /\bgit\s+(switch\s+(-c|--create)|checkout\s+-b|worktree\s+add\s+.*-b)\b/;

const args = process.argv.slice(2);
const pbi = args[0];
const json = args.includes('--json');
// --log <file> reads one file; default: every daily file in the log dir, in date order.
const files = args.includes('--log') ? [args[args.indexOf('--log') + 1]] : logFiles();
const logPath = files.join(', ') || '(no log files)';

const events: Event[] = files
  .flatMap(f => readFileSync(f, 'utf8').split('\n').filter(Boolean))
  .flatMap(l => {
    try {
      return [JSON.parse(l)];
    } catch {
      return [];
    }
  })
  .sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0));

const sec = (ts: string) => Date.parse(ts) / 1000;
const isPhase = (e: Event, phase?: string, state?: string, n = pbi) =>
  e.event === 'phase' &&
  e.data.pbi === n &&
  (!phase || e.data.phase === phase) &&
  (!state || e.data.state === state);

const gateStarts = events.map((e, i) => (isPhase(e, 'gate', 'start') ? i : -1)).filter(i => i >= 0);
if (gateStarts.length === 0) {
  console.error(`No run of PBI ${pbi} in ${logPath}`);
  process.exit(1);
}
const start = gateStarts.at(-1)!;
const PHASE_CALL = /log-event\.ts["']?\s+phase\s+(\S+)\s+(\S+)\s+(start|end)\b/;
const phaseCall = (e: Event) =>
  e.event === 'bash' ? PHASE_CALL.exec(String(e.data.command ?? '')) : null;
const sessions = new Set(
  events.filter(e => e.session_id && phaseCall(e)?.[1] === pbi).map(e => e.session_id!),
);
const mine = (e: Event) => sessions.size === 0 || isPhase(e) || sessions.has(e.session_id ?? '');
const otherGate = events.findIndex((e, i) => {
  if (i <= start) return false;
  if (sessions.size === 0)
    return (
      e.event === 'phase' &&
      e.data.phase === 'gate' &&
      e.data.state === 'start' &&
      e.data.pbi !== pbi
    );
  const m = phaseCall(e);
  return (
    !!m && sessions.has(e.session_id ?? '') && m[1] !== pbi && m[2] === 'gate' && m[3] === 'start'
  );
});
const run = events.slice(start, otherGate === -1 ? undefined : otherGate).filter(mine);

const violations: string[] = [];
const phases: Record<string, number> = {};
const startedAt: Record<string, string> = {};
for (const e of run.filter(x => isPhase(x))) {
  if (e.data.state === 'start') startedAt[e.data.phase] = e.ts;
  else if (startedAt[e.data.phase])
    phases[e.data.phase] = Math.round(sec(e.ts) - sec(startedAt[e.data.phase]));
}

if (AFTER_PLAN.some(p => startedAt[p]) && !startedAt.plan)
  violations.push('phase plan never started (work began without an approved plan)');

const planEnd = run.find(e => isPhase(e, 'plan', 'end'));
for (const e of run) {
  if (
    e.event === 'bash' &&
    BRANCH_CREATE.test(e.data.command ?? '') &&
    (!planEnd || e.ts < planEnd.ts)
  ) {
    violations.push(
      `branch created before plan approval (${e.ts}): ${String(e.data.command).slice(0, 80)}`,
    );
  }
}

const exitIdx = run.findIndex(e => e.event === 'tool' && e.data.tool === 'ExitPlanMode');
if (exitIdx >= 0) {
  const planWrite = run
    .slice(0, exitIdx)
    .reverse()
    .find(e => e.event === 'tool' && /\/plans\//.test(e.data.file ?? ''));
  if (planWrite) {
    const waited = Math.round(sec(run[exitIdx].ts) - sec(planWrite.ts));
    if (waited < MIN_PLAN_REVIEW_S)
      violations.push(
        `plan approved ${waited} s after it was shown (< ${MIN_PLAN_REVIEW_S} s: was it really reviewed?)`,
      );
  }
}

// A baseline must only be recorded from a green run (else it freezes broken numbers). In UPDATE mode
// measure() never fails on the baseline, so any failure in that same run is a real red.
run.forEach((e, i) => {
  if (e.event !== 'bash' || !/UPDATE_BASELINE=1/.test(e.data.command ?? '')) return;
  const own = run.slice(i + 1, i + 3).find(x => x.event === 'tests');
  if (own && own.data.failed > 0) {
    violations.push(
      `baseline recorded while tests were red (${e.ts}): ${own.data.failed} failed in that run`,
    );
  }
});

// Commits belong to deliver: committing while the review is still running ships unreviewed code.
const reviewStart = run.find(e => isPhase(e, 'review', 'start'));
const reviewEnd = run.find(e => isPhase(e, 'review', 'end'));
if (reviewStart) {
  for (const e of run) {
    if (
      e.event === 'bash' &&
      /\bgit\s+commit\b/.test(e.data.command ?? '') &&
      e.ts >= reviewStart.ts &&
      (!reviewEnd || e.ts < reviewEnd.ts)
    ) {
      violations.push(`commit before the review finished (${e.ts})`);
    }
  }
}

const result = { pbi, violations, phases, abandoned: gateStarts.length - 1 };
if (json) {
  console.log(JSON.stringify(result));
} else {
  console.log(
    `# Audit PBI #${pbi}\n\nPhases (s): ${JSON.stringify(phases)}\nAbandoned earlier runs: ${result.abandoned}\n`,
  );
  console.log(
    violations.length
      ? violations.map(v => `- ❌ ${v}`).join('\n')
      : '- ✅ no rule violations found in the log',
  );
}
