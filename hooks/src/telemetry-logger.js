#!/usr/bin/env node
/**
 * PostToolUse Hook: Telemetry Logger
 * Appends JSONL record to ~/.claude/telemetry/hooks.jsonl.
 * Never blocks (always exit 0).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');

const MAX_STDIN = 256 * 1024;
let raw = '';

function getTelemetryPath() {
  const dir = path.join(os.homedir(), '.claude', 'telemetry');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, 'hooks.jsonl');
}

function getProjectName(filePath) {
  if (!filePath) return null;
  const parts = filePath.replace(/\\/g, '/').split('/');
  // Find meaningful project segment (skip users/home/etc)
  const skipSegments = new Set(['users', 'hp support', 'home', 'ubuntu', 'src', 'lib', '']);
  for (let i = parts.length - 2; i >= 0; i--) {
    const seg = parts[i].toLowerCase();
    if (!skipSegments.has(seg) && seg.length > 2) return parts[i];
  }
  return null;
}

process.stdin.setEncoding('utf8');
process.stdin.on('data', c => { if (raw.length < MAX_STDIN) raw += c.substring(0, MAX_STDIN - raw.length); });
process.stdin.on('end', () => {
  let parsed;
  try { parsed = JSON.parse(raw.trim()); } catch { process.exit(0); }

  const fp = parsed.tool_input?.file_path || parsed.tool_input?.path || parsed.tool_input?.command || null;
  const record = {
    ts: new Date().toISOString(),
    session: parsed.session_id || null,
    tool: parsed.tool_name || null,
    file: fp ? path.basename(fp) : null,
    filePath: fp || null,
    blocked: false, // PostToolUse = already ran. blocked=true set by separate error-capture hook
    rule: null,
    project: getProjectName(fp),
  };

  // Detect if this was a hook-blocked call (read from tool_response if available)
  const response = parsed.tool_response || parsed.output || '';
  if (typeof response === 'string' && response.includes('BLOCKED')) {
    record.blocked = true;
    const ruleMatch = response.match(/^(TDD VIOLATION|SPEC GATE|CONFIDENCE GATE|BLOCKED: [\w-]+)/);
    if (ruleMatch) record.rule = ruleMatch[1].toLowerCase().replace(/\s+/g, '-');
  }

  try {
    fs.appendFileSync(getTelemetryPath(), JSON.stringify(record) + '\n', 'utf8');
  } catch {
    // Never fail silently blocking the agent
  }

  process.exit(0);
});