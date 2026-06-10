#!/usr/bin/env node
/**
 * Stop Hook: Session Evaluator
 * Reads current session telemetry and writes health summary.
 * Pattern: ECC evaluate-session.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');

const MAX_STDIN = 512 * 1024;
let raw = '';

const TELEMETRY_DIR = path.join(os.homedir(), '.claude', 'telemetry');
const SESSIONS_DIR = path.join(TELEMETRY_DIR, 'sessions');

function ensureDir(d) { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); }

function readTelemetry() {
  const file = path.join(TELEMETRY_DIR, 'hooks.jsonl');
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(l => {
    try { return JSON.parse(l); } catch { return null; }
  }).filter(Boolean);
}

function getHealth(blocked, total, tddViolations, confidenceAvg) {
  if (total === 0) return { health: 'GREEN', reason: 'No tool calls recorded' };
  const rate = blocked / total;
  if (tddViolations >= 3) return { health: 'ORANGE', reason: `${tddViolations} TDD violations â€” spec may be poorly decomposed` };
  if (confidenceAvg !== null && confidenceAvg < 50) return { health: 'RED', reason: `Confidence avg ${confidenceAvg} < 50 â€” high uncertainty` };
  if (confidenceAvg !== null && confidenceAvg < 60) return { health: 'ORANGE', reason: `Confidence avg ${confidenceAvg} < 60` };
  if (rate >= 0.05 || blocked >= 5) return { health: 'RED', reason: `${blocked} blocked calls (${Math.round(rate * 100)}%)` };
  if (blocked > 0) return { health: 'YELLOW', reason: `${blocked} blocked call(s)` };
  return { health: 'GREEN', reason: 'No violations' };
}

process.stdin.setEncoding('utf8');
process.stdin.on('data', c => { if (raw.length < MAX_STDIN) raw += c.substring(0, MAX_STDIN - raw.length); });
process.stdin.on('end', () => {
  let sessionId = null;
  let transcriptPath = null;
  let sessionStart = null;

  try {
    const input = JSON.parse(raw.trim());
    sessionId = input.session_id || null;
    transcriptPath = input.transcript_path || null;
    sessionStart = input.session_start ? new Date(input.session_start) : null;
  } catch { /* continue without session context */ }

  const allRecords = readTelemetry();
  const sessionRecords = sessionId
    ? allRecords.filter(r => r.session === sessionId)
    : allRecords.filter(r => {
        if (!sessionStart) return true;
        return new Date(r.ts) >= sessionStart;
      });

  const blocked = sessionRecords.filter(r => r.blocked);
  const violations = blocked.reduce((acc, r) => {
    const key = r.rule || 'unknown';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});

  // Extract confidence scores from records that carry them
  const confRecords = sessionRecords.filter(r => r.confidence != null);
  const confidenceAvg = confRecords.length
    ? Math.round(confRecords.reduce((s, r) => s + r.confidence, 0) / confRecords.length)
    : null;

  const tddViolations = violations['tdd-violation'] || 0;
  const projects = [...new Set(sessionRecords.map(r => r.project).filter(Boolean))];
  const durationMin = sessionStart
    ? Math.round((Date.now() - sessionStart.getTime()) / 60000)
    : null;

  const { health, reason } = getHealth(blocked.length, sessionRecords.length, tddViolations, confidenceAvg);

  const summary = {
    ts: new Date().toISOString(),
    session_id: sessionId,
    duration_min: durationMin,
    total_tool_calls: sessionRecords.length,
    blocked_calls: blocked.length,
    block_rate_pct: sessionRecords.length ? Math.round(blocked.length / sessionRecords.length * 100) : 0,
    violations,
    confidence_avg: confidenceAvg,
    circuit_breaker_triggered: tddViolations >= 3,
    projects_touched: projects,
    health,
    health_reason: reason,
  };

  ensureDir(SESSIONS_DIR);
  const now = new Date();
  const fname = `${now.toISOString().slice(0, 16).replace('T', '_').replace(':', '-')}.json`;
  fs.writeFileSync(path.join(SESSIONS_DIR, fname), JSON.stringify(summary, null, 2), 'utf8');

  // Print to stderr (visible in Claude Code output)
  const icon = { GREEN: 'âœ…', YELLOW: 'âš ï¸', ORANGE: 'ðŸŸ ', RED: 'ðŸ”´' }[health] || '?';
  process.stderr.write([
    ``,
    `â”€â”€â”€ Session Health: ${icon} ${health} â”€â”€â”€`,
    `  Calls: ${summary.total_tool_calls} | Blocked: ${blocked.length} (${summary.block_rate_pct}%)`,
    violations.length ? `  Violations: ${JSON.stringify(violations)}` : '',
    confidenceAvg ? `  Confidence avg: ${confidenceAvg}` : '',
    `  ${reason}`,
    `  Saved: ${path.join(SESSIONS_DIR, fname)}`,
    ``,
  ].filter(l => l !== '').join('\n') + '\n');

  process.exit(0);
});